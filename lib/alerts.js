// Official weather warnings.
//   Türkiye → MGM MeteoUYARI       (district level, by MGM forecast point id)
//   USA     → NWS active alerts    (by point)
//   Europe  → MeteoAlarm Atom feed (by region name)
//   else    → the weather provider's own alerts, when it has them (WeatherAPI.com, Pirate Weather)
// Every alert is normalised to { id, source, level:'yellow'|'orange'|'red', type, event, headline, description, area, start, end }.
'use strict';
const mgm = require('./providers/mgm');

const LEVELS = ['yellow', 'orange', 'red'];
const levelRank = l => LEVELS.indexOf(l);
const fromSeverity = s => (/extreme/i.test(s) ? 'red' : /severe/i.test(s) ? 'orange' : 'yellow');

// keyword → hazard type (used for icons/labels); first match wins
const TYPES = [
  ['thunderstorm', /thunder|storm|orage|gewitter|temporal|tsra/i], ['avalanche', /avalanche|lawine|valanga/i], ['flood', /flood|hochwasser|inond/i],
  ['snow', /snow|ice|sleet|blizzard|freez|neige|schnee|glatteis/i], ['wind', /wind|gale|hurricane|tornado|vent|sturm/i], ['fog', /fog|nebel|brouillard/i],
  ['hot', /heat|high.temperature|hitze|canicule/i], ['cold', /cold|low.temperature|frost|kälte|grand froid/i], ['fire', /fire|brand|incendie/i],
  ['coastal', /coastal|surf|tide|marine|küste/i], ['dust', /dust|sand|smoke/i], ['rain', /rain|regen|pluie|lluvia/i],
];
const typeOf = s => { for (const [k, re] of TYPES) if (re.test(s || '')) return k; return 'other'; };

const norm = s => String(s || '').toLocaleLowerCase('en').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, ' ').trim();

// ---------------------------------------------------------------- MGM (Türkiye)
async function fromMgm(fetchT, loc) {
  const center = await mgm.center(fetchT, +loc.lat, +loc.lon);
  const id = +center.merkezId, province = Math.floor(id / 100) * 100;
  const H = { headers: { Origin: 'https://www.mgm.gov.tr', Referer: 'https://www.mgm.gov.tr/' } };
  const lists = await Promise.all(['today', 'tomorrow'].map(d => fetchT('https://servis.mgm.gov.tr/web/meteoalarm/' + d, 15000, H).then(r => r.json()).catch(() => [])));
  const out = [];
  for (const a of [].concat(...lists)) {
    for (const level of LEVELS) {
      const towns = (a.towns && a.towns[level]) || [];
      if (!towns.some(t => +t === id || +t === province)) continue;
      const kinds = (a.weather && a.weather[level]) || [];
      out.push({
        id: `mgm-${a.alertNo || a._id}-${level}`, source: 'MGM', level, type: kinds[0] || 'other', types: kinds,
        event: null, headline: null, description: (a.text && a.text[level]) || '', area: center.ilce || center.il,
        start: Date.parse(a.begin) || null, end: Date.parse(a.end) || null,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------- NWS (USA)
async function fromNws(fetchT, loc) {
  const j = await (await fetchT(`https://api.weather.gov/alerts/active?point=${(+loc.lat).toFixed(4)},${(+loc.lon).toFixed(4)}`, 15000, { headers: { Accept: 'application/geo+json' } })).json();
  return (j.features || []).map(f => f.properties).filter(p => p && p.status !== 'Test').map(p => ({
    id: p.id, source: 'NWS', level: fromSeverity(p.severity), type: typeOf(p.event), event: p.event, headline: p.headline,
    description: p.description, area: p.areaDesc, start: Date.parse(p.onset || p.effective) || null, end: Date.parse(p.ends || p.expires) || null,
  }));
}

// ---------------------------------------------------------------- MeteoAlarm (Europe)
const METEOALARM = {
  AD: 'andorra', AT: 'austria', BE: 'belgium', BA: 'bosnia-herzegovina', BG: 'bulgaria', HR: 'croatia', CY: 'cyprus', CZ: 'czechia',
  DK: 'denmark', EE: 'estonia', FI: 'finland', FR: 'france', DE: 'germany', GR: 'greece', HU: 'hungary', IS: 'iceland', IE: 'ireland',
  IL: 'israel', IT: 'italy', LV: 'latvia', LT: 'lithuania', LU: 'luxembourg', MT: 'malta', MD: 'moldova', ME: 'montenegro',
  NL: 'netherlands', MK: 'republic-of-north-macedonia', NO: 'norway', PL: 'poland', PT: 'portugal', RO: 'romania', RS: 'serbia',
  SK: 'slovakia', SI: 'slovenia', ES: 'spain', SE: 'sweden', CH: 'switzerland', UA: 'ukraine', GB: 'united-kingdom',
};
const unxml = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
function parseAtom(xml) {
  const entries = [];
  for (const m of String(xml).matchAll(/<entry\b[\s\S]*?<\/entry>/g)) {
    const e = m[0], tag = n => { const x = new RegExp(`<${n}\\b[^>]*>([\\s\\S]*?)</${n}>`).exec(e); return x ? unxml(x[1]) : ''; };
    entries.push({
      title: tag('title'), id: tag('cap:identifier') || tag('id'), area: tag('cap:areaDesc'), event: tag('cap:event'), severity: tag('cap:severity'),
      type: tag('cap:message_type') || tag('cap:msgType'), status: tag('cap:status'), onset: tag('cap:onset') || tag('cap:effective'), expires: tag('cap:expires'),
      link: (/<link[^>]+href="([^"]+)"/.exec(e) || [])[1] || '',
    });
  }
  return entries;
}
async function fromMeteoAlarm(fetchT, loc, region) {
  const slug = METEOALARM[loc.country];
  if (!slug) return [];
  const xml = await (await fetchT(`https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-${slug}`, 20000)).text();
  // which region names count as "here": the one picked in settings, or the location's own names
  const wanted = (region ? [region] : [loc.admin2, loc.admin1, loc.name && String(loc.name).split(',')[0]]).filter(Boolean).map(norm);
  const now = Date.now();
  return parseAtom(xml)
    .filter(a => a.status !== 'Test' && !/cancel/i.test(a.type) && (!a.expires || Date.parse(a.expires) > now))
    .filter(a => { const n = norm(a.area); return wanted.some(w => n === w || n.includes(w) || (w.includes(n) && n.length > 3)); })
    .map(a => {
      const color = (/^(yellow|orange|red)\b/i.exec(a.title) || [])[1];
      return {
        id: a.id, source: 'MeteoAlarm', level: color ? color.toLowerCase() : fromSeverity(a.severity), type: typeOf(a.title + ' ' + a.event),
        event: a.event, headline: a.title, description: '', area: a.area, start: Date.parse(a.onset) || null, end: Date.parse(a.expires) || null,
      };
    });
}
// Region names that currently have warnings (helps the user pick theirs when the automatic match fails)
async function meteoAlarmRegions(fetchT, country) {
  const slug = METEOALARM[country];
  if (!slug) return [];
  const xml = await (await fetchT(`https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-${slug}`, 20000)).text();
  return [...new Set(parseAtom(xml).map(a => a.area).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------------- provider's own alerts
const fromModel = model => ((model && model.alerts) || []).map(a => ({ ...a, level: a.level || fromSeverity(a.severity), type: a.type || typeOf(a.event + ' ' + a.headline) }));

function resolveSource(source, loc) {
  if (source && source !== 'auto') return source;
  return loc.country === 'TR' ? 'mgm' : loc.country === 'US' ? 'nws' : METEOALARM[loc.country] ? 'meteoalarm' : 'provider';
}

// opts: { source:'auto'|'mgm'|'nws'|'meteoalarm'|'provider'|'off', loc, region, model, minLevel }
async function fetchAlerts(fetchT, { source = 'auto', loc, region, model, minLevel = 'yellow' }) {
  if (source === 'off') return { source: 'off', alerts: [] };
  const used = resolveSource(source, loc);
  let list;
  if (used === 'mgm') list = await fromMgm(fetchT, loc);
  else if (used === 'nws') list = await fromNws(fetchT, loc);
  else if (used === 'meteoalarm') list = await fromMeteoAlarm(fetchT, loc, region);
  else list = fromModel(model);
  const now = Date.now();
  list = list.filter(a => (!a.end || a.end > now) && levelRank(a.level) >= levelRank(minLevel))
    .sort((a, b) => levelRank(b.level) - levelRank(a.level) || (a.start || 0) - (b.start || 0));
  // the same warning can be listed for several areas/periods; keep one per level+type+start
  const seen = new Set();
  list = list.filter(a => { const k = [a.level, a.type, a.start].join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
  return { source: used, alerts: list };
}

module.exports = { fetchAlerts, resolveSource, meteoAlarmRegions, METEOALARM, LEVELS, parseAtom, typeOf };
