// Shared translations for the screen (dashboard), the iPad viewer page and the server.
// Works both in the browser (window.I18N) and in Node (require('./public/i18n')).
// To add a language: copy the `en` block, translate the values and add the code to LANGS.
(function (root) {
  'use strict';
  var LANGS = { en: 'English', tr: 'Türkçe' };

  var S = {
    en: {
      locale: 'en-GB',
      now: 'Now',
      feels: 'Feels like', humidity: 'Humidity', wind: 'Wind',
      sun: 'Sunrise {rise} · Sunset {set}',
      source: 'Source: {name}',
      estimate: '{place} estimate ({label})',
      stale: 'Data from {time}', noWeather: 'Weather unavailable',
      loading: 'Loading…', unreachable: 'Can\u2019t reach the server, retrying…',
      photo: 'Photo: {name}',
      compass: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
      feel: ['Freezing', 'Cold', 'Cool', 'Mild', 'Warm', 'Hot'],
      hl: { storm: 'Storms expected on {day}', snow: 'Snow expected on {day}', hot: '{day} climbs to {t}°', cold: 'Frost on {day} night: {t}°', rain: 'Rain expected on {day}', calm: 'A calm few days ahead' },
      alert: { yellow: 'Yellow warning', orange: 'Orange warning', red: 'Red warning', until: 'until {time}', from: 'from {time}', more: '+{n} more' },
      hazard: { thunderstorm: 'Thunderstorms', rain: 'Heavy rain', snow: 'Snow and ice', wind: 'Strong wind', fog: 'Fog', cold: 'Cold', hot: 'Heat',
        agricultural: 'Frost', ice: 'Ice and frost', dust: 'Dust', snowmelt: 'Snowmelt', avalanche: 'Avalanche', flood: 'Flooding', fire: 'Fire danger', coastal: 'Coastal event', other: 'Weather warning' },
      msg: {
        http: '{host} answered with error {status}', timeout: '{host} did not answer in time', network: 'Could not reach {host}',
        bingHidden: 'All Bing photos are hidden', picsumNone: 'Picsum: no suitable photo found',
        photoKeyMissing: '{service} API key is missing (Backgrounds page)', photoKeyRejected: '{service} rejected the key (wrong key or hourly limit reached)',
        photoNone: '{service} found no photos for this weather', weatherPhotosHidden: 'All photos found for this weather are hidden',
        noLocalPhotos: 'No photos to show (none uploaded, or all hidden)', badCoords: 'Invalid coordinates', unknownSource: 'Unknown source',
        mgmListFailed: 'MGM station list unavailable: {e}', searchFailed: 'Location search failed: {e}', imageType: 'Only JPG, PNG or WEBP',
        passwordShort: 'The password must be at least 4 characters', mgmNoPoint: 'MGM has no forecast point for this location (Türkiye only)',
        mgmEmpty: 'MGM returned an empty forecast', nwsUSOnly: 'NWS only covers the United States', keyMissing: '{name} API key is missing',
        keyRejected: '{name} rejected the API key', owmKeyRejected: 'OpenWeatherMap rejected the API key (new keys can take up to 2 hours to activate)',
        blendStale: 'One of the blend stations has no recent reading; only {station} is used', blendNoPair: 'No suitable pair of stations near you', blendNoElev: 'Your elevation is unknown',
      },
      units: { kmh: 'km/h', mph: 'mph', ms: 'm/s', kn: 'kn' },
      wmo: {
        0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog',
        51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
        61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain',
        71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers', 81: 'Showers', 82: 'Violent showers',
        85: 'Light snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Severe thunderstorm with hail'
      },
      mgm: {
        A: 'Clear', AB: 'Mostly clear', PB: 'Partly cloudy', CB: 'Cloudy', HY: 'Light rain', Y: 'Rain', KY: 'Heavy rain', HHY: 'Light rain',
        KKY: 'Sleet', HKY: 'Light snow', K: 'Snow', YKY: 'Heavy snow', HSY: 'Light showers', SY: 'Showers', KSY: 'Heavy showers', MSY: 'Local showers',
        DY: 'Hail', GSY: 'Thunderstorm', KGY: 'Severe thunderstorm', SIS: 'Fog', PUS: 'Haze', DMN: 'Smoke', KF: 'Dust',
        R: 'Windy', GKR: 'Strong southerly wind', KKR: 'Strong northerly wind', SCK: 'Hot', SGK: 'Cold'
      }
    },
    tr: {
      locale: 'tr-TR',
      now: 'Şimdi',
      feels: 'Hissedilen', humidity: 'Nem', wind: 'Rüzgar',
      sun: 'Gün doğumu {rise} · Gün batımı {set}',
      source: 'Kaynak: {name}',
      estimate: '{place} tahmini ({label})',
      stale: 'Veri eski: {time}', noWeather: 'Hava durumu alınamadı',
      loading: 'Yükleniyor…', unreachable: 'Sunucuya ulaşılamıyor, tekrar deneniyor…',
      photo: 'Fotoğraf: {name}',
      compass: ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'],
      feel: ['Ayaz', 'Soğuk', 'Serin', 'Ilık', 'Sıcak', 'Kavurucu'],
      hl: { storm: '{day} fırtına bekleniyor', snow: '{day} kar bekleniyor', hot: '{day} {t}°\u2019ye çıkıyor', cold: '{day} gecesi {t}° ayaz', rain: '{day} yağmur bekleniyor', calm: 'Önümüzdeki günler sakin' },
      alert: { yellow: 'Sarı uyarı', orange: 'Turuncu uyarı', red: 'Kırmızı uyarı', until: '{time}\u2019e kadar', from: '{time}\u2019den itibaren', more: '+{n} uyarı daha' },
      hazard: { thunderstorm: 'Gök gürültülü sağanak', rain: 'Kuvvetli yağış', snow: 'Kar ve buzlanma', wind: 'Kuvvetli rüzgar', fog: 'Sis', cold: 'Soğuk', hot: 'Sıcak',
        agricultural: 'Zirai don', ice: 'Buzlanma ve don', dust: 'Toz taşınımı', snowmelt: 'Kar erimesi', avalanche: 'Çığ', flood: 'Sel', fire: 'Yangın riski', coastal: 'Kıyı olayı', other: 'Meteorolojik uyarı' },
      msg: {
        http: '{host} {status} hatası verdi', timeout: '{host} zamanında yanıt vermedi', network: '{host} adresine ulaşılamadı',
        bingHidden: 'Bing fotoğraflarının hepsi gizlenmiş', picsumNone: 'Picsum: uygun fotoğraf bulunamadı',
        photoKeyMissing: '{service} API anahtarı girilmemiş (Arka planlar sayfası)', photoKeyRejected: '{service} anahtarı kabul etmedi (yanlış anahtar ya da saatlik sınır doldu)',
        photoNone: '{service} bu hava için fotoğraf bulamadı', weatherPhotosHidden: 'Bu hava için bulunan fotoğrafların hepsi gizlenmiş',
        noLocalPhotos: 'Gösterilecek fotoğraf yok (hiç yüklenmemiş ya da hepsi gizli)', badCoords: 'Geçersiz koordinat', unknownSource: 'Bilinmeyen kaynak',
        mgmListFailed: 'MGM istasyon listesi alınamadı: {e}', searchFailed: 'Konum araması başarısız: {e}', imageType: 'Sadece JPG, PNG ya da WEBP',
        passwordShort: 'Şifre en az 4 karakter olmalı', mgmNoPoint: 'MGM bu konum için tahmin vermiyor (sadece Türkiye)',
        mgmEmpty: 'MGM boş tahmin döndürdü', nwsUSOnly: 'NWS sadece ABD’yi kapsıyor', keyMissing: '{name} API anahtarı girilmemiş',
        keyRejected: '{name} API anahtarını kabul etmedi', owmKeyRejected: 'OpenWeatherMap anahtarı kabul etmedi (yeni anahtarların açılması 2 saati bulabilir)',
        blendStale: 'Karışım istasyonlarından biri güncel veri vermiyor; sadece {station} kullanılıyor', blendNoPair: 'Yakınında uygun istasyon çifti yok', blendNoElev: 'Rakımın bilinmiyor',
      },
      units: { kmh: 'km/sa', mph: 'mil/sa', ms: 'm/s', kn: 'knot' },
      wmo: {
        0: 'Açık', 1: 'Çoğunlukla açık', 2: 'Parçalı bulutlu', 3: 'Kapalı', 45: 'Sisli', 48: 'Kırağılı sis',
        51: 'Hafif çisenti', 53: 'Çisenti', 55: 'Yoğun çisenti', 56: 'Dondurucu çisenti', 57: 'Dondurucu çisenti',
        61: 'Hafif yağmur', 63: 'Yağmurlu', 65: 'Kuvvetli yağmur', 66: 'Dondurucu yağmur', 67: 'Dondurucu yağmur',
        71: 'Hafif kar', 73: 'Karlı', 75: 'Yoğun kar', 77: 'Kar taneleri', 80: 'Hafif sağanak', 81: 'Sağanak', 82: 'Şiddetli sağanak',
        85: 'Hafif kar sağanağı', 86: 'Kar sağanağı', 95: 'Gök gürültülü fırtına', 96: 'Dolulu fırtına', 99: 'Şiddetli dolulu fırtına'
      },
      mgm: {
        A: 'Açık', AB: 'Az bulutlu', PB: 'Parçalı bulutlu', CB: 'Çok bulutlu', HY: 'Hafif yağmurlu', Y: 'Yağmurlu', KY: 'Kuvvetli yağmurlu', HHY: 'Yağışlı',
        KKY: 'Karla karışık yağmurlu', HKY: 'Hafif kar yağışlı', K: 'Kar yağışlı', YKY: 'Yoğun kar yağışlı', HSY: 'Hafif sağanak yağışlı', SY: 'Sağanak yağışlı', KSY: 'Kuvvetli sağanak', MSY: 'Mevzi sağanak',
        DY: 'Dolu', GSY: 'Gök gürültülü sağanak', KGY: 'Kuvvetli gök gürültülü sağanak', SIS: 'Sisli', PUS: 'Puslu', DMN: 'Dumanlı', KF: 'Toz taşınımı',
        R: 'Rüzgarlı', GKR: 'Güneyli kuvvetli rüzgar', KKR: 'Kuzeyli kuvvetli rüzgar', SCK: 'Sıcak', SGK: 'Soğuk'
      }
    }
  };

  function pick(lang) { return S[lang] ? lang : 'en'; }
  // t('hl.snow', {day:'Mon'}) — dotted keys, {name} placeholders; falls back to English
  function t(lang, key, vars) {
    var get = function (l) { var o = S[l]; var p = key.split('.'); for (var i = 0; i < p.length && o != null; i++) o = o[p[i]]; return o; };
    var v = get(pick(lang)); if (v == null) v = get('en'); if (v == null) return key;
    if (typeof v === 'string' && vars) v = v.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; });
    return v;
  }
  // Condition text: provider-specific key (e.g. 'mgm.PUS') first, then the WMO code
  function cond(lang, code, labelKey) {
    if (labelKey) { var x = t(lang, labelKey); if (x !== labelKey) return x; }
    var w = t(lang, 'wmo.' + code); return w === 'wmo.' + code ? '—' : w;
  }

  var api = { LANGS: LANGS, S: S, t: t, cond: cond, pick: pick };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.I18N = api;
})(this);
