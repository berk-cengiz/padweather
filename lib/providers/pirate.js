// Pirate Weather — free API key (https://pirate-weather.apiable.io), worldwide, Dark Sky–compatible.
'use strict';
const { valid, KeyError } = require('./util');

function wmo(icon, s) {
  const i = String(icon || '');
  const t = String(s || '').toLowerCase();
  if (/thunder/.test(i) || /thunder/.test(t)) return 95;
  if (i === 'hail') return 96;
  if (i === 'sleet' || /sleet|freezing/.test(t)) return 66;
  if (/snow|flurr/.test(i)) return /heavy/.test(i + t) ? 75 : /light|flurr/.test(i + t) ? 71 : 73;
  if (/rain|drizzle/.test(i)) return /drizzle/.test(i) ? 51 : /heavy/.test(i + t) ? 65 : /light/.test(i + t) ? 61 : 63;
  if (/fog|haze|smoke|mist/.test(i)) return 45;
  if (i === 'cloudy') return 3;
  if (/mostly-cloudy/.test(i)) return 3;
  if (/partly-cloudy/.test(i)) return 2;
  if (/mostly-clear/.test(i)) return 1;
  if (i === 'wind') return 2;
  return 0;
}
const dayOf = icon => (/-night$/.test(icon || '') ? false : /-day$/.test(icon || '') ? true : undefined);

async function fetchRaw(fetchT, { lat, lon, key }) {
  if (!key) throw KeyError('keyMissing', { name: 'Pirate Weather' });
  try { return await (await fetchT(`https://api.pirateweather.net/forecast/${encodeURIComponent(key)}/${lat},${lon}?units=si&exclude=minutely`, 20000)).json(); }
  catch (e) { if (/HTTP (401|403)/.test(e.message)) throw KeyError('keyRejected', { name: 'Pirate Weather' }); throw e; }
}

function toModel(j, { tz = 'UTC' } = {}) {
  const c = j.currently || {};
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: j.timezone || tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  const ms = s => (s ? s * 1000 : null);
  const hourly = ((j.hourly && j.hourly.data) || []).map(h => ({ at: h.time * 1000, temp: h.temperature, code: wmo(h.icon, h.summary), isDay: dayOf(h.icon), pop: h.precipProbability != null ? Math.round(h.precipProbability * 100) : null }))
    .filter(h => valid(h.temp));
  const daily = ((j.daily && j.daily.data) || []).map(d => ({
    date: ymd.format(new Date(d.time * 1000 + 3 * 3600e3)),
    max: d.temperatureMax != null ? d.temperatureMax : d.temperatureHigh, min: d.temperatureMin != null ? d.temperatureMin : d.temperatureLow,
    code: wmo(d.icon, d.summary), pop: d.precipProbability != null ? Math.round(d.precipProbability * 100) : null, rise: ms(d.sunriseTime), set: ms(d.sunsetTime),
  }));
  const alerts = (j.alerts || []).map(a => ({
    id: (a.uri || a.title) + '|' + a.time, source: 'Pirate Weather', event: a.title, headline: a.title,
    severity: a.severity, start: ms(a.time), end: ms(a.expires), area: (a.regions || []).join(', '), description: a.description,
  }));
  return {
    provider: 'pirate', name: 'Pirate Weather',
    current: {
      temp: c.temperature, feels: c.apparentTemperature, humidity: c.humidity != null ? Math.round(c.humidity * 100) : null,
      wind: valid(c.windSpeed) ? c.windSpeed * 3.6 : null, windDir: c.windBearing, code: wmo(c.icon, c.summary), isDay: dayOf(c.icon), observed: false,
    },
    hourly, daily, alerts,
  };
}

module.exports = {
  id: 'pirate', name: 'Pirate Weather', needsKey: true, region: 'world', site: 'https://pirateweather.net', keyUrl: 'https://pirate-weather.apiable.io',
  async fetch(fetchT, ctx) { return toModel(await fetchRaw(fetchT, ctx), ctx); },
  toModel, wmo,
};
