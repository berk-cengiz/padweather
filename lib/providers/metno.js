// MET Norway (yr.no) Locationforecast 2.0 — free, no key, worldwide.
// Terms: identify yourself with a User-Agent that includes contact info, and cache responses.
// https://api.met.no/weatherapi/locationforecast/2.0/documentation
'use strict';
const { valid, dailyFromHourly } = require('./util');

// symbol_code (without _day/_night/_polartwilight) → WMO code
function wmo(sym) {
  const s = String(sym || '').replace(/_(day|night|polartwilight)$/, '');
  const light = s.startsWith('light'), heavy = s.startsWith('heavy'), showers = s.includes('showers');
  if (s.includes('thunder')) return 95;
  if (s.includes('sleet')) return heavy ? 67 : 66;
  if (s.includes('snow')) return showers ? (heavy ? 86 : 85) : light ? 71 : heavy ? 75 : 73;
  if (s.includes('rain')) return showers ? (light ? 80 : heavy ? 82 : 81) : light ? 61 : heavy ? 65 : 63;
  if (s === 'fog') return 45;
  if (s === 'cloudy') return 3;
  if (s === 'partlycloudy') return 2;
  if (s === 'fair') return 1;
  return 0;
}
const isDay = sym => (/_night$/.test(sym || '') ? false : /_day$/.test(sym || '') ? true : undefined);

async function fetchRaw(fetchT, { lat, lon, elev }) {
  const p = new URLSearchParams({ lat: (+lat).toFixed(4), lon: (+lon).toFixed(4) });
  if (elev != null) p.set('altitude', Math.round(elev));
  return (await fetchT('https://api.met.no/weatherapi/locationforecast/2.0/compact?' + p)).json();
}

function toModel(j, { tz = 'UTC' } = {}) {
  const ts = (j.properties && j.properties.timeseries) || [];
  const hourly = ts.map(e => {
    const d = e.data || {}, inst = (d.instant && d.instant.details) || {};
    const next = d.next_1_hours || d.next_6_hours || d.next_12_hours || {};
    const sym = next.summary && next.summary.symbol_code;
    const n6 = d.next_6_hours && d.next_6_hours.details;
    return {
      at: Date.parse(e.time), temp: inst.air_temperature, code: wmo(sym), isDay: isDay(sym),
      pop: next.details && next.details.probability_of_precipitation != null ? next.details.probability_of_precipitation : null,
      tmax: n6 && valid(n6.air_temperature_max) ? n6.air_temperature_max : undefined,
      tmin: n6 && valid(n6.air_temperature_min) ? n6.air_temperature_min : undefined,
      humidity: inst.relative_humidity, wind: valid(inst.wind_speed) ? inst.wind_speed * 3.6 : null, windDir: inst.wind_from_direction,
    };
  }).filter(h => valid(h.temp));
  const now = Date.now();
  const cur = hourly.slice().sort((a, b) => Math.abs(a.at - now) - Math.abs(b.at - now))[0] || {};
  return {
    provider: 'metno', name: 'MET Norway',
    current: { temp: cur.temp, feels: null, humidity: cur.humidity, wind: cur.wind, windDir: cur.windDir, code: cur.code, isDay: cur.isDay, observed: false },
    hourly: hourly.map(({ humidity, wind, windDir, ...h }) => h),
    daily: dailyFromHourly(hourly, tz),
  };
}

module.exports = {
  id: 'metno', name: 'MET Norway', needsKey: false, region: 'world', site: 'https://api.met.no',
  async fetch(fetchT, ctx) { return toModel(await fetchRaw(fetchT, ctx), ctx); },
  toModel, wmo,
};
