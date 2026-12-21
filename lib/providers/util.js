// Helpers shared by the weather providers.
'use strict';

const R = Math.PI / 180;
const valid = v => typeof v === 'number' && Number.isFinite(v) && v > -9000;

function km(lat1, lon1, lat2, lon2) {
  const dl = (lat2 - lat1) * R, dn = (lon2 - lon1) * R;
  const h = Math.sin(dl / 2) ** 2 + Math.cos(lat1 * R) * Math.cos(lat2 * R) * Math.sin(dn / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// Local calendar date (YYYY-MM-DD) of a timestamp in a time zone
const ymdFmt = new Map();
function ymd(ms, tz) {
  if (!ymdFmt.has(tz)) ymdFmt.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }));
  return ymdFmt.get(tz).format(new Date(ms));
}
const hourFmt = new Map();
function localHour(ms, tz) {
  if (!hourFmt.has(tz)) hourFmt.set(tz, new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }));
  return +hourFmt.get(tz).format(new Date(ms));
}

// Build daily min/max from an hourly (or 3-hourly) series when a provider has no daily block.
// The day's condition is the "worst" code between 09:00 and 21:00 (storm > snow > rain > fog > clouds).
const severity = c => (c >= 95 ? 9 : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 8 : c === 66 || c === 67 || c === 56 || c === 57 ? 7
  : (c >= 61 && c <= 65) || (c >= 80 && c <= 82) ? 6 : c >= 51 && c <= 55 ? 5 : c === 45 || c === 48 ? 4 : c);
function dailyFromHourly(hours, tz) {
  const days = new Map();
  for (const h of hours) {
    if (!valid(h.temp)) continue;
    const d = ymd(h.at, tz);
    if (!days.has(d)) days.set(d, { date: d, max: -Infinity, min: Infinity, code: null, sev: -1, pop: null, n: 0 });
    const x = days.get(d);
    x.max = Math.max(x.max, h.tmax != null ? h.tmax : h.temp);
    x.min = Math.min(x.min, h.tmin != null ? h.tmin : h.temp);
    x.n++;
    const hr = localHour(h.at, tz);
    if (h.code != null && hr >= 9 && hr <= 21 && severity(h.code) > x.sev) { x.sev = severity(h.code); x.code = h.code; x.labelKey = h.labelKey; }
    if (h.code != null && x.code == null) { x.code = h.code; x.labelKey = h.labelKey; }
    if (h.pop != null) x.pop = Math.max(x.pop || 0, h.pop);
  }
  return [...days.values()].map(({ sev, n, ...d }) => d);
}

// Compass text ("NW") → degrees
const COMPASS = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
const compassDeg = s => (s && COMPASS[String(s).toUpperCase()] != null ? COMPASS[String(s).toUpperCase()] : null);

// Errors shown to people carry a translation key (public/i18n.js → msg.*); the message is the English text
class UserError extends Error {
  constructor(key, vars, code) { super(require('../../public/i18n').t('en', 'msg.' + key, vars)); this.key = key; this.vars = vars || {}; if (code) this.code = code; }
}
const KeyError = (key, vars) => new UserError(key, vars, 'KEY');

module.exports = { valid, km, ymd, localHour, dailyFromHourly, compassDeg, severity, KeyError, UserError };
