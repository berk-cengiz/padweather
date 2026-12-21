// MGM — Turkish State Meteorological Service (Meteoroloji Genel Müdürlüğü). Free, Türkiye only.
// Live station observations + district forecasts. Optionally blends the two stations just below and
// just above your elevation, which is much more accurate in hilly cities (e.g. Ankara, İstanbul).
'use strict';
const { valid, km } = require('./util');

const BASE = 'https://servis.mgm.gov.tr/web/';
const HEADERS = { Origin: 'https://www.mgm.gov.tr', Referer: 'https://www.mgm.gov.tr/' };
// MGM condition code → WMO code (for icons); the text comes from i18n "mgm.<code>"
const HADISE = {
  A: 0, AB: 1, PB: 2, CB: 3, HY: 61, Y: 63, KY: 65, HHY: 61, KKY: 66, HKY: 71, K: 73, YKY: 75,
  HSY: 80, SY: 81, KSY: 82, MSY: 80, DY: 96, GSY: 95, KGY: 99, SIS: 45, PUS: 45, DMN: 45, KF: 45,
  R: 2, GKR: 2, KKR: 2, SCK: 0, SGK: 0,
};
const cond = k => (k && HADISE[k] != null ? { code: HADISE[k], labelKey: 'mgm.' + k } : null);

const get = async (fetchT, p) => (await fetchT(BASE + p, 15000, { headers: HEADERS })).json();

const centerCache = new Map();
async function center(fetchT, lat, lon) {
  const key = lat.toFixed(4) + ',' + lon.toFixed(4);
  if (centerCache.has(key)) return centerCache.get(key);
  const m = await get(fetchT, `merkezler/lokasyon?enlem=${lat}&boylam=${lon}`);
  if (!m || !m.merkezId) throw new Error('MGM has no forecast point for this location (Türkiye only)');
  centerCache.set(key, m);
  return m;
}
const stationCache = new Map();
async function stations(fetchT, il) {
  const c = stationCache.get(il);
  if (c && Date.now() - c.at < 24 * 3600e3) return c.list;
  const list = await get(fetchT, 'istasyonlar/ilAdDetay?il=' + encodeURIComponent(il));
  stationCache.set(il, { at: Date.now(), list });
  return list;
}
const shortName = n => String(n || '').split('/').pop().trim();
const fresh = (x, maxMin = 60) => x && valid(x.sicaklik) && x.veriZamani && (Date.now() - Date.parse(x.veriZamani)) < maxMin * 60e3;

// The nearest stations within 12 km just below and just above the location's elevation
function blendPair(list, lat, lon, elev) {
  const near = list.filter(s => s.yukseklik != null && s.enlem && s.boylam)
    .map(s => ({ no: s.istNo, name: s.istAd, elev: s.yukseklik, km: km(lat, lon, s.enlem, s.boylam) }))
    .filter(s => s.km <= 12).sort((a, b) => a.km - b.km);
  const lower = near.find(s => s.elev <= elev);
  const upper = near.find(s => s.elev >= elev && (!lower || s.no !== lower.no));
  return lower && upper && upper.elev > lower.elev ? { lower, upper } : null;
}

async function fetchRaw(fetchT, { lat, lon, elev, mgm = {} }) {
  const blend = mgm.blend !== false && !mgm.stationNo;
  const m = await center(fetchT, lat, lon);
  const [sa, gu, list] = await Promise.all([
    get(fetchT, 'tahminler/saatlik?istno=' + m.saatlikTahminIstNo),
    get(fetchT, 'tahminler/gunluk?istno=' + m.gunlukTahminIstNo),
    stations(fetchT, m.il).catch(() => []),
  ]);
  if (!gu || !gu[0]) throw new Error('MGM returned an empty daily forecast');
  const latest = async no => { try { const r = await get(fetchT, 'sondurumlar?istno=' + no); return (r && r[0]) || null; } catch (_) { return null; } };

  let istNo = mgm.stationNo || m.sondurumIstNo, blendInfo = null, son;
  const pair = blend && elev != null ? blendPair(list, lat, lon, elev) : null;
  if (pair) {
    const [sl, su] = await Promise.all([latest(pair.lower.no), latest(pair.upper.no)]);
    if (fresh(sl) && fresh(su)) {
      // linear interpolation by elevation: w = (h − h_low) / (h_high − h_low);  T = T_low + w·(T_high − T_low)
      const w = (elev - pair.lower.elev) / (pair.upper.elev - pair.lower.elev);
      const temp = sl.sicaklik + w * (su.sicaklik - sl.sicaklik);
      const main = valid(sl.nem) ? { s: sl, st: pair.lower } : { s: su, st: pair.upper }; // humidity/wind from a station that has them
      son = main.s; istNo = main.st.no;
      const side = (p, s) => ({ no: p.no, name: p.name, short: shortName(p.name), elev: p.elev, km: +p.km.toFixed(1), temp: s.sicaklik });
      blendInfo = { elev, w: +w.toFixed(3), temp: +temp.toFixed(2), mainTemp: main.s.sicaklik, lower: side(pair.lower, sl), upper: side(pair.upper, su) };
    } else {
      blendInfo = { failed: 'stale', station: shortName(pair.lower.name) };
      son = sl; istNo = pair.lower.no;
    }
  } else if (blend) blendInfo = { failed: elev == null ? 'noElevation' : 'noPair' };
  if (son === undefined) son = await latest(istNo);
  const st = list.find(s => s.istNo === istNo);
  return {
    type: 'mgm',
    merkez: { il: m.il, ilce: m.ilce, merkezId: m.merkezId },
    station: st ? { no: istNo, name: st.istAd, km: +km(lat, lon, st.enlem, st.boylam).toFixed(1), elev: st.yukseklik } : { no: istNo, name: String(istNo) },
    blend: blendInfo, son: son || null,
    saatlik: (sa && sa[0] && sa[0].tahmin) || [],
    gunluk: gu[0],
  };
}

function toModel(raw, { tz = 'Europe/Istanbul' } = {}) {
  const son = raw.son || {};
  const slots = raw.saatlik.map(t => ({ at: Date.parse(t.tarih), t })).filter(s => Number.isFinite(s.at));
  const now = Date.now();
  const near = slots.slice().sort((a, b) => Math.abs(a.at - now) - Math.abs(b.at - now))[0];
  const fs = near ? near.t : {};
  const c0 = cond(son.hadiseKodu) || cond(fs.hadise) || { code: 2 };
  const current = {
    temp: valid(son.sicaklik) ? son.sicaklik : fs.sicaklik,
    feels: valid(son.hissedilenSicaklik) ? son.hissedilenSicaklik : fs.hissedilenSicaklik,
    humidity: valid(son.nem) ? son.nem : fs.nem,
    wind: valid(son.ruzgarHiz) ? son.ruzgarHiz : fs.ruzgarHizi,
    windDir: valid(son.ruzgarYon) ? son.ruzgarYon : fs.ruzgarYonu,
    ...c0, observed: valid(son.sicaklik), obsTime: son.veriZamani || null,
  };
  const b = raw.blend;
  if (b && b.temp != null) {
    const delta = b.temp - (valid(son.sicaklik) ? son.sicaklik : b.mainTemp);
    current.temp = b.temp;
    if (current.feels != null) current.feels += delta;
    current.blended = { label: `${b.lower.short} + ${b.upper.short}`, w: b.w, elev: b.elev };
  }
  // hourly: "tarih" is the end of a 3-hour period (UTC)
  const hourly = slots.map(s => ({ at: s.at, temp: s.t.sicaklik, ...(cond(s.t.hadise) || { code: 3 }), pop: null }));
  const g = raw.gunluk, daily = [];
  const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
  for (let i = 0; i <= 5; i++) {
    if (!g['tarihGun' + i]) continue;
    // MGM dates are UTC timestamps of local midnight (e.g. 21:00Z the day before) → local date
    const r = String(g['tarihGun' + i]);
    const date = /T/.test(r) ? ymd.format(new Date(r)) : r.slice(0, 10);
    if (daily.some(d => d.date === date)) continue;
    daily.push({ date, max: g['enYuksekGun' + i], min: g['enDusukGun' + i], ...(cond(g['hadiseGun' + i]) || { code: 3 }), pop: null });
  }
  return {
    provider: 'mgm', name: 'MGM', current, hourly, daily,
    extra: { station: raw.station, merkez: raw.merkez, blend: raw.blend || null },
  };
}

async function listStations(fetchT, { lat, lon }) {
  const m = await center(fetchT, lat, lon);
  const list = (await stations(fetchT, m.il))
    .map(s => ({ no: s.istNo, name: s.istAd, ilce: s.ilce, km: +km(lat, lon, s.enlem, s.boylam).toFixed(1), elev: s.yukseklik }))
    .sort((a, b) => a.km - b.km).slice(0, 10);
  await Promise.all(list.map(async s => {
    try { const r = await get(fetchT, 'sondurumlar?istno=' + s.no); const x = r && r[0]; s.temp = x && valid(x.sicaklik) ? x.sicaklik : null; s.hasHumidity = !!(x && valid(x.nem)); }
    catch (_) { s.temp = null; }
  }));
  return { merkez: { il: m.il, ilce: m.ilce, defaultStation: m.sondurumIstNo }, stations: list };
}
async function blendPreview(fetchT, { lat, lon, elev }) {
  const m = await center(fetchT, lat, lon);
  const pair = elev != null ? blendPair(await stations(fetchT, m.il), lat, lon, elev) : null;
  return pair ? { lower: { name: pair.lower.name, short: shortName(pair.lower.name), elev: pair.lower.elev }, upper: { name: pair.upper.name, short: shortName(pair.upper.name), elev: pair.upper.elev } } : null;
}

module.exports = {
  id: 'mgm', name: 'MGM', needsKey: false, region: 'TR', site: 'https://www.mgm.gov.tr',
  async fetch(fetchT, ctx) { return toModel(await fetchRaw(fetchT, ctx), ctx); },
  toModel, listStations, blendPreview, center,
};
