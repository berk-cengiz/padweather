// Weather: provider registry, automatic provider choice, fallback, and the common "view" the screen uses.
//
// Every provider returns a *model* (°C, km/h, timestamps in ms):
//   { provider, name, current:{temp,feels,humidity,wind,windDir,code,labelKey?,isDay?,observed,obsTime?,blended?},
//     hourly:[{at,temp,code,labelKey?,isDay?,pop}], daily:[{date:'YYYY-MM-DD',max,min,code,labelKey?,pop,rise?,set?}],
//     sun?:{rise,set}, alerts?:[…], extra?:{station,merkez,blend} }
// `code` is always a WMO weather code; it drives the icons. Texts are translated at view time.
'use strict';
const I18N = require('../public/i18n');

const PROVIDERS = {
  openmeteo: require('./providers/openmeteo'),
  mgm: require('./providers/mgm'),
  metno: require('./providers/metno'),
  nws: require('./providers/nws'),
  owm: require('./providers/owm'),
  weatherapi: require('./providers/weatherapi'),
  pirate: require('./providers/pirate'),
};
const SOURCES = ['auto', ...Object.keys(PROVIDERS)];
const KEYED = Object.keys(PROVIDERS).filter(k => PROVIDERS[k].needsKey);

// ---------------------------------------------------------------- where are we?
const inBox = (lat, lon, [s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e;
function countryGuess(lat, lon) {
  if (inBox(lat, lon, [35.8, 42.15, 25.6, 44.85]) && !inBox(lat, lon, [35.8, 37.0, 25.6, 27.2])) return 'TR'; // minus a corner of the Greek islands
  if (inBox(lat, lon, [24.4, 49.4, -125, -66.9]) || inBox(lat, lon, [51, 71.5, -170, -129.9]) || inBox(lat, lon, [18.8, 22.4, -160.4, -154.7])) return 'US';
  return null;
}
const countryOf = loc => (loc && loc.country) || countryGuess(+loc.lat, +loc.lon);

// "auto" → the official service where there is one, Open-Meteo elsewhere
function resolveSource(source, loc) {
  if (source && source !== 'auto' && PROVIDERS[source]) return source;
  const cc = countryOf(loc);
  return cc === 'TR' ? 'mgm' : cc === 'US' ? 'nws' : 'openmeteo';
}

// Fetch with the chosen provider; fall back to Open-Meteo if it fails (keyed or regional providers fail for many reasons)
async function fetchWeather(fetchT, { source, loc, tz, keys = {}, mgm = {} }) {
  const used = resolveSource(source, loc);
  const ctx = { lat: +loc.lat, lon: +loc.lon, elev: loc.elev, tz, key: keys[used], mgm };
  try {
    const model = await PROVIDERS[used].fetch(fetchT, ctx);
    return { model, used, fallback: false };
  } catch (e) {
    if (used === 'openmeteo') throw e;
    const err = `${PROVIDERS[used].name}: ${e.message}`;
    const model = await PROVIDERS.openmeteo.fetch(fetchT, ctx).catch(e2 => { throw new Error(err + ' · Open-Meteo: ' + e2.message); });
    return { model, used: 'openmeteo', wanted: used, fallback: true, error: err, errKey: e.key || null, errVars: e.vars || null, keyError: e.code === 'KEY' };
  }
}

// ---------------------------------------------------------------- sun
const RAD = Math.PI / 180;
// Sunrise/sunset (NOAA sunrise equation) for the day containing `date`
function sunTimes(date, lat, lon) {
  const J = Math.floor(date.getTime() / 86400000) + 2440587.5 + 0.5;
  const n = Math.round(J - 2451545.0 + 0.0008);
  const Js = n - lon / 360;
  const M = (357.5291 + 0.98560028 * Js) % 360;
  const C = 1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const L = (M + C + 180 + 102.9372) % 360;
  const Jt = 2451545.0 + Js + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * L * RAD);
  const sd = Math.sin(L * RAD) * Math.sin(23.4397 * RAD);
  const cd = Math.cos(Math.asin(sd));
  const cw = (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sd) / (Math.cos(lat * RAD) * cd);
  const w = Math.acos(Math.max(-1, Math.min(1, cw))) / RAD;
  const toDate = j => new Date((j - 2440587.5) * 86400000);
  return { rise: toDate(Jt - w / 360), set: toDate(Jt + w / 360) };
}

// ---------------------------------------------------------------- view for the screen
// ctx: { lat, lon, tz, now:Date, lang, clock:'24h'|'12h' }
function view(model, ctx) {
  if (!model || !model.current) return null;
  const { lat, lon, tz, lang = 'en' } = ctx;
  const now = ctx.now || new Date();
  const h12 = ctx.clock === '12h';
  const hm = new Intl.DateTimeFormat(h12 ? 'en-US' : 'en-GB', { timeZone: tz, hour: 'numeric', minute: '2-digit', hourCycle: h12 ? 'h12' : 'h23' });
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const fmtT = ms => hm.format(new Date(ms + 30e3)).replace(/^(\d):/, h12 ? '$1:' : '0$1:');
  const today = ymd.format(now);
  const isDayAt = ms => { const s = sunTimes(new Date(ms), lat, lon); return ms >= s.rise.getTime() && ms < s.set.getTime(); };
  const label = (code, key) => I18N.cond(lang, code, key);

  const c = model.current;
  const current = {
    temp: c.temp, feels: c.feels, humidity: c.humidity, wind: c.wind, windDir: c.windDir, code: c.code,
    label: label(c.code, c.labelKey), isDay: c.isDay != null ? c.isDay : isDayAt(now.getTime()),
    observed: !!c.observed, obsTime: c.obsTime || null, blended: c.blended || null,
  };
  // hourly: now + the next 7 three-hour steps
  const hours = (model.hourly || []).filter(h => h.at > now.getTime()).sort((a, b) => a.at - b.at);
  const hourly = [{ label: I18N.t(lang, 'now'), temp: current.temp, code: current.code, isDay: current.isDay, pop: null }];
  let last = now.getTime();
  for (const h of hours) {
    if (hourly.length >= 8) break;
    if (h.at - last < 2.5 * 3600e3) continue;
    hourly.push({ label: fmtT(h.at), temp: h.temp, code: h.code, isDay: h.isDay != null ? h.isDay : isDayAt(h.at), pop: h.pop });
    last = h.at;
  }
  const daily = (model.daily || []).filter(d => d.date >= today && d.max != null && d.min != null)
    .map(d => ({ date: d.date, max: d.max, min: d.min, code: d.code, label: label(d.code, d.labelKey), pop: d.pop }));
  // sunrise/sunset: provider's own if present, otherwise computed
  const d0 = (model.daily || []).find(d => d.date === today) || {};
  let rise = (model.sun && model.sun.rise) || d0.rise, set = (model.sun && model.sun.set) || d0.set;
  if (!rise || !set) { const s = sunTimes(now, lat, lon); rise = s.rise.getTime(); set = s.set.getTime(); }
  const ex = model.extra || {};
  return {
    source: model.name, provider: model.provider, current,
    today: daily[0] && daily[0].date === today ? { max: daily[0].max, min: daily[0].min } : null,
    hourly, daily: daily.slice(0, 6), sun: { rise: fmtT(rise), set: fmtT(set) },
    station: ex.station || null, merkez: ex.merkez || null, blend: ex.blend || null,
  };
}

// Public description of the providers for the admin page
const catalog = () => Object.values(PROVIDERS).map(p => ({ id: p.id, name: p.name, needsKey: !!p.needsKey, region: p.region, site: p.site, keyUrl: p.keyUrl || null }));

module.exports = { PROVIDERS, SOURCES, KEYED, catalog, resolveSource, countryOf, countryGuess, fetchWeather, view, sunTimes };
