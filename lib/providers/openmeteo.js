// Open-Meteo — free, no key, worldwide. https://open-meteo.com
'use strict';
const { valid, ymd } = require('./util');

async function fetchRaw(fetchT, { lat, lon, tz }) {
  const p = new URLSearchParams({
    latitude: lat, longitude: lon, timezone: tz || 'auto', timeformat: 'unixtime',
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m,is_day',
    hourly: 'temperature_2m,weather_code,precipitation_probability,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset',
    forecast_days: '7', wind_speed_unit: 'kmh',
  });
  return (await fetchT('https://api.open-meteo.com/v1/forecast?' + p)).json();
}

// `w` is an Open-Meteo response. With timeformat=unixtime all times are unix seconds and daily
// entries start at local midnight. Local ISO strings (used by the offline mock) are also accepted.
function toModel(w, { tz = 'UTC' } = {}) {
  const off = (w.utc_offset_seconds || 0) * 1000;
  const T = v => (typeof v === 'number' ? v * 1000 : Date.parse(String(v) + 'Z') - off);
  const day = v => (typeof v === 'number' ? ymd(v * 1000 + 3 * 3600e3, tz) : String(v).slice(0, 10));
  const c = w.current || {}, H = w.hourly || { time: [] }, D = w.daily || { time: [] };
  const pick = (a, i) => (a ? a[i] : null);
  return {
    provider: 'openmeteo', name: 'Open-Meteo',
    current: {
      temp: c.temperature_2m, feels: c.apparent_temperature, humidity: c.relative_humidity_2m, wind: c.wind_speed_10m, windDir: c.wind_direction_10m,
      code: c.weather_code, isDay: c.is_day != null ? !!c.is_day : undefined, observed: false,
    },
    hourly: H.time.map((t, i) => ({ at: T(t), temp: H.temperature_2m[i], code: H.weather_code[i], isDay: H.is_day ? !!H.is_day[i] : undefined, pop: pick(H.precipitation_probability, i) }))
      .filter(h => valid(h.temp)),
    daily: D.time.map((t, i) => ({
      date: day(t), max: D.temperature_2m_max[i], min: D.temperature_2m_min[i], code: D.weather_code[i], pop: pick(D.precipitation_probability_max, i),
      rise: D.sunrise && D.sunrise[i] != null ? T(D.sunrise[i]) : null, set: D.sunset && D.sunset[i] != null ? T(D.sunset[i]) : null,
    })),
  };
}

module.exports = {
  id: 'openmeteo', name: 'Open-Meteo', needsKey: false, region: 'world', site: 'https://open-meteo.com',
  async fetch(fetchT, ctx) { return toModel(await fetchRaw(fetchT, ctx), ctx); },
  toModel,
};
