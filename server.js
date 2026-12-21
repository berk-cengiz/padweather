// PadWeather server
// - Fetches the weather (several providers, see lib/weather.js) and official warnings (lib/alerts.js)
// - Picks a background photo (Bing, Picsum, Unsplash/Pexels matched to the weather, or your own)
// - Renders the modern dashboard page to a JPEG with headless Chromium every minute;
//   old iPads only have to show that image (viewer.html), so even iOS 5 works
// - /admin: settings page (stored in $DATA_DIR/settings.json)
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const WX = require('./lib/weather');
const ALERTS = require('./lib/alerts');
const I18N = require('./public/i18n');
const PKG = require('./package.json');
const { UserError } = require('./lib/providers/util');

const env = process.env;
const APP = 'PadWeather';
const PORT = parseInt(env.PORT || '8080', 10);
const MOCK = env.MOCK === '1';
const JPEG_Q = parseInt(env.JPEG_QUALITY || '85', 10);
const DATA = env.DATA_DIR || '/data';
const PUBLIC = path.join(__dirname, 'public');
const SCREEN_DIR = path.join(DATA, 'screens');
const BG_DIR = path.join(DATA, 'bg-cache');
const LOCAL_BG_DIR = path.join(DATA, 'backgrounds');
for (const d of [DATA, SCREEN_DIR, BG_DIR, LOCAL_BG_DIR]) fs.mkdirSync(d, { recursive: true });

const log = (...a) => console.log(new Date().toISOString(), ...a);
const clientLog = [];
const SIZES = { landscape: { width: 1024, height: 768 }, portrait: { width: 768, height: 1024 } };
const IMG_RE = /\.(jpe?g|png|webp)$/i;

// ================================================================ settings
const SETTINGS_FILE = path.join(DATA, 'settings.json');
const SETTINGS_VERSION = 2;
const DEFAULT_PROFILE_ID = 'default';
const DEFAULT_MODULES = { details: true, hourly: true, daily: true, sun: true, credit: true, alerts: true };
const DEFAULT_NIGHT = { enabled: false, start: '23:00', end: '07:00', showTemp: true };
const BG_SOURCES = ['bing', 'picsum', 'local', 'weather'];
const BG_PROVIDERS = ['unsplash', 'pexels'];
const ICON_STYLES = ['line', 'filled', 'duo', 'bold', 'wi'];
const ANIMS = ['off', 'wi', 'line', 'meteocons'];
const FONTS = ['inter', 'outfit', 'lexend', 'manrope', 'barlow', 'dm-sans'];
const CHARTS = ['bars', 'line', 'band', 'numbers', 'rows', 'cards', 'rings', 'words', 'highlight', 'thermo', 'strip', 'bigicon'];
const ALERT_SOURCES = ['auto', 'mgm', 'nws', 'meteoalarm', 'provider', 'off'];
const SIZE_KEYS = ['clock', 'now', 'day', 'icon', 'num'];
const UNITS = { temp: ['c', 'f'], wind: ['kmh', 'mph', 'ms', 'kn'], clock: ['24h', '12h'] };

function defaultSettings() {
  return {
    version: SETTINGS_VERSION,
    setupDone: false,
    language: I18N.pick(env.LANGUAGE || 'en'),
    units: { temp: 'c', wind: 'kmh', clock: '24h' },
    location: {
      name: env.LOCATION_NAME || 'London, United Kingdom', lat: parseFloat(env.LAT || '51.5072'), lon: parseFloat(env.LON || '-0.1276'),
      elev: null, country: env.COUNTRY || null, admin1: null, admin2: null, tz: env.TZ || null,
    },
    weatherRefreshMin: parseFloat(env.WEATHER_REFRESH_MIN || '10'),
    weather: { source: (env.WEATHER_SOURCE || 'auto').toLowerCase(), stationNo: null, blend: true, keys: {} },
    alerts: { source: 'auto', region: '', minLevel: 'yellow' },
    bg: { source: (env.BG_SOURCE || 'bing').toLowerCase(), changeMin: parseFloat(env.BG_CHANGE_MIN || '60'), blocked: [], provider: 'unsplash', keys: { unsplash: '', pexels: '' } },
    profiles: { [DEFAULT_PROFILE_ID]: { label: 'Default', modules: { ...DEFAULT_MODULES }, night: { ...DEFAULT_NIGHT } } },
    admin: { salt: null, hash: null },
  };
}

const clamp = (v, a, b, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(a, Math.min(b, Math.round(+v))) : d);
function normProfile(p, id) {
  p = p || {};
  return {
    label: String(p.label || id).slice(0, 40),
    iconStyle: ICON_STYLES.includes(p.iconStyle) ? p.iconStyle : 'line',
    anim: ANIMS.includes(p.anim) ? p.anim : 'off',
    font: FONTS.includes(p.font) ? p.font : 'inter',
    panelDark: clamp(p.panelDark, 0, 80, 35),   // % darkening of the forecast panel
    bgDark: clamp(p.bgDark, 0, 60, 10),         // % darkening of the background photo
    chart: CHARTS.includes(p.chart) ? p.chart : 'bars',
    // sizes in % of the default: clock, current weather, day names, forecast icons, forecast numbers
    sizes: Object.fromEntries(SIZE_KEYS.map(k => [k, clamp(p.sizes && p.sizes[k], 60, 150, 100)])),
    modules: Object.fromEntries(Object.keys(DEFAULT_MODULES).map(k => [k, p.modules && k in p.modules ? !!p.modules[k] : DEFAULT_MODULES[k]])),
    night: {
      enabled: !!(p.night && p.night.enabled),
      start: /^\d{2}:\d{2}$/.test(p.night && p.night.start) ? p.night.start : DEFAULT_NIGHT.start,
      end: /^\d{2}:\d{2}$/.test(p.night && p.night.end) ? p.night.end : DEFAULT_NIGHT.end,
      showTemp: p.night && 'showTemp' in p.night ? !!p.night.showTemp : true,
    },
  };
}

// Settings written by the first (Turkish-only, "HouseNOC") version have no `version` field
function migrate(s) {
  if (!s || s.version >= SETTINGS_VERSION) return s;
  const out = { ...s, version: SETTINGS_VERSION, setupDone: true };
  if (!s.language) out.language = 'tr';
  if (s.profiles && s.profiles.varsayilan && !s.profiles[DEFAULT_PROFILE_ID]) {
    const { varsayilan, ...rest } = s.profiles;
    out.profiles = { [DEFAULT_PROFILE_ID]: varsayilan, ...rest };
  }
  out.location = { ...(s.location || {}) };
  if (!out.location.country) out.location.country = WX.countryGuess(+out.location.lat, +out.location.lon);
  if (!out.location.tz) out.location.tz = env.TZ || (out.location.country === 'TR' ? 'Europe/Istanbul' : null);
  log('settings migrated to version', SETTINGS_VERSION);
  return out;
}

function normalize(s) {
  s = migrate(s);
  const d = defaultSettings();
  const out = {
    version: SETTINGS_VERSION,
    setupDone: !!s.setupDone,
    language: I18N.pick(s.language || d.language),
    units: { ...d.units, ...(s.units || {}) },
    location: { ...d.location, ...(s.location || {}) },
    weatherRefreshMin: Math.min(120, Math.max(5, +s.weatherRefreshMin || d.weatherRefreshMin)),
    weather: { ...d.weather, ...(s.weather || {}) },
    alerts: { ...d.alerts, ...(s.alerts || {}) },
    bg: { ...d.bg, ...(s.bg || {}) },
    profiles: {},
    admin: { ...d.admin, ...(s.admin || {}) },
  };
  for (const k of Object.keys(UNITS)) if (!UNITS[k].includes(out.units[k])) out.units[k] = d.units[k];
  const L = out.location;
  L.lat = +L.lat; L.lon = +L.lon;
  L.elev = Number.isFinite(+L.elev) && L.elev !== null ? +L.elev : null;
  L.country = /^[A-Z]{2}$/.test(L.country || '') ? L.country : WX.countryGuess(L.lat, L.lon);
  for (const k of ['admin1', 'admin2', 'tz']) L[k] = L[k] ? String(L[k]).slice(0, 80) : null;
  if (L.tz) { try { new Intl.DateTimeFormat('en', { timeZone: L.tz }); } catch (_) { L.tz = null; } }
  const W = out.weather;
  if (!WX.SOURCES.includes(W.source)) W.source = 'auto';
  W.stationNo = parseInt(W.stationNo, 10) || null;
  W.blend = W.blend !== false;
  W.keys = Object.fromEntries(WX.KEYED.map(k => [k, String((W.keys || {})[k] || '').trim().slice(0, 200)]));
  const A = out.alerts;
  if (!ALERT_SOURCES.includes(A.source)) A.source = 'auto';
  if (!ALERTS.LEVELS.includes(A.minLevel)) A.minLevel = 'yellow';
  A.region = String(A.region || '').slice(0, 80);
  out.bg.changeMin = Math.min(1440, Math.max(5, +out.bg.changeMin || 60));
  if (!BG_SOURCES.includes(out.bg.source)) out.bg.source = 'bing';
  if (!BG_PROVIDERS.includes(out.bg.provider)) out.bg.provider = 'unsplash';
  out.bg.keys = Object.fromEntries(BG_PROVIDERS.map(k => [k, String((out.bg.keys || {})[k] || '').trim().slice(0, 200)]));
  out.bg.blocked = Array.isArray(out.bg.blocked) ? out.bg.blocked.filter(b => b && b.id).slice(-500) : [];
  const profs = s.profiles && typeof s.profiles === 'object' ? s.profiles : d.profiles;
  for (const [id, p] of Object.entries(profs)) if (/^[a-z0-9-]{1,30}$/.test(id)) out.profiles[id] = normProfile(p, id);
  if (!out.profiles[DEFAULT_PROFILE_ID]) out.profiles[DEFAULT_PROFILE_ID] = normProfile({ label: 'Default' }, DEFAULT_PROFILE_ID);
  return out;
}

let settings;
try {
  const raw = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
  // keep a copy of settings from an older version before migrating them
  if (!raw.version) { try { fs.copyFileSync(SETTINGS_FILE, path.join(DATA, 'settings.v1.backup.json')); } catch (_) {} }
  settings = normalize(raw);
} catch (_) { settings = normalize(defaultSettings()); }

function saveSettings() {
  fs.writeFileSync(SETTINGS_FILE + '.tmp', JSON.stringify(settings, null, 2));
  fs.renameSync(SETTINGS_FILE + '.tmp', SETTINGS_FILE);
}
saveSettings();

const T = (key, vars) => I18N.t(settings.language, key, vars);
const tz = () => settings.location.tz || env.TZ || 'UTC';

// ================================================================ status
const status = {
  startedAt: Date.now(),
  weather: { okAt: 0, errAt: 0, err: '', warn: '' },
  alerts: { okAt: 0, errAt: 0, err: '' },
  bg: { okAt: 0, errAt: 0, err: '' },
  render: { okAt: 0, errAt: 0, err: '', ms: 0, screens: [] },
};
const ok = (k, extra = {}) => Object.assign(status[k], { okAt: Date.now(), err: '' }, extra);
const fail = (k, e) => { Object.assign(status[k], { errAt: Date.now(), err: String((e && e.message) || e), errKey: (e && e.key) || null, errVars: (e && e.vars) || null }); log(k, 'error:', status[k].err); };
// a translated error text for the admin page
const msgOf = (lang, e) => (e && e.key ? I18N.t(lang, 'msg.' + e.key, e.vars) : String((e && e.message) || e || ''));

// iPads and other screens that fetched an image recently: ip → { at, ua, layout, profile }
const devices = {};

// ================================================================ weather
const state = { model: null, used: null, fallback: null, weatherFetchedAt: 0, alerts: [], alertSource: null, bg: null };
const WEATHER_FILE = path.join(DATA, 'weather.json');
const weatherKey = () => [settings.location.lat, settings.location.lon, settings.weather.source, settings.weather.stationNo, settings.weather.blend, WX.KEYED.map(k => !!settings.weather.keys[k]).join('')].join('|');
try {
  const c = JSON.parse(fs.readFileSync(WEATHER_FILE, 'utf8'));
  if (c.key === weatherKey() && c.model) Object.assign(state, { model: c.model, used: c.used, fallback: c.fallback || null, weatherFetchedAt: c.fetchedAt });
} catch (_) {}

async function fetchT(url, ms = 15000, opts = {}) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const ua = `${APP}/${PKG.version} (+${PKG.homepage || 'https://github.com'})`;
    const r = await fetch(url, { ...opts, signal: ctl.signal, headers: { 'User-Agent': ua, ...(opts.headers || {}) } });
    if (!r.ok) { const er = new UserError('http', { status: r.status, host: new URL(url).host }); er.message = `HTTP ${r.status} ${new URL(url).host}`; throw er; }
    return r;
  } catch (e) {
    if (e.name === 'AbortError') throw new UserError('timeout', { host: new URL(url).host });
    if (e instanceof TypeError) throw new UserError('network', { host: new URL(url).host });
    throw e;
  } finally { clearTimeout(t); }
}

// Elevation (for MGM's two-station blend and MET Norway), fetched once from Open-Meteo
async function ensureElevation() {
  if (settings.location.elev != null) return;
  if (MOCK) { settings.location.elev = 1087; saveSettings(); return; }
  try {
    const j = await (await fetchT(`https://api.open-meteo.com/v1/elevation?latitude=${settings.location.lat}&longitude=${settings.location.lon}`)).json();
    const e = Array.isArray(j.elevation) ? j.elevation[0] : null;
    if (Number.isFinite(e)) { settings.location.elev = Math.round(e); saveSettings(); log('elevation:', settings.location.elev, 'm'); }
  } catch (e) { log('elevation lookup failed:', e.message); }
}
// Time zone of the location (Open-Meteo answers with it); needed for dates and the clock
async function ensureTimezone() {
  if (settings.location.tz || MOCK) return;
  try {
    const j = await (await fetchT(`https://api.open-meteo.com/v1/forecast?latitude=${settings.location.lat}&longitude=${settings.location.lon}&timezone=auto&forecast_days=1&daily=sunrise`)).json();
    if (j.timezone) { settings.location.tz = j.timezone; saveSettings(); log('time zone:', j.timezone); closeAllPages(); }
  } catch (e) { log('time zone lookup failed:', e.message); }
}

async function refreshWeather() {
  await ensureTimezone();
  await ensureElevation();
  const loc = settings.location, W = settings.weather;
  let r;
  try {
    if (MOCK) { const used = WX.resolveSource(W.source, loc); r = { model: require('./mock').model(used, tz()), used, fallback: false }; }
    else r = await WX.fetchWeather(fetchT, { source: W.source, loc, tz: tz(), keys: W.keys, mgm: { stationNo: W.stationNo, blend: W.blend } });
  } catch (e) { fail('weather', e); return; }
  Object.assign(state, { model: r.model, used: r.used, fallback: r.fallback ? { wanted: r.wanted, error: r.error, errKey: r.errKey, errVars: r.errVars, keyError: !!r.keyError } : null, weatherFetchedAt: Date.now() });
  fs.writeFileSync(WEATHER_FILE, JSON.stringify({ model: r.model, used: r.used, fallback: state.fallback, fetchedAt: state.weatherFetchedAt, key: weatherKey() }));
  const blend = r.model.extra && r.model.extra.blend;
  ok('weather', { warn: r.fallback ? `${r.error} → Open-Meteo` : blend && blend.failed ? 'blend:' + blend.failed : '' });
  log('weather updated:', r.model.name + (r.fallback ? ' (fallback)' : '') + (blend && blend.temp != null ? ` · blend ${blend.lower.short} ${blend.lower.temp}° + ${blend.upper.short} ${blend.upper.temp}° → ${blend.temp}°` : ''));
  await refreshAlerts();
}

async function refreshAlerts() {
  const A = settings.alerts;
  try {
    const r = MOCK ? { source: 'mock', alerts: require('./mock').alerts() } :
      await ALERTS.fetchAlerts(fetchT, { source: A.source, loc: settings.location, region: A.region, model: state.model, minLevel: A.minLevel });
    state.alerts = r.alerts; state.alertSource = r.source;
    ok('alerts');
  } catch (e) { fail('alerts', e); }
}

function currentWx(lang = settings.language) {
  try { return WX.view(state.model, { lat: settings.location.lat, lon: settings.location.lon, tz: tz(), now: new Date(), lang, clock: settings.units.clock }); }
  catch (e) { log('weather view failed:', e.message); return null; }
}

// Alerts as the screen shows them (translated, with times)
function alertsView(lang = settings.language) {
  const now = Date.now();
  const h12 = settings.units.clock === '12h';
  const fmt = new Intl.DateTimeFormat(I18N.t(lang, 'locale'), { timeZone: tz(), weekday: 'short', hour: 'numeric', minute: '2-digit', hourCycle: h12 ? 'h12' : 'h23' });
  return state.alerts.filter(a => !a.end || a.end > now).map(a => ({
    level: a.level, type: a.type, source: a.source, area: a.area,
    title: a.source === 'MGM' || !a.event ? I18N.t(lang, 'hazard.' + a.type) : a.event,
    when: a.start && a.start > now ? I18N.t(lang, 'alert.from', { time: fmt.format(new Date(a.start)) }) : a.end ? I18N.t(lang, 'alert.until', { time: fmt.format(new Date(a.end)) }) : '',
    levelText: I18N.t(lang, 'alert.' + a.level),
  }));
}

// ================================================================ backgrounds
let bingList = { fetchedAt: 0, images: [] };
let bgSlot = null;
let bgOffset = 0;
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 16);
const isBlocked = id => settings.bg.blocked.some(b => b.id === id);

async function download(url, file) {
  if (fs.existsSync(file)) { fs.utimesSync(file, new Date(), new Date()); return file; }
  const r = await fetchT(url, 30000);
  fs.writeFileSync(file + '.tmp', Buffer.from(await r.arrayBuffer()));
  fs.renameSync(file + '.tmp', file);
  return file;
}

function pruneBgCache(keep = 40) {
  const files = fs.readdirSync(BG_DIR).filter(f => IMG_RE.test(f))
    .map(f => ({ f, t: fs.statSync(path.join(BG_DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t);
  for (const x of files.slice(keep)) if (!state.bg || state.bg.id !== x.f) fs.unlinkSync(path.join(BG_DIR, x.f));
}

async function pickBing(slot) {
  if (Date.now() - bingList.fetchedAt > 6 * 3600e3 || !bingList.images.length) {
    const mkt = settings.language === 'tr' ? 'tr-TR' : 'en-US';
    const j = await (await fetchT(`https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=${mkt}`)).json();
    bingList = { fetchedAt: Date.now(), images: j.images || [] };
  }
  const list = bingList.images.map(img => ({ img, id: 'bing-' + hash(img.url) + '.jpg' })).filter(x => !isBlocked(x.id));
  if (!list.length) throw new UserError('bingHidden');
  const { img, id } = list[((slot % list.length) + list.length) % list.length];
  const file = await download('https://www.bing.com' + img.url, path.join(BG_DIR, id));
  return { id, file, credit: (img.copyright || '').trim(), source: 'bing' };
}

async function pickPicsum() {
  for (let i = 0; i < 4; i++) {
    const r = await fetchT('https://picsum.photos/1920/1080.jpg', 30000);
    const pid = r.headers.get('picsum-id') || hash(String(Date.now()));
    const id = 'picsum-' + pid + '.jpg';
    const buf = Buffer.from(await r.arrayBuffer());
    if (isBlocked(id)) continue;
    const file = path.join(BG_DIR, id);
    fs.writeFileSync(file, buf);
    let author = '';
    try { author = (await (await fetchT(`https://picsum.photos/id/${pid}/info`)).json()).author; } catch (_) {}
    return { id, file, author, credit: author ? T('photo', { name: author }) : '', source: 'picsum' };
  }
  throw new UserError('picsumNone');
}

// ---- photos that match the weather (Unsplash / Pexels)
// Current condition + day/night → search words. Results are kept for 12 h; the list advances with the interval.
const MOODS = {
  'clear-day': 'sunny blue sky landscape', 'clear-night': 'starry night sky landscape',
  'partly-day': 'clouds blue sky landscape', 'partly-night': 'moon clouds night sky',
  'cloudy-day': 'overcast cloudy sky landscape', 'cloudy-night': 'cloudy night city lights',
  'fog': 'foggy misty landscape', 'rain-day': 'rainy day landscape', 'rain-night': 'rainy night street lights',
  'snow-day': 'snowy winter landscape', 'snow-night': 'snowy winter night', 'storm': 'thunderstorm lightning sky',
};
function currentMood() {
  const w = currentWx();
  if (!w || !w.current) return 'cloudy-day';
  const c = w.current.code, dn = w.current.isDay ? 'day' : 'night';
  if (c >= 95) return 'storm';
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return 'snow-' + dn;
  if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return 'rain-' + dn;
  if (c === 45 || c === 48) return 'fog';
  if (c === 3) return 'cloudy-' + dn;
  if (c === 2 || c === 1) return 'partly-' + dn;
  return 'clear-' + dn;
}
const moodLists = {};   // "<provider>:<mood>" → { at, items:[{pid,url,author,service,track}] }
const PHOTO_NAME = { unsplash: 'Unsplash', pexels: 'Pexels' };

async function searchPhotos(provider, key, query) {
  const q = encodeURIComponent(query);
  if (provider === 'pexels') {
    const j = await (await fetchT(`https://api.pexels.com/v1/search?query=${q}&orientation=landscape&size=large&per_page=40`, 20000, { headers: { Authorization: key } })).json();
    return (j.photos || []).map(p => ({ pid: 'pexels-' + p.id, url: p.src && (p.src.large2x || p.src.original), author: p.photographer || '?', service: 'Pexels' })).filter(x => x.url);
  }
  const j = await (await fetchT(`https://api.unsplash.com/search/photos?query=${q}&orientation=landscape&content_filter=high&per_page=30`, 20000,
    { headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' } })).json();
  return (j.results || []).map(p => ({
    pid: 'unsplash-' + p.id,
    url: p.urls && p.urls.raw ? p.urls.raw + '&w=2048&q=80&fm=jpg&fit=max' : (p.urls && p.urls.full),
    author: (p.user && p.user.name) || '?', service: 'Unsplash',
    track: p.links && p.links.download_location,
  })).filter(x => x.url);
}

async function pickWeather(slot) {
  const provider = settings.bg.provider, key = settings.bg.keys[provider];
  if (!key) throw new UserError('photoKeyMissing', { service: PHOTO_NAME[provider] });
  const mood = currentMood();
  const lk = provider + ':' + mood;
  let L = moodLists[lk];
  if (!L || Date.now() - L.at > 12 * 3600e3 || !L.items.length) {
    let items;
    try { items = await searchPhotos(provider, key, MOODS[mood]); }
    catch (e) {
      if (/HTTP 40[13]/.test(e.message)) throw new UserError('photoKeyRejected', { service: PHOTO_NAME[provider] });
      throw e;
    }
    if (!items.length) throw new UserError('photoNone', { service: PHOTO_NAME[provider] });
    L = moodLists[lk] = { at: Date.now(), items };
  }
  const list = L.items.filter(x => !isBlocked(x.pid + '.jpg'));
  if (!list.length) throw new UserError('weatherPhotosHidden');
  const it = list[((slot % list.length) + list.length) % list.length];
  const id = it.pid + '.jpg';
  const file = await download(it.url, path.join(BG_DIR, id));
  // Unsplash API guidelines: report the download of a photo that is used
  if (it.track) fetchT(it.track, 10000, { headers: { Authorization: 'Client-ID ' + key } }).catch(() => {});
  return { id, file, author: it.author, service: it.service, credit: T('photo', { name: `${it.author} / ${it.service}` }), source: 'weather', moodKey: mood };
}

function localPhotos() {
  return fs.readdirSync(LOCAL_BG_DIR).filter(f => IMG_RE.test(f)).sort();
}

function pickLocal(slot) {
  const files = localPhotos().filter(f => !isBlocked('local:' + f));
  if (!files.length) throw new UserError('noLocalPhotos');
  const f = files[((slot % files.length) + files.length) % files.length];
  return { id: 'local:' + f, file: path.join(LOCAL_BG_DIR, f), credit: '', source: 'local' };
}

// The credit line follows the current language
const creditOf = bg => (!bg ? '' : bg.author ? T('photo', { name: bg.service ? `${bg.author} / ${bg.service}` : bg.author }) : bg.credit || '');

async function refreshBackground(force = false) {
  const slot = Math.floor(Date.now() / (settings.bg.changeMin * 60e3)) + bgOffset;
  // with weather-matched photos, a change in the weather (e.g. snow starts) changes the photo right away
  const moodChanged = settings.bg.source === 'weather' && state.bg && state.bg.source === 'weather' && state.bg.moodKey !== currentMood();
  if (!force && !moodChanged && slot === bgSlot && state.bg && !isBlocked(state.bg.id) && fs.existsSync(state.bg.file)) return;
  try {
    const src = settings.bg.source;
    state.bg = src === 'picsum' ? await pickPicsum() : src === 'local' ? pickLocal(slot) : src === 'weather' ? await pickWeather(slot) : await pickBing(slot);
    bgSlot = slot;
    pruneBgCache();
    ok('bg');
    log('background:', state.bg.id);
  } catch (e) {
    fail('bg', e);
    // fallback: Bing, then your own photos
    if (settings.bg.source === 'weather') { try { state.bg = await pickBing(slot); bgSlot = slot; return; } catch (_) {} }
    try { state.bg = pickLocal(slot); bgSlot = slot; } catch (_) { if (state.bg && isBlocked(state.bg.id)) state.bg = null; }
  }
}

// ================================================================ rendering
// screen key: "<profile>_<layout>[@2x]"
const parseKey = key => {
  const m = /^([a-z0-9-]+)_(landscape|portrait)(@2x)?$/.exec(key);
  return m && settings.profiles[m[1]] ? { profile: m[1], layout: m[2], scale: m[3] ? 2 : 1 } : null;
};
const screenFile = key => path.join(SCREEN_DIR, key + '.jpg');
const lastRequested = {};
const ALWAYS = [`${DEFAULT_PROFILE_ID}_landscape`, `${DEFAULT_PROFILE_ID}_portrait`];
const activeKeys = () => {
  const now = Date.now();
  const recent = Object.keys(lastRequested).filter(k => now - lastRequested[k] < 15 * 60e3 && parseKey(k));
  return [...new Set([...ALWAYS, ...recent])];
};

let browser = null;
const pages = {};
let pagesTz = null;

async function closeAllPages() {
  for (const k of Object.keys(pages)) { try { await pages[k].context().close(); } catch (_) {} delete pages[k]; }
}

async function getPage(key) {
  if (!browser || !browser.isConnected()) {
    const { chromium } = require('playwright-core');
    browser = await chromium.launch({ executablePath: env.CHROME_PATH || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
    for (const k of Object.keys(pages)) delete pages[k];
    log('chromium started');
  }
  if (pagesTz !== tz() + settings.language) { await closeAllPages(); pagesTz = tz() + settings.language; }
  if (!pages[key] || pages[key].isClosed()) {
    const k = parseKey(key);
    const ctx = await browser.newContext({ viewport: SIZES[k.layout], deviceScaleFactor: k.scale, locale: I18N.t(settings.language, 'locale'), timezoneId: tz() });
    pages[key] = await ctx.newPage();
  }
  return pages[key];
}

async function shoot(key, extra = '') {
  const k = parseKey(key);
  const page = await getPage(key);
  await page.goto(`http://127.0.0.1:${PORT}/dashboard?layout=${k.layout}&profile=${k.profile}${extra}&t=${Date.now()}`, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction('window.__ready === true', null, { timeout: 20000 }).catch(() => log('warning: page did not signal ready', key));
  const img = await page.screenshot({ type: 'jpeg', quality: JPEG_Q });
  if (!extra) {
    // animated icon positions, stored under the layout's 1x key (CSS pixels)
    const animInfo = await page.evaluate(() => window.__anim || null).catch(() => null);
    const base = key.replace('@2x', '');
    try { fs.writeFileSync(screenFile(base).replace(/\.jpg$/, '.json'), JSON.stringify(animInfo || { icons: [] })); } catch (_) {}
  }
  return img;
}

async function renderScreen(key) {
  if (!parseKey(key)) return;
  const out = screenFile(key);
  fs.writeFileSync(out + '.tmp.jpg', await shoot(key));
  fs.renameSync(out + '.tmp.jpg', out);
}

// all render jobs run one after another
let queue = Promise.resolve();
const enqueue = fn => (queue = queue.then(fn, fn));

async function closeIdlePages(keep) {
  for (const key of Object.keys(pages)) {
    if (!keep.includes(key)) { try { await pages[key].context().close(); } catch (_) {} delete pages[key]; }
  }
}

function renderAll() {
  return enqueue(async () => {
    const t0 = Date.now();
    try {
      if (Date.now() - state.weatherFetchedAt > settings.weatherRefreshMin * 60e3) await refreshWeather();
      await refreshBackground();
      const keys = activeKeys();
      for (const key of keys) await renderScreen(key);
      await closeIdlePages(keys);
      ok('render', { ms: Date.now() - t0, screens: keys });
    } catch (e) {
      fail('render', e);
      try { await browser?.close(); } catch (_) {}
      browser = null;
    }
  });
}

function scheduleNextMinute() {
  setTimeout(async () => { await renderAll(); scheduleNextMinute(); }, 60e3 - (Date.now() % 60e3) + 150);
}

// ================================================================ http helpers
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon' };

function sendFile(res, file, cache = 'no-store') {
  fs.readFile(file, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': cache, 'Content-Length': buf.length });
    res.end(buf);
  });
}
function sendHtml(res, html) {
  const buf = Buffer.from(html);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': buf.length });
  res.end(buf);
}
function json(res, obj, code = 200) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { reject(new Error('request too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
const readJson = async req => { const b = await readBody(req); return b.length ? JSON.parse(b.toString('utf8')) : {}; };

// The iPad page, with its few texts in the current language
function viewerHtml() {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  return fs.readFileSync(path.join(PUBLIC, 'viewer.html'), 'utf8')
    .replace(/\{\{LANG\}\}/g, settings.language).replace(/\{\{TITLE\}\}/g, APP)
    .replace(/\{\{LOADING\}\}/g, esc(T('loading'))).replace(/\{\{UNREACHABLE\}\}/g, esc(T('unreachable')));
}

// ================================================================ admin: authentication
const pwHash = (salt, pw) => crypto.scryptSync(pw, salt, 32).toString('hex');
function authorized(req) {
  if (!settings.admin.hash) return true;
  const m = /^Basic (.+)$/.exec(req.headers.authorization || '');
  if (!m) return false;
  const pw = Buffer.from(m[1], 'base64').toString('utf8').split(':').slice(1).join(':');
  const a = Buffer.from(pwHash(settings.admin.salt, pw), 'hex'), b = Buffer.from(settings.admin.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// API keys never go back to the browser: only whether one is set, and its last 4 characters
const mask = obj => Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k, v ? '…' + v.slice(-4) : '']));
function publicSettings() {
  const { admin, ...rest } = settings;
  return { ...rest, weather: { ...settings.weather, keys: mask(settings.weather.keys) }, bg: { ...settings.bg, keys: mask(settings.bg.keys) }, hasPassword: !!admin.hash };
}

function adminState(lang = settings.language) {
  const w = currentWx(lang);
  const now = Date.now();
  return {
    app: APP, version: PKG.version, homepage: PKG.homepage || null,
    settings: publicSettings(), tz: tz(), now, mock: MOCK,
    status: Object.fromEntries(Object.entries(status).map(([k, v]) => [k, v && v.errKey ? { ...v, err: I18N.t(lang, 'msg.' + v.errKey, v.errVars) } : v])),
    providers: WX.catalog(),
    weatherSource: { selected: settings.weather.source, resolved: WX.resolveSource(settings.weather.source, settings.location), used: state.used,
      fallback: state.fallback ? { ...state.fallback, error: state.fallback.errKey ? I18N.t(lang, 'msg.' + state.fallback.errKey, state.fallback.errVars) : state.fallback.error } : null },
    alertSource: { selected: settings.alerts.source, resolved: ALERTS.resolveSource(settings.alerts.source, settings.location), meteoalarm: !!ALERTS.METEOALARM[settings.location.country] },
    alerts: alertsView(lang),
    bg: state.bg ? { id: state.bg.id, credit: creditOf(state.bg), source: state.bg.source, mood: state.bg.moodKey || null } : null,
    photos: localPhotos().map(f => ({ name: f, size: fs.statSync(path.join(LOCAL_BG_DIR, f)).size, blocked: isBlocked('local:' + f) })),
    weather: w ? { temp: w.current.temp, feels: w.current.feels, humidity: w.current.humidity, wind: w.current.wind, code: w.current.code, isDay: w.current.isDay, label: w.current.label,
      source: w.source, provider: w.provider, station: w.station, blend: w.blend, today: w.today, sun: w.sun, observed: w.current.observed, fetchedAt: state.weatherFetchedAt } : null,
    devices: Object.entries(devices).filter(([, d]) => now - d.at < 24 * 3600e3).map(([ip, d]) => ({ ip, ...d })).sort((a, b) => b.at - a.at),
  };
}

function rerenderSoon() { renderAll(); }

async function handleAdminApi(req, res, p) {
  const m = req.method;
  const url = new URL(req.url, 'http://x');
  // the admin page sends its own language, so texts in the state (warnings, conditions) match it
  const lang = I18N.pick(url.searchParams.get('lang') || settings.language);
  const adminState_ = adminState;
  const adminStateL = () => adminState_(lang);
  if (p === '/admin/api/state' && m === 'GET') return json(res, adminStateL());
  if (p === '/admin/api/log' && m === 'GET') return json(res, { lines: clientLog.map(l => JSON.parse(l)) });

  if (p === '/admin/api/settings' && m === 'PUT') {
    const body = await readJson(req);
    const wxSig = () => JSON.stringify([settings.location, settings.weather]);
    const alSig = () => JSON.stringify(settings.alerts);
    const bgSig = () => [settings.bg.source, settings.bg.changeMin, settings.bg.provider, settings.bg.keys[settings.bg.provider]].join('/');
    const before = { wx: wxSig(), al: alSig(), bg: bgSig(), lang: settings.language };
    const next = { ...settings };
    if (body.location) {
      const L = body.location, lat = parseFloat(L.lat), lon = parseFloat(L.lon);
      if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return json(res, { error: I18N.t(lang, 'msg.badCoords') }, 400);
      const moved = lat !== settings.location.lat || lon !== settings.location.lon;
      next.location = {
        name: String(L.name || '').slice(0, 80) || `${lat}, ${lon}`, lat, lon,
        elev: Number.isFinite(+L.elev) && L.elev !== null && L.elev !== '' ? +L.elev : moved ? null : settings.location.elev,
        country: L.country || (moved ? null : settings.location.country), admin1: L.admin1 || null, admin2: L.admin2 || null,
        tz: L.tz || (moved ? null : settings.location.tz),
      };
      if (moved && !body.weather) next.weather = { ...settings.weather, stationNo: null }; // a new place gets MGM's own station choice
    }
    if (body.language) next.language = body.language;
    if (body.units) next.units = { ...settings.units, ...body.units };
    if (body.setupDone != null) next.setupDone = !!body.setupDone;
    if (body.weatherRefreshMin != null) next.weatherRefreshMin = body.weatherRefreshMin;
    if (body.weather) {
      const { keys, ...rest } = body.weather;
      next.weather = { ...next.weather, ...rest, keys: { ...settings.weather.keys, ...(keys && typeof keys === 'object' ? keys : {}) } };
    }
    if (body.alerts) next.alerts = { ...settings.alerts, ...body.alerts };
    if (body.bg) next.bg = { ...settings.bg, ...(body.bg.source ? { source: body.bg.source } : {}), ...(body.bg.changeMin ? { changeMin: body.bg.changeMin } : {}),
      ...(body.bg.provider ? { provider: body.bg.provider } : {}),
      keys: { ...settings.bg.keys, ...(body.bg.keys && typeof body.bg.keys === 'object' ? body.bg.keys : {}) } };
    if (body.profiles) next.profiles = body.profiles;
    settings = normalize({ ...next, admin: settings.admin });
    saveSettings();
    if (wxSig() !== before.wx) { state.weatherFetchedAt = 0; await refreshWeather(); }
    else if (alSig() !== before.al) await refreshAlerts();
    if (before.lang !== settings.language) bingList.fetchedAt = 0;
    if (bgSig() !== before.bg) { bgOffset = 0; await refreshBackground(true); }
    rerenderSoon();
    return json(res, adminStateL());
  }

  if (p === '/admin/api/refresh' && m === 'POST') {
    await refreshWeather(); await renderAll();
    return json(res, adminStateL());
  }
  // Try a provider (and an API key that is not saved yet) without changing anything
  if (p === '/admin/api/weather/test' && m === 'POST') {
    const { source, key } = await readJson(req);
    if (!WX.PROVIDERS[source]) return json(res, { error: I18N.t(lang, 'msg.unknownSource') }, 400);
    const keys = { ...settings.weather.keys, ...(key ? { [source]: String(key).trim() } : {}) };
    try {
      const model = MOCK ? require('./mock').model(source, tz()) : await WX.PROVIDERS[source].fetch(fetchT, { lat: settings.location.lat, lon: settings.location.lon, elev: settings.location.elev, tz: tz(), key: keys[source], mgm: { stationNo: settings.weather.stationNo, blend: settings.weather.blend } });
      const v = WX.view(model, { lat: settings.location.lat, lon: settings.location.lon, tz: tz(), lang: settings.language, clock: settings.units.clock });
      return json(res, { ok: true, temp: v.current.temp, label: v.current.label, days: v.daily.length, today: v.today });
    } catch (e) { return json(res, { ok: false, error: msgOf(lang, e), keyError: e.code === 'KEY' }); }
  }
  if (p === '/admin/api/bg/next' && m === 'POST') {
    bgOffset++; await refreshBackground(true); rerenderSoon();
    return json(res, adminStateL());
  }
  if (p === '/admin/api/bg/block' && m === 'POST') {
    if (state.bg && !isBlocked(state.bg.id)) {
      settings.bg.blocked.push({ id: state.bg.id, credit: creditOf(state.bg) || state.bg.id, at: Date.now() });
      saveSettings();
    }
    bgOffset++; await refreshBackground(true); rerenderSoon();
    return json(res, adminStateL());
  }
  if (p === '/admin/api/bg/unblock' && m === 'POST') {
    const { id } = await readJson(req);
    settings.bg.blocked = settings.bg.blocked.filter(b => b.id !== id);
    saveSettings();
    return json(res, adminStateL());
  }

  if (p === '/admin/api/mgm/stations' && m === 'GET') {
    if (MOCK) return json(res, { elev: 1087, blend: { lower: { name: 'ÇANKAYA/TBMM', short: 'TBMM', elev: 927 }, upper: { name: 'ÇANKAYA/ÇALDAĞ', short: 'ÇALDAĞ', elev: 1295 } }, merkez: { il: 'Ankara', ilce: 'Çankaya', defaultStation: 18046 }, stations: [{ no: 18046, name: 'ÇANKAYA/TBMM', ilce: 'Çankaya', km: 3.5, elev: 927, temp: 3.5, hasHumidity: true }, { no: 18256, name: 'ÇANKAYA/ÇALDAĞ', ilce: 'Çankaya', km: 4, elev: 1295, temp: 1.2, hasHumidity: false }] });
    try {
      await ensureElevation();
      const mgm = WX.PROVIDERS.mgm;
      const r = await mgm.listStations(fetchT, settings.location);
      r.blend = await mgm.blendPreview(fetchT, settings.location).catch(() => null);
      r.elev = settings.location.elev;
      return json(res, r);
    } catch (e) { return json(res, { error: I18N.t(lang, 'msg.mgmListFailed', { e: msgOf(lang, e) }) }, 502); }
  }
  if (p === '/admin/api/alerts/regions' && m === 'GET') {
    try { return json(res, { regions: await ALERTS.meteoAlarmRegions(fetchT, settings.location.country) }); }
    catch (e) { return json(res, { error: msgOf(lang, e) }, 502); }
  }
  if (p === '/admin/api/geocode' && m === 'GET') {
    const q = url.searchParams.get('q') || '';
    if (q.trim().length < 2) return json(res, { results: [] });
    if (MOCK) return json(res, { results: [{ name: 'Yıldız', admin1: 'Ankara', admin2: 'Çankaya', country: 'Türkiye', country_code: 'TR', lat: 39.8879, lon: 32.8631, elev: 1087, tz: 'Europe/Istanbul' }] });
    try {
      const lang = I18N.pick(url.searchParams.get('lang') || settings.language);
      const j = await (await fetchT('https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name: q, count: '8', language: lang, format: 'json' }))).json();
      return json(res, { results: (j.results || []).map(x => ({ name: x.name, admin1: x.admin1 || '', admin2: x.admin2 || '', country: x.country || '', country_code: x.country_code || '', lat: x.latitude, lon: x.longitude, elev: x.elevation, tz: x.timezone })) });
    } catch (e) { return json(res, { error: I18N.t(lang, 'msg.searchFailed', { e: msgOf(lang, e) }) }, 502); }
  }

  if (p === '/admin/api/photos' && m === 'POST') {
    const name = (url.searchParams.get('name') || 'photo.jpg')
      .normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-').slice(-80) || 'photo.jpg';
    if (!IMG_RE.test(name)) return json(res, { error: I18N.t(lang, 'msg.imageType') }, 400);
    const buf = await readBody(req, 30e6);
    let target = path.join(LOCAL_BG_DIR, name);
    if (fs.existsSync(target)) target = path.join(LOCAL_BG_DIR, Date.now() + '-' + name);
    fs.writeFileSync(target, buf);
    return json(res, adminStateL());
  }
  const del = /^\/admin\/api\/photos\/(.+)$/.exec(p);
  if (del && m === 'DELETE') {
    const f = path.basename(decodeURIComponent(del[1]));
    const file = path.join(LOCAL_BG_DIR, f);
    if (fs.existsSync(file)) fs.unlinkSync(file);
    if (state.bg && state.bg.id === 'local:' + f) { await refreshBackground(true); rerenderSoon(); }
    return json(res, adminStateL());
  }

  if (p === '/admin/api/password' && m === 'POST') {
    const { password } = await readJson(req);
    if (password) {
      if (String(password).length < 4) return json(res, { error: I18N.t(lang, 'msg.passwordShort') }, 400);
      const salt = crypto.randomBytes(16).toString('hex');
      settings.admin = { salt, hash: pwHash(salt, String(password)) };
    } else settings.admin = { salt: null, hash: null };
    saveSettings();
    return json(res, adminStateL());
  }

  return json(res, { error: 'not found' }, 404);
}

// ================================================================ http server
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://x');
    const p = u.pathname;

    if (p === '/' || p === '/ipad') return sendHtml(res, viewerHtml());
    if (p === '/dashboard') return sendFile(res, path.join(PUBLIC, 'dashboard.html'));
    if (p === '/favicon.ico' || p === '/favicon.svg') return sendFile(res, path.join(PUBLIC, 'favicon.svg'), 'max-age=86400');
    if (p.startsWith('/static/')) {
      const f = path.normalize(path.join(PUBLIC, p.slice(8)));
      if (!f.startsWith(PUBLIC + path.sep)) { res.writeHead(403); return res.end(); }
      return sendFile(res, f, 'no-cache');
    }

    // /screen/landscape.json → animated icon positions (the iPad draws them on top of the image)
    const jm = /^\/screen\/(?:([a-z0-9-]+)\/)?(landscape|portrait)\.json$/.exec(p);
    if (jm) {
      const f = screenFile(`${jm[1] || DEFAULT_PROFILE_ID}_${jm[2]}`).replace(/\.jpg$/, '.json');
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      try { return res.end(fs.readFileSync(f)); } catch (_) { return res.end('{"icons":[]}'); }
    }
    // /screen/landscape.jpg  or  /screen/<profile>/portrait@2x.jpg
    const sm = /^\/screen\/(?:([a-z0-9-]+)\/)?(landscape|portrait)(@2x)?\.jpg$/.exec(p);
    if (sm) {
      // old links used the Turkish default profile id
      const prof = sm[1] === 'varsayilan' ? DEFAULT_PROFILE_ID : sm[1] || DEFAULT_PROFILE_ID;
      const key = `${prof}_${sm[2]}${sm[3] || ''}`;
      if (!parseKey(key)) { res.writeHead(404); return res.end('no such screen'); }
      // ?icons=filled: one-off preview with another icon style (not stored)
      const iconsQ = u.searchParams.get('icons');
      if (iconsQ && ICON_STYLES.includes(iconsQ)) {
        const buf = await enqueue(() => shoot(key, '&icons=' + iconsQ));
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store', 'Content-Length': buf.length });
        return res.end(buf);
      }
      lastRequested[key] = Date.now();
      const ip = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
      devices[ip] = { at: Date.now(), ua: String(req.headers['user-agent'] || '').slice(0, 200), layout: sm[2], profile: prof, retina: !!sm[3] };
      const f = screenFile(key);
      let fresh = false;
      try { const mt = fs.statSync(f).mtimeMs; fresh = mt > status.startedAt && Date.now() - mt < 90e3; } catch (_) {}
      if (!fresh) await enqueue(() => renderScreen(key).catch(e => fail('render', e)));
      return sendFile(res, f);
    }

    if (p === '/bg/current') {
      if (!state.bg) { res.writeHead(404); return res.end(); }
      return sendFile(res, state.bg.file, 'no-cache');
    }
    if (p === '/api/state') {
      const pid = settings.profiles[u.searchParams.get('profile')] ? u.searchParams.get('profile') : DEFAULT_PROFILE_ID;
      return json(res, {
        location: settings.location.name, tz: tz(), now: Date.now(), lang: settings.language, units: settings.units,
        wx: currentWx(), fallback: !!state.fallback, weatherFetchedAt: state.weatherFetchedAt,
        alerts: alertsView(),
        bg: state.bg ? { url: '/bg/current?v=' + encodeURIComponent(state.bg.id), credit: creditOf(state.bg) } : null,
        profile: settings.profiles[pid],
      });
    }
    if (p === '/health') { res.writeHead(200); return res.end('ok'); }
    // iPads poll this: when the server restarts (new version), they reload themselves
    if (p === '/version') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end(String(status.startedAt)); }

    // diagnostics sent by the iPad page (last 200 lines are kept)
    if (p === '/api/log' && req.method === 'POST') {
      try {
        const b = JSON.parse((await readBody(req, 20000)).toString('utf8'));
        const line = JSON.stringify({ at: new Date().toISOString(), ip: req.socket.remoteAddress, ...b });
        clientLog.push(line); if (clientLog.length > 200) clientLog.shift();
        log('ipad:', line.slice(0, 400));
      } catch (_) {}
      res.writeHead(204); return res.end();
    }

    if (p === '/admin' || p === '/admin/' || p.startsWith('/admin/')) {
      if (!authorized(req)) {
        res.writeHead(401, { 'WWW-Authenticate': `Basic realm="${APP}", charset="UTF-8"`, 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Password required');
      }
      if (p === '/admin' || p === '/admin/') return sendFile(res, path.join(PUBLIC, 'admin.html'));
      const ph = /^\/admin\/photo\/(.+)$/.exec(p);
      if (ph) return sendFile(res, path.join(LOCAL_BG_DIR, path.basename(decodeURIComponent(ph[1]))), 'max-age=3600');
      if (p.startsWith('/admin/api/')) return await handleAdminApi(req, res, p);
    }

    res.writeHead(404); res.end('not found');
  } catch (e) {
    log('request error:', e.message);
    if (!res.headersSent) json(res, { error: e.message }, 500); else res.end();
  }
});

server.listen(PORT, async () => {
  log(`${APP} ${PKG.version} on http://0.0.0.0:${PORT}  location: ${settings.location.name}  weather: ${settings.weather.source}  background: ${settings.bg.source}${MOCK ? '  (MOCK)' : ''}`);
  if (state.model) { status.weather.okAt = state.weatherFetchedAt; await refreshAlerts(); } // cached weather: still fetch the warnings now
  await renderAll();
  scheduleNextMinute();
});

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, async () => { try { await browser?.close(); } catch (_) {} process.exit(0); });
