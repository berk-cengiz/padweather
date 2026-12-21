# PadWeather

**Turn old iPads into a beautiful, always-on weather display.**

PadWeather runs on a small server at home (Docker) and draws a modern weather screen with headless Chromium.
The iPad only has to show a picture, so even an **iPad 1 on iOS 5** or an **iPad 2 on iOS 9** works smoothly,
with animated weather icons on top.

[Türkçe](README.tr.md)

<p align="center"><img src="docs/screen-landscape.jpg" width="640" alt="PadWeather in landscape"> <img src="docs/screen-portrait.jpg" width="240" alt="PadWeather in portrait"></p>

## Features

- **Big and readable from across the room**: clock, today's weather and a 4-day forecast, in landscape or portrait
- **12 forecast styles**: thermometer, bars, cards, rings, line, colour strip, a one-sentence highlight and more
- **Animated icons** (Meteocons) that move on the iPad itself, even on iOS 5
- **Seven weather sources**, picked automatically for your location:
  | Source | Coverage | Key |
  |---|---|---|
  | [Open-Meteo](https://open-meteo.com) | worldwide | none |
  | [MGM](https://www.mgm.gov.tr) (Turkish State Meteorological Service) | Türkiye, live stations | none |
  | [MET Norway](https://api.met.no) (yr.no) | worldwide | none |
  | [NWS](https://www.weather.gov) (US National Weather Service) | USA | none |
  | [OpenWeatherMap](https://openweathermap.org) | worldwide | free key |
  | [WeatherAPI.com](https://www.weatherapi.com) | worldwide | free key |
  | [Pirate Weather](https://pirateweather.net) | worldwide | free key |

  *Automatic* uses MGM in Türkiye, NWS in the USA and Open-Meteo elsewhere. If a source fails, PadWeather falls back to Open-Meteo.
- **Official weather warnings** as a coloured strip: MGM MeteoUYARI (Türkiye), NWS (USA), MeteoAlarm (38 European countries), or the provider's own alerts
- **Backgrounds**: Bing photo of the day, random photos, photos that **match the current weather** (Unsplash / Pexels), or your own
- **Elevation-aware temperature** with MGM: blends the two stations just below and above your elevation (great for hilly cities)
- **English and Turkish**, °C / °F, km/h / mph / m/s / knots, 24 h / 12 h clock
- **Several screens** with their own look and address (e.g. kitchen in portrait, living room in landscape), night mode
- **Admin page** with live preview, first-run setup, QR code to connect an iPad, optional password
- iPads **reload themselves** after an update; no need to touch them

<p align="center"><img src="docs/styles.jpg" width="720" alt="Some of the forecast styles"></p>

## Quick start

You need a computer that is always on: a NAS, a Raspberry Pi 4/5, a home server or an old laptop with Docker.

```bash
mkdir padweather && cd padweather
curl -O https://raw.githubusercontent.com/berk-cengiz/padweather/main/docker-compose.yml
docker compose up -d
```

Open **http://&lt;server-ip&gt;:8080/admin**. A short setup asks for your language and location.

Without compose:

```bash
docker run -d --name padweather --restart unless-stopped -p 8080:8080 -v "$PWD/data:/data" --shm-size 256m ghcr.io/berk-cengiz/padweather:latest
```

### Put it on the iPad

1. On the iPad, open **http://&lt;server-ip&gt;:8080/** in Safari (or scan the QR code on the admin page).
2. Tap **Share → Add to Home Screen** and start PadWeather from the home screen for full screen.
3. Settings → General → **Auto-Lock: Never**, and keep the iPad plugged in.

Tip: **Guided Access** (Settings → Accessibility) keeps the iPad on PadWeather.

## Admin page

<p align="center"><img src="docs/admin-overview.jpg" width="720" alt="Admin overview"></p>

| Page | What you can do |
|---|---|
| Overview | Live preview, status of every part, connected iPads, QR code |
| Screens | Forecast style, icons, font, contrast, what to show, night mode; changes preview instantly |
| Weather | Location search, source, API keys (with a test button), MGM station blend, units |
| Alerts | Active warnings, warning source, minimum level, MeteoAlarm region |
| Backgrounds | Photo source, weather-matched photos, your uploads, hide photos you don't like |
| System | Screen language, password, iPad diagnostics |

Each screen has its own address: `http://<server-ip>:8080/?screen=kitchen`. Add `&l=portrait` to pin the orientation.

## Configuration

Everything is set on the admin page and stored in `data/settings.json`. A few environment variables exist for special cases:

| Variable | Default | |
|---|---|---|
| `PORT` | `8080` | HTTP port |
| `DATA_DIR` | `/data` | settings, cache, photos |
| `LANGUAGE` | `en` | language of a brand-new install (`en`, `tr`) |
| `TZ` | from location | time zone, if you want to force one |
| `JPEG_QUALITY` | `85` | image quality sent to the iPads |
| `WEATHER_REFRESH_MIN` | `10` | minutes between weather updates (also on the admin page) |

API keys are stored on your server only and are never sent back to the browser.

## How it works

```
weather APIs ─┐
alerts APIs ──┼─> PadWeather server ──> headless Chromium renders /dashboard ──> JPEG every minute
photo APIs ───┘                                                                     │
                                                     iPad (viewer.html, ES3) <──────┘ + animated icons on top
```

The dashboard is modern HTML/CSS rendered at exactly the iPad's size (1024×768 or 768×1024, 2× for Retina).
The iPad page is tiny ES3 JavaScript that swaps images and overlays animated SVG icons (SMIL), which old Safari handles well.

## Development

```bash
npm install
npm run dev            # MOCK=1: offline sample data, http://localhost:8080
```

`CHROME_PATH` must point to a Chrome/Chromium binary when running outside Docker. `MOCK_SEASON=summer` and `MOCK_ALERT=orange` show other sample data.

- **Add a language**: copy the `en` block in `public/i18n.js` (screen) and `public/admin-i18n.js` (admin), translate, add it to `LANGS`.
- **Add a weather source**: create `lib/providers/<name>.js` returning the common model described at the top of `lib/weather.js`, then register it there.

Pull requests are welcome.

## Credits

Icons: [Meteocons](https://github.com/basmilius/weather-icons) by Bas Milius (MIT) and [Weather Icons](https://erikflowers.github.io/weather-icons/) by Erik Flowers (OFL).
Fonts from [Fontsource](https://fontsource.org) (OFL). Weather data from the providers listed above. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

[MIT](LICENSE)
