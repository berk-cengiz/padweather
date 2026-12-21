// US National Weather Service (api.weather.gov) — free, no key, United States only.
// Needs a descriptive User-Agent. Also provides official alerts (see lib/alerts.js).
'use strict';
const { valid, compassDeg, ymd } = require('./util');

const H = { Accept: 'application/geo+json' };
// Icon URL like https://api.weather.gov/icons/land/day/tsra_sct,40/rain,60?size=medium → "tsra_sct"
function wmo(icon, text) {
  const m = /\/icons\/land\/(day|night)\/([a-z_]+)/.exec(icon || '');
  const k = m ? m[2] : '';
  const map = {
    skc: 0, few: 1, sct: 2, bkn: 3, ovc: 3, wind_skc: 0, wind_few: 1, wind_sct: 2, wind_bkn: 3, wind_ovc: 3,
    snow: 73, rain_snow: 66, rain_sleet: 66, snow_sleet: 66, fzra: 67, rain_fzra: 67, snow_fzra: 67, sleet: 66,
    rain: 63, rain_showers: 81, rain_showers_hi: 80, tsra: 95, tsra_sct: 95, tsra_hi: 95, tornado: 99, hurricane: 99, tropical_storm: 95,
    dust: 45, smoke: 45, haze: 45, fog: 45, hot: 0, cold: 0, blizzard: 75,
  };
  if (map[k] != null) return map[k];
  const t = String(text || '').toLowerCase();
  return /thunder/.test(t) ? 95 : /snow/.test(t) ? 73 : /rain|shower/.test(t) ? 63 : /fog|haze/.test(t) ? 45 : /cloudy/.test(t) ? 3 : 0;
}
const dayFlag = icon => (/\/night\//.test(icon || '') ? false : /\/day\//.test(icon || '') ? true : undefined);
const kmh = s => { const m = /(\d+)(?:\s*to\s*(\d+))?\s*(km\/h|mph)/i.exec(s || ''); if (!m) return null; const v = +(m[2] || m[1]); return /mph/i.test(m[3]) ? v * 1.609 : v; };

const pointCache = new Map();
async function point(fetchT, lat, lon) {
  const k = (+lat).toFixed(4) + ',' + (+lon).toFixed(4);
  const c = pointCache.get(k);
  if (c && Date.now() - c.at < 24 * 3600e3) return c.p;
  let j;
  try { j = await (await fetchT(`https://api.weather.gov/points/${k}`, 15000, { headers: H })).json(); }
  catch (e) { if (/HTTP 404/.test(e.message)) throw new Error('NWS only covers the United States'); throw e; }
  const p = j.properties;
  pointCache.set(k, { at: Date.now(), p });
  return p;
}

async function fetchRaw(fetchT, { lat, lon }) {
  const p = await point(fetchT, lat, lon);
  const [daily, hourly, stations] = await Promise.all([
    fetchT(p.forecast + '?units=si', 20000, { headers: H }).then(r => r.json()),
    fetchT(p.forecastHourly + '?units=si', 20000, { headers: H }).then(r => r.json()),
    fetchT(p.observationStations, 15000, { headers: H }).then(r => r.json()).catch(() => null),
  ]);
  let obs = null;
  const st = stations && stations.features && stations.features[0];
  if (st) { try { obs = (await (await fetchT(st.id + '/observations/latest', 15000, { headers: H })).json()).properties; obs.stationName = st.properties && st.properties.name; } catch (_) {} }
  return { daily, hourly, obs };
}

function toModel(raw, { tz = 'America/New_York' } = {}) {
  const hp = (raw.hourly.properties && raw.hourly.properties.periods) || [];
  const hourly = hp.map(x => ({
    at: Date.parse(x.startTime), temp: x.temperatureUnit === 'F' ? (x.temperature - 32) * 5 / 9 : x.temperature,
    code: wmo(x.icon, x.shortForecast), isDay: x.isDaytime, pop: x.probabilityOfPrecipitation && x.probabilityOfPrecipitation.value,
    humidity: x.relativeHumidity && x.relativeHumidity.value, wind: kmh(x.windSpeed), windDir: compassDeg(x.windDirection),
  }));
  // daily: 12-hour periods; a day period gives max + condition, the following night gives min
  const dp = (raw.daily.properties && raw.daily.properties.periods) || [];
  const C = x => (x.temperatureUnit === 'F' ? (x.temperature - 32) * 5 / 9 : x.temperature);
  const days = new Map();
  for (const x of dp) {
    const date = String(x.startTime).slice(0, 10); // NWS times carry the local offset, so the prefix is the local date
    if (!days.has(date)) days.set(date, { date, max: null, min: null, code: null, pop: null });
    const d = days.get(date);
    if (x.isDaytime) { d.max = C(x); d.code = wmo(x.icon, x.shortForecast); }
    else { d.min = C(x); if (d.code == null) d.code = wmo(x.icon, x.shortForecast); }
    const pop = x.probabilityOfPrecipitation && x.probabilityOfPrecipitation.value;
    if (pop != null) d.pop = Math.max(d.pop || 0, pop);
  }
  const daily = [...days.values()];
  // a night's low belongs to the evening it starts; fill gaps from hourly temperatures
  daily.forEach(d => {
    const hs = hourly.filter(h => ymd(h.at, tz) === d.date).map(h => h.temp);
    if (d.max == null && hs.length) d.max = Math.max(...hs);
    if (d.min == null && hs.length) d.min = Math.min(...hs);
  });
  const o = raw.obs, h0 = hourly[0] || {};
  const ov = k => (o && o[k] && valid(o[k].value) ? o[k].value : null);
  const temp = ov('temperature');
  return {
    provider: 'nws', name: 'NWS',
    current: {
      temp: temp != null ? temp : h0.temp, feels: ov('heatIndex') != null ? ov('heatIndex') : ov('windChill'),
      humidity: ov('relativeHumidity') != null ? ov('relativeHumidity') : h0.humidity,
      wind: ov('windSpeed') != null ? ov('windSpeed') : h0.wind, windDir: ov('windDirection') != null ? ov('windDirection') : h0.windDir,
      code: o && o.icon ? wmo(o.icon, o.textDescription) : h0.code, isDay: o && o.icon ? dayFlag(o.icon) : h0.isDay,
      observed: temp != null, obsTime: o ? o.timestamp : null,
    },
    hourly: hourly.map(({ humidity, wind, windDir, ...h }) => h).filter(h => valid(h.temp)),
    daily: daily.filter(d => d.max != null && d.min != null),
    extra: o && o.stationName ? { station: { name: o.stationName } } : {},
  };
}

module.exports = {
  id: 'nws', name: 'NWS', needsKey: false, region: 'US', site: 'https://www.weather.gov',
  async fetch(fetchT, ctx) { return toModel(await fetchRaw(fetchT, ctx), ctx); },
  toModel, point,
};
