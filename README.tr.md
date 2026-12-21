# PadWeather

**Eski iPad'leri şık ve hep açık duran bir hava durumu ekranına çevir.**

PadWeather evdeki küçük bir sunucuda (Docker) çalışır ve modern hava durumu ekranını headless Chromium ile çizer.
iPad'in yalnızca bir resmi göstermesi yeter; bu yüzden **iOS 5'teki iPad 1** ya da **iOS 9'daki iPad 2** bile akıcı çalışır,
üstelik hareketli hava ikonlarıyla.

[English](README.md)

<p align="center"><img src="docs/screen-landscape.jpg" width="640" alt="PadWeather yatay"> <img src="docs/screen-portrait.jpg" width="240" alt="PadWeather dikey"></p>

## Özellikler

- **Odanın öbür ucundan okunur**: saat, bugünün havası ve 4 günlük tahmin; yatay ya da dikey
- **12 tahmin biçimi**: termometre, çubuklar, kartlar, halkalar, çizgi, renk şeridi, tek cümlelik "öne çıkan" ve daha fazlası
- **Hareketli ikonlar** (Meteocons): iPad'in kendisinde hareket eder, iOS 5'te bile
- **Yedi hava kaynağı**, konuma göre otomatik seçilir:
  | Kaynak | Kapsam | Anahtar |
  |---|---|---|
  | [Open-Meteo](https://open-meteo.com) | dünya geneli | gerekmez |
  | [MGM](https://www.mgm.gov.tr) | Türkiye, canlı istasyonlar | gerekmez |
  | [MET Norway](https://api.met.no) (yr.no) | dünya geneli | gerekmez |
  | [NWS](https://www.weather.gov) (ABD Ulusal Hava Servisi) | ABD | gerekmez |
  | [OpenWeatherMap](https://openweathermap.org) | dünya geneli | ücretsiz anahtar |
  | [WeatherAPI.com](https://www.weatherapi.com) | dünya geneli | ücretsiz anahtar |
  | [Pirate Weather](https://pirateweather.net) | dünya geneli | ücretsiz anahtar |

  *Otomatik* seçenek Türkiye'de MGM'yi, ABD'de NWS'yi, diğer yerlerde Open-Meteo'yu kullanır. Kaynak çalışmazsa PadWeather Open-Meteo'ya geçer.
- **Resmi meteorolojik uyarılar** renkli bir şerit olarak: MGM MeteoUYARI (Türkiye), NWS (ABD), MeteoAlarm (38 Avrupa ülkesi) ya da sağlayıcının kendi uyarıları
- **Arka planlar**: Bing günün fotoğrafı, rastgele fotoğraflar, **o anki havaya uyan** fotoğraflar (Unsplash / Pexels) ya da kendi fotoğrafların
- **Rakıma göre sıcaklık** (MGM): rakımının hemen altındaki ve üstündeki iki istasyonu karıştırır; Ankara gibi engebeli şehirlerde çok daha doğru
- **Türkçe ve İngilizce**, °C / °F, km/sa / mil/sa / m/s / knot, 24 / 12 saat
- **Birden çok ekran**, her birinin kendi görünümü ve adresi (ör. mutfakta dikey, salonda yatay), gece modu
- **Yönetim sayfası**: canlı önizleme, ilk kurulum sihirbazı, iPad bağlamak için QR kod, isteğe bağlı şifre
- Güncellemeden sonra iPad'ler **kendini yeniler**; dokunmana gerek yok

<p align="center"><img src="docs/styles.jpg" width="720" alt="Tahmin biçimlerinden bazıları"></p>

## Hızlı başlangıç

Sürekli açık duran bir bilgisayar gerekir: NAS, Raspberry Pi 4/5, ev sunucusu ya da Docker kurulu eski bir dizüstü.

```bash
mkdir padweather && cd padweather
curl -O https://raw.githubusercontent.com/berk-cengiz/padweather/main/docker-compose.yml
docker compose up -d
```

**http://&lt;sunucu-ip&gt;:8080/admin** adresini aç. Kısa bir kurulum dilini ve konumunu sorar.

Compose olmadan:

```bash
docker run -d --name padweather --restart unless-stopped -p 8080:8080 -v "$PWD/data:/data" --shm-size 256m ghcr.io/berk-cengiz/padweather:latest
```

### iPad'e kur

1. iPad'de Safari ile **http://&lt;sunucu-ip&gt;:8080/** adresini aç (ya da yönetim sayfasındaki QR kodu okut).
2. **Paylaş → Ana Ekrana Ekle**'ye dokun; tam ekran için PadWeather'ı ana ekrandan başlat.
3. Ayarlar → Genel → **Otomatik Kilit: Asla** yap ve iPad'i şarjda tut.

İpucu: **Rehberli Erişim** (Ayarlar → Erişilebilirlik) iPad'i PadWeather'da tutar.

## Yönetim sayfası

<p align="center"><img src="docs/admin-overview.jpg" width="720" alt="Yönetim sayfası"></p>

| Sayfa | Neler yapılır |
|---|---|
| Genel bakış | Canlı önizleme, her parçanın durumu, bağlı iPad'ler, QR kod |
| Ekranlar | Tahmin biçimi, ikonlar, yazı tipi, koyuluk, gösterilecekler, gece modu; değişiklikler anında önizlenir |
| Hava | Konum arama, kaynak, API anahtarları (deneme düğmesiyle), MGM istasyon karışımı, birimler |
| Uyarılar | Etkin uyarılar, uyarı kaynağı, en düşük seviye, MeteoAlarm bölgesi |
| Arka planlar | Fotoğraf kaynağı, havaya uygun fotoğraflar, yüklediklerin, beğenmediklerini gizleme |
| Sistem | Ekran dili, şifre, iPad teşhis kayıtları |

Her ekranın kendi adresi var: `http://<sunucu-ip>:8080/?screen=mutfak`. Yönü sabitlemek için `&l=portrait` ekle.

## Ayarlar

Her şey yönetim sayfasından yapılır ve `data/settings.json` dosyasında saklanır. Özel durumlar için birkaç ortam değişkeni var:

| Değişken | Varsayılan | |
|---|---|---|
| `PORT` | `8080` | HTTP portu |
| `DATA_DIR` | `/data` | ayarlar, önbellek, fotoğraflar |
| `LANGUAGE` | `en` | yeni kurulumun dili (`en`, `tr`) |
| `TZ` | konumdan | saat dilimini zorlamak istersen |
| `JPEG_QUALITY` | `85` | iPad'lere gönderilen resmin kalitesi |
| `WEATHER_REFRESH_MIN` | `10` | hava güncellemeleri arası dakika (yönetim sayfasında da var) |

API anahtarları yalnızca senin sunucunda saklanır, tarayıcıya hiç geri gönderilmez.

## Nasıl çalışır

Ekran, iPad'in tam boyutunda (1024×768 ya da 768×1024, Retina için 2×) çizilen modern bir HTML/CSS sayfasıdır.
iPad'deki sayfa ise resimleri değiştiren ve üstüne hareketli SVG ikonları (SMIL) koyan küçük bir ES3 JavaScript'tir; eski Safari bunu rahatça kaldırır.

## Geliştirme

```bash
npm install
npm run dev            # MOCK=1: internetsiz örnek veri, http://localhost:8080
```

Docker dışında çalıştırırken `CHROME_PATH` bir Chrome/Chromium dosyasını göstermeli. `MOCK_SEASON=summer` ve `MOCK_ALERT=orange` başka örnek veriler gösterir.

- **Dil eklemek**: `public/i18n.js` (ekran) ve `public/admin-i18n.js` (yönetim) içindeki `en` bloğunu kopyala, çevir, `LANGS`'e ekle.
- **Hava kaynağı eklemek**: `lib/providers/<ad>.js` dosyası oluştur; `lib/weather.js`'in başında anlatılan ortak modeli döndürsün ve oraya kaydet.

Katkılar memnuniyetle karşılanır.

## Teşekkürler

İkonlar: Bas Milius'un [Meteocons](https://github.com/basmilius/weather-icons) seti (MIT) ve Erik Flowers'ın [Weather Icons](https://erikflowers.github.io/weather-icons/) seti (OFL).
Yazı tipleri [Fontsource](https://fontsource.org)'tan (OFL). Hava verileri yukarıdaki sağlayıcılardan. Ayrıntılar: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Lisans

[MIT](LICENSE)
