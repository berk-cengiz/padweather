// OpenWeatherMap — free API key (https://home.openweathermap.org/api_keys), worldwide.
// Uses the free "Current weather" and "5 day / 3 hour forecast" endpoints.
'use strict';
const { valid, dailyFromHourly, KeyError } = require('./util');

// OWM condition id → WMO code (https://openweathermap.org/weather-conditions)
function wmo(id) {
  if (id >= 200 && id < 300) return id === 202 || id === 212 || id === 221 || id === 232 ? 99 : 95;
  if (id >= 300 && id < 400) return id === 300 || id === 310 ? 51 : id >= 312 ? 55 : 53;
  if (id === 500) return 61; if (id === 501) return 63; if (id >= 502 && id <= 504) return 65; if (id === 511) return 66;
  if (id === 520) return 80; if (id === 521) return 81; if (id === 522 || id === 531) return 82;
  if (id === 600) return 71; if (id === 601) return 73; if (id === 602) return 75; if (id >= 611 && id <= 616) return 66;
  if (id === 620) return 85; if (id === 621 || id === 622) return 86;
  if (id >= 700 && id < 800) return id === 771 || id === 781 ? 95 : 45;
  return { 800: 0, 801: 1, 802: 2, 803: 3, 804: 3 }[id] != null ? { 800: 0, 801: 1, 802: 2, 803: 3, 804: 3 }[id] : 3;
}

async function fetchRaw(fetchT, { lat, lon, key }) {
  if (!key) throw new KeyError('OpenWeatherMap API key is missing');
  const q = `lat=${lat}&lon=${lon}&units=metric&appid=${encodeURIComponent(key)}`;
  try {
    const [cur, fc] = await Promise.all([
      fetchT('https://api.openweathermap.org/data/2.5/weather?' + q).then(r => r.json()),
      fetchT('https://api.openweathermap.org/data/2.5/forecast?' + q).then(r => r.json()),
    ]);
    return { cur, fc };
  } catch (e) { if (/HTTP 401/.test(e.message)) throw new KeyError('OpenWeatherMap rejected the API key (new keys can take up to 2 hours to activate)'); throw e; }
}

function toModel({ cur, fc }, { tz = 'UTC' } = {}) {
  const w0 = (cur.weather && cur.weather[0]) || {};
  const hourly = (fc.list || []).map(x => ({
    at: x.dt * 1000, temp: x.main.temp, tmax: x.main.temp_max, tmin: x.main.temp_min,
    code: wmo(x.weather && x.weather[0] && x.weather[0].id), isDay: x.sys ? x.sys.pod === 'd' : undefined,
    pop: x.pop != null ? Math.round(x.pop * 100) : null,
  })).filter(h => valid(h.temp));
  const daily = dailyFromHourly(hourly, tz);
  // today's range also includes the current reading
  if (daily[0] && valid(cur.main && cur.main.temp)) { daily[0].max = Math.max(daily[0].max, cur.main.temp); daily[0].min = Math.min(daily[0].min, cur.main.temp); }
  const sys = cur.sys || {};
  return {
    provider: 'owm', name: 'OpenWeatherMap',
    current: {
      temp: cur.main && cur.main.temp, feels: cur.main && cur.main.feels_like, humidity: cur.main && cur.main.humidity,
      wind: cur.wind && valid(cur.wind.speed) ? cur.wind.speed * 3.6 : null, windDir: cur.wind && cur.wind.deg,
      code: wmo(w0.id), isDay: typeof w0.icon === 'string' ? w0.icon.endsWith('d') : undefined, observed: false,
    },
    hourly: hourly.map(({ tmax, tmin, ...h }) => h), daily,
    sun: sys.sunrise ? { rise: sys.sunrise * 1000, set: sys.sunset * 1000 } : null,
  };
}

module.exports = {
  id: 'owm', name: 'OpenWeatherMap', needsKey: true, region: 'world', site: 'https://openweathermap.org', keyUrl: 'https://home.openweathermap.org/api_keys',
  async fetch(fetchT, ctx) { return toModel(await fetchRaw(fetchT, ctx), ctx); },
  toModel, wmo,
};
