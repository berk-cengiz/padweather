// WeatherAPI.com — free API key (https://www.weatherapi.com/signup.aspx), worldwide, includes alerts.
'use strict';
const { valid, KeyError } = require('./util');

// WeatherAPI condition code → WMO code (https://www.weatherapi.com/docs/weather_conditions.json)
const MAP = {
  1000: 0, 1003: 2, 1006: 3, 1009: 3, 1030: 45, 1063: 80, 1066: 85, 1069: 66, 1072: 56, 1087: 95, 1114: 75, 1117: 75,
  1135: 45, 1147: 48, 1150: 51, 1153: 51, 1168: 56, 1171: 57, 1180: 61, 1183: 61, 1186: 63, 1189: 63, 1192: 65, 1195: 65,
  1198: 66, 1201: 67, 1204: 66, 1207: 67, 1210: 71, 1213: 71, 1216: 73, 1219: 73, 1222: 75, 1225: 75, 1237: 77,
  1240: 80, 1243: 81, 1246: 82, 1249: 66, 1252: 67, 1255: 85, 1258: 86, 1261: 77, 1264: 77, 1273: 95, 1276: 95, 1279: 95, 1282: 99,
};
function wmo(c) {
  if (!c) return 3;
  if (MAP[c.code] != null) return MAP[c.code];
  const t = String(c.text || '').toLowerCase(); // newer codes (dust, smoke, haze…)
  return /thunder/.test(t) ? 95 : /snow/.test(t) ? 73 : /rain|shower|drizzle/.test(t) ? 63 : /fog|mist|haze|smoke|dust|sand/.test(t) ? 45 : /overcast|cloud/.test(t) ? 3 : 0;
}
// "07:12 AM" on a given local date → ms (approximate; only used for sunrise/sunset text)
const clock = s => { const m = /(\d+):(\d+)\s*(AM|PM)/i.exec(s || ''); if (!m) return null; let h = +m[1] % 12; if (/PM/i.test(m[3])) h += 12; return h * 60 + +m[2]; };

async function fetchRaw(fetchT, { lat, lon, key }) {
  if (!key) throw KeyError('keyMissing', { name: 'WeatherAPI.com' });
  const p = new URLSearchParams({ key, q: `${lat},${lon}`, days: '7', alerts: 'yes', aqi: 'no' });
  try { return await (await fetchT('https://api.weatherapi.com/v1/forecast.json?' + p)).json(); }
  catch (e) { if (/HTTP (401|403)/.test(e.message)) throw KeyError('keyRejected', { name: 'WeatherAPI.com' }); throw e; }
}

function toModel(j) {
  const c = j.current || {};
  const days = (j.forecast && j.forecast.forecastday) || [];
  const hourly = [].concat(...days.map(d => d.hour || [])).map(h => ({
    at: h.time_epoch * 1000, temp: h.temp_c, code: wmo(h.condition), isDay: h.is_day != null ? !!h.is_day : undefined,
    pop: Math.max(h.chance_of_rain || 0, h.chance_of_snow || 0),
  })).filter(h => valid(h.temp));
  const daily = days.map(d => ({
    date: d.date, max: d.day.maxtemp_c, min: d.day.mintemp_c, code: wmo(d.day.condition),
    pop: Math.max(d.day.daily_chance_of_rain || 0, d.day.daily_chance_of_snow || 0),
    riseMin: clock(d.astro && d.astro.sunrise), setMin: clock(d.astro && d.astro.sunset),
  }));
  const alerts = ((j.alerts && j.alerts.alert) || []).map(a => ({
    id: a.headline + '|' + a.effective, source: 'WeatherAPI.com', event: a.event || a.headline, headline: a.headline,
    severity: a.severity, start: Date.parse(a.effective) || null, end: Date.parse(a.expires) || null, area: a.areas, description: a.desc,
  }));
  return {
    provider: 'weatherapi', name: 'WeatherAPI.com',
    current: { temp: c.temp_c, feels: c.feelslike_c, humidity: c.humidity, wind: c.wind_kph, windDir: c.wind_degree, code: wmo(c.condition), isDay: c.is_day != null ? !!c.is_day : undefined, observed: false },
    hourly, daily, alerts,
  };
}

module.exports = {
  id: 'weatherapi', name: 'WeatherAPI.com', needsKey: true, region: 'world', site: 'https://www.weatherapi.com', keyUrl: 'https://www.weatherapi.com/signup.aspx',
  async fetch(fetchT, ctx) { return toModel(await fetchRaw(fetchT, ctx), ctx); },
  toModel, wmo,
};
