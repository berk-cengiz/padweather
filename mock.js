// Offline test data (MOCK=1): Open-Meteo and MGM shaped responses, run through the real provider code.
'use strict';
exports.weather = function () {
  const pad = n => String(n).padStart(2, '0');
  const now = new Date();
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:00`;
  const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const hourly = { time: [], temperature_2m: [], weather_code: [], precipitation_probability: [], is_day: [] };
  const codes = [0, 1, 2, 3, 61, 63, 71, 3, 2, 45, 80, 95];
  for (let i = 0; i < 24 * 7; i++) {
    const d = new Date(start.getTime() + i * 3600e3);
    const h = d.getHours();
    hourly.time.push(iso(d));
    hourly.temperature_2m.push(Math.round((2 + 6 * Math.sin((h - 9) / 24 * 2 * Math.PI)) * 10) / 10);
    hourly.weather_code.push(codes[Math.floor(i / 5) % codes.length]);
    hourly.precipitation_probability.push((i * 17) % 90);
    hourly.is_day.push(h >= 8 && h < 17 ? 1 : 0);
  }
  const daily = { time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [], precipitation_probability_max: [], sunrise: [], sunset: [] };
  const dcodes = [2, 61, 71, 0, 3, 95, 1];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start.getTime() + i * 86400e3);
    daily.time.push(day(d));
    daily.weather_code.push(dcodes[i]);
    daily.temperature_2m_max.push(7 - i % 3);
    daily.temperature_2m_min.push(-3 + i % 4);
    daily.precipitation_probability_max.push([10, 70, 85, 0, 20, 60, 5][i]);
    daily.sunrise.push(day(d) + 'T07:58');
    daily.sunset.push(day(d) + 'T17:22');
  }
  return {
    current: { time: iso(now), temperature_2m: 4.3, apparent_temperature: 0.8, relative_humidity_2m: 71, weather_code: 2,
      wind_speed_10m: 13.4, wind_direction_10m: 310, is_day: now.getHours() >= 8 && now.getHours() < 17 ? 1 : 0, precipitation: 0 },
    hourly, daily,
  };
};

// MGM-shaped data (modelled on real responses)
exports.mgm = function () {
  const now = Date.now();
  const base = Math.ceil(now / (3 * 3600e3)) * 3 * 3600e3; // next 3-hour boundary (UTC)
  const temps = [2, 0, -1, -2, -3, 1, 4, 6, 5, 4, 3];
  const codes = ['KKY', 'CB', 'CB', 'PB', 'SIS', 'PUS', 'AB', 'A', 'PB', 'HKY', 'K'];
  const day = i => new Date(now + i * 86400e3).toISOString().slice(0, 10) + 'T00:00:00.000Z';
  const g = { istNo: 90614 };
  // MOCK_SEASON=summer: a summer example (all positive)
  const summer = process.env.MOCK_SEASON === 'summer';
  const mx = summer ? [31, 36, 29, 24, 40, 32] : [3, 5, 3, 1, 2, 1];
  const mn = summer ? [17, 21, 16, 13, 25, 18] : [-1, -2, 2, -5, -4, -4];
  const hd = summer ? ['A', 'A', 'GSY', 'PB', 'AB', 'A'] : ['YKY', 'KKY', 'KKY', 'PB', 'PB', 'CB'];
  for (let i = 0; i < 6; i++) Object.assign(g, { ['tarihGun' + i]: day(i), ['enYuksekGun' + i]: mx[i], ['enDusukGun' + i]: mn[i], ['hadiseGun' + i]: hd[i] });
  return {
    type: 'mgm',
    merkez: { il: 'Ankara', ilce: 'Çankaya', merkezId: 90614 },
    station: { no: 18046, name: 'ÇANKAYA/TBMM', km: 3.5, elev: 927 },
    blend: summer ? null : { elev: 1087, w: 0.435, temp: 2.5, mainTemp: 3.5,
      lower: { no: 18046, name: 'ÇANKAYA/TBMM', short: 'TBMM', elev: 927, km: 3.6, temp: 3.5 },
      upper: { no: 18256, name: 'ÇANKAYA/ÇALDAĞ', short: 'ÇALDAĞ', elev: 1295, km: 4.3, temp: 1.2 } },
    son: { sicaklik: summer ? 28 : 3.5, hissedilenSicaklik: summer ? 29 : 3.5, nem: 88, ruzgarHiz: 1.8, ruzgarYon: 293, hadiseKodu: 'A', veriZamani: new Date(now).toISOString() },
    saatlik: temps.map((t, i) => ({ tarih: new Date(base + i * 3 * 3600e3).toISOString(), sicaklik: t, hissedilenSicaklik: t, nem: 90, ruzgarHizi: 5, ruzgarYonu: 200, hadise: codes[i] })),
    gunluk: g,
  };
};
// model for any provider: MGM data for 'mgm', Open-Meteo data for everything else
exports.model = function (source, tz) {
  if (source === 'mgm') return require('./lib/providers/mgm').toModel(exports.mgm(), { tz });
  const m = require('./lib/providers/openmeteo').toModel(exports.weather(), { tz });
  return { ...m, provider: source, name: require('./lib/weather').PROVIDERS[source].name };
};
// MOCK_ALERT=orange shows a sample warning
exports.alerts = function () {
  const lvl = process.env.MOCK_ALERT;
  if (!lvl) return [];
  const now = Date.now();
  return [{ id: 'mock', source: 'MGM', level: lvl, type: 'snow', event: null, headline: null, description: '', area: 'Çankaya', start: now - 3600e3, end: now + 20 * 3600e3 }];
};
