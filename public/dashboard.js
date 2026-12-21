// This page does not run on the iPad: the server renders it in headless Chromium, so modern JS is fine.
// Weather arrives already in a common format (st.wx), whatever the provider. Temperatures are °C, wind km/h;
// conversion to the chosen units happens only when numbers are printed.
(async function () {
  const q = new URLSearchParams(location.search);
  const layout = q.get('layout') === 'portrait' ? 'portrait' : 'landscape';
  document.body.classList.add(layout);
  const $ = id => document.getElementById(id);

  let st;
  try { st = await (await fetch('/api/state?profile=' + encodeURIComponent(q.get('profile') || ''), { cache: 'no-store' })).json(); }
  catch (e) { window.__ready = true; return; }
  const tz = st.tz || 'UTC';
  const lang = st.lang || 'en', L = (k, v) => I18N.t(lang, k, v), locale = L('locale');
  document.documentElement.lang = lang;
  const units = st.units || { temp: 'c', wind: 'kmh', clock: '24h' };
  const now = new Date(st.now || Date.now());
  const fmt = (opts, d = now) => new Intl.DateTimeFormat(locale, { timeZone: tz, ...opts }).format(d);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(now).map(p => [p.type, p.value]));

  // screen profile: boxes and night mode
  // live preview in the admin page: an unsaved draft profile
  if (q.has('draft')) { try { const d = window.parent !== window && window.parent.__pvDraft; if (d && d[q.get('profile')]) st.profile = JSON.parse(JSON.stringify(d[q.get('profile')])); } catch (e) {} }
  const prof = st.profile || { modules: {}, night: {} };
  for (const [k, v] of Object.entries(prof.modules || {})) if (!v) document.body.classList.add('hide-' + k);
  const nowMin = +parts.hour * 60 + +parts.minute;
  const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const nt = prof.night || {};
  let isNight = false;
  if (nt.enabled) {
    const a = toMin(nt.start), b = toMin(nt.end);
    isNight = a <= b ? (nowMin >= a && nowMin < b) : (nowMin >= a || nowMin < b);
  }
  if (isNight) document.body.classList.add('night', nt.showTemp ? 'night-temp' : 'night-notemp');
  const iconStyle = q.get('icons') || prof.iconStyle || 'line';
  const animStyle = q.get('anim') || prof.anim || 'off';
  const FONT = { inter: 'Inter', outfit: 'Outfit', lexend: 'Lexend', manrope: 'Manrope', barlow: 'Barlow', 'dm-sans': 'DM Sans' };
  // contrast settings (sliders in the admin page)
  {
    const css = document.createElement('style');
    window.__setDark = (pdv, bdv) => {
      const pd = (pdv != null ? pdv : 35) / 100, bd = (bdv != null ? bdv : 10) / 100;
      css.textContent = `.panel{background:rgba(20,26,38,${pd})!important;-webkit-backdrop-filter:blur(${Math.round(pd * 12)}px) saturate(1.1)!important;backdrop-filter:blur(${Math.round(pd * 12)}px) saturate(1.1)!important}
      #shade{background:linear-gradient(to bottom,rgba(8,12,20,${Math.max(.38, bd)}) 0%,rgba(8,12,20,${bd}) 35%,rgba(8,12,20,${bd}) 100%)!important}`;
    };
    window.__setDark(prof.panelDark, prof.bgDark);
    document.head.appendChild(css);
  }
  // sizes (admin → Screens → Sizes), as CSS multipliers
  const SZ = prof.sizes || {};
  for (const k of ['clock', 'now', 'day', 'icon', 'num']) document.body.style.setProperty('--sc-' + k, ((SZ[k] || 100) / 100).toFixed(2));
  const numScale = (SZ.num || 100) / 100;
  document.body.style.setProperty('--font', `'${FONT[q.get('font') || prof.font] || 'Inter'}'`);
  const animOn = animStyle !== 'off' && !isNight;
  if (animOn) document.body.classList.add('anim-on');
  const ICON = (code, isDay) => WX.icon(code, isDay, iconStyle);

  // clock + date
  if (units.clock === '12h') {
    const pr = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hourCycle: 'h12' }).formatToParts(now).map(p => [p.type, p.value]));
    $('time').innerHTML = `${pr.hour}:${pr.minute}<span class="ampm">${pr.dayPeriod || ''}</span>`;
  } else $('time').textContent = fmt({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  $('date').textContent = fmt({ day: 'numeric', month: 'long', weekday: 'long' });

  const w = st.wx;
  const r = v => Math.round(v);
  // °C → the unit shown on screen
  const disp = c => Math.round(units.temp === 'f' ? c * 9 / 5 + 32 : c);
  const deg = v => (v == null || isNaN(v) ? '–' : disp(v) + '°');
  const WIND = { kmh: 1, mph: 0.621371, ms: 1 / 3.6, kn: 0.539957 };
  const windTxt = kmh => `${r(kmh * (WIND[units.wind] || 1))} ${L('units.' + units.wind)}`;
  const compass = d => L('compass')[Math.round(((d % 360) / 45)) % 8];
  const dayShort = d => new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(new Date(d.date + 'T12:00:00Z')).replace(/\.$/, '');
  const dayLong = d => new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(d.date + 'T12:00:00Z'));
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  $('loc').textContent = st.location + (w ? ' · ' + L('source', { name: w.source }) : '');

  // official weather warnings: a strip at the top of the forecast panel (most severe first)
  const AL = (st.alerts || []);
  if (AL.length && (prof.modules || {}).alerts !== false && !isNight) {
    const a = AL[0];
    const ICONS = { thunderstorm: 'M13 2 4 14h7l-1 8 9-12h-7z', wind: 'M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h8', snow: 'M12 2v20M4.9 7l14.2 10M4.9 17 19.1 7', fog: 'M3 8h18M5 12h14M3 16h18', hot: 'M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z', cold: 'M12 2v20M2 12h20M5 5l14 14M19 5 5 19' };
    const path = ICONS[a.type] || 'M12 3l9.5 17h-19zM12 10v4M12 17.5v.01';
    $('alertbar').innerHTML = `<svg viewBox="0 0 24 24"><path d="${path}"/></svg><b>${esc(a.levelText)}</b><span class="t">${esc(a.title)}</span><span class="w">${esc(a.when)}</span>${AL.length > 1 ? `<span class="more">${esc(L('alert.more', { n: AL.length - 1 }))}</span>` : ''}`;
    $('alertbar').className = 'alertbar on lvl-' + a.level;
    document.body.classList.add('has-alert');
  }


  if (w && w.current) {
    const c = w.current;
    $('nowIcon').innerHTML = ICON(c.code, c.isDay ? 1 : 0);
    $('nowTemp').textContent = deg(c.temp);
    $('nowDesc').textContent = c.label || WX.label(c.code);
    if (c.blended) $('nowSrc').textContent = L('estimate', { place: String(st.location).split(',')[0], label: c.blended.label });
    const det = [];
    if (c.feels != null) det.push(`<span>${L('feels')} <b>${deg(c.feels)}</b></span>`);
    if (c.humidity != null) det.push(`<span>${L('humidity')} <b>${lang === 'tr' ? '%' + r(c.humidity) : r(c.humidity) + '%'}</b></span>`);
    if (c.wind != null) det.push(`<span>${L('wind')} <b>${windTxt(c.wind)}${c.windDir != null ? ' ' + compass(c.windDir) : ''}</b></span>`);
    $('nowDetails').innerHTML = det.join('');

    // today's high/low top right; the panel shows the next 4 days on a shared scale.
    // Days are picked by date, not by position: after midnight some providers still list yesterday first.
    const todayStr = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    let ti = w.daily.findIndex(d => d.date === todayStr); if (ti < 0) ti = w.daily.findIndex(d => d.date > todayStr) - 1; if (ti < 0) ti = 0;
    const D = w.daily.slice(ti + 1, ti + 5);
    window.__days = D;  // used for the animated icons below
    const PAD = 72, PADB = 66;                    // room for the label above / below
    // the minus sign hangs outside the number (like °), so the digits stay centred; v is °C
    const sgn = v => { const x = disp(v); return x < 0 ? '<i class="neg">\u2212</i>' + (-x) : String(x); };
    const hi = Math.max(...D.map(d => Math.round(d.max)));
    const lo = Math.min(...D.map(d => Math.round(d.min)));
    // Reference line: 0° in winter (frost), 22° in summer (warm/cool). None if outside the range.
    const BASE = (lo < 0 && hi > 0) ? 0 : (lo < 22 && hi > 22) ? 22 : null;
    const zeroIn = BASE !== null;
    // Warm colour by temperature: yellow below 15° → orange 25° → deep orange 32° → red 40°
    const WARM_STOPS = [[0, [255, 210, 122]], [15, [255, 192, 97]], [25, [255, 154, 60]], [32, [255, 106, 58]], [40, [232, 51, 58]]];
    const warmColor = t => {
      const S = WARM_STOPS;
      if (t <= S[0][0]) return `rgb(${S[0][1]})`;
      for (let i = 1; i < S.length; i++) {
        if (t <= S[i][0]) {
          const [t0, c0] = S[i - 1], [t1, c1] = S[i], f = (t - t0) / (t1 - t0);
          return `rgb(${c0.map((v, j) => Math.round(v + f * (c1[j] - v))).join(',')})`;
        }
      }
      return `rgb(${S[S.length - 1][1]})`;
    };
    const colorOf = t => (t < 0 ? 'var(--cold)' : warmColor(t));

    const draw = H => { const y = t => PAD + (hi - t) * ((H - PAD - PADB) / Math.max(1, hi - lo)); const zy = y(BASE === null ? 0 : BASE);
    $('days').innerHTML = D.map((d, k) => {
      const mx = Math.round(d.max), mn = Math.round(d.min);
      const top = y(mx), bot = y(mn);
      const warmH = mx <= 0 ? 0 : (mn >= 0 ? bot - top : zy - top);
      const coldH = mn >= 0 ? 0 : (mx <= 0 ? bot - top : bot - zy);
      const name = dayShort(d); // short day names, written large so they can be read from across the room
      return `<div class="d">
        <div class="n">${name}</div>
        <div class="ic">${ICON(d.code, 1)}</div>
        <div class="chart">
          ${zeroIn ? `<div class="zero" style="top:${zy}px"></div>${k === 0 && false ? `<span class="zl" style="top:${zy - 18}px">${BASE}°</span>` : ''}` : ''}
          <span class="mx" style="top:${top - 71}px;color:${colorOf(mx)}"><span class="num">${sgn(mx)}<i class="deg">°</i></span></span>
          <div class="bar" style="top:${top}px;height:${Math.max(6, bot - top)}px">
            ${warmH > 0 ? `<i class="w" style="height:${warmH}px;background:linear-gradient(to top, ${warmColor(Math.max(mn, 0))}, ${warmColor(mx)})"></i>` : ''}${coldH > 0 ? `<i class="c" style="height:${coldH}px"></i>` : ''}
          </div>
          <span class="mn" style="top:${Math.max(bot, top + 6) + 6}px;color:${mn < 0 ? 'var(--cold)' : 'rgba(255,255,255,.9)'}"><span class="num">${sgn(mn)}<i class="deg">°</i></span></span>
        </div>
        <div class="lbl">${esc(d.label || WX.label(d.code))}</div>
      </div>`;
    }).join('');
    };
    // today's range, top right, in the same colours as the chart
    const T = w.daily[ti];
    if (T) $('nowRange').innerHTML = `<b style="color:${colorOf(Math.round(T.max))}">${sgn(Math.round(T.max))}°</b><span class="sep">/</span><b style="color:${Math.round(T.min) < 0 ? 'var(--cold)' : 'rgba(255,255,255,.9)'}">${sgn(Math.round(T.min))}°</b>`;
    draw(200);                                               // pass 1: let the layout settle
    const ch = document.querySelector('.d .chart');
    draw(Math.max(150, ch ? ch.clientHeight : 200));         // pass 2: with the real height


    // ---- other forecast styles (profile 'chart' or ?chart=) ----
    const CHART = q.get('chart') || prof.chart || 'bars';
    const dayName = dayShort;
    const lab = (cls, v, color, style) => `<span class="${cls}" style="${style};color:${color}"><span class="num">${sgn(v)}<i class="deg">°</i></span></span>`;
    const minColor = mn => mn < 0 ? 'var(--cold)' : 'rgba(255,255,255,.9)';
    if (CHART === 'highlight') {
      // Highlight: the week's most important event as one big sentence, the 4 days compact below
      document.body.classList.add('chart-highlight');
      const kindOf = c => (c >= 95 ? 'storm' : (c >= 71 && c <= 77) || c === 85 || c === 86 ? 'snow' : (c >= 51 && c <= 67) || (c >= 80 && c <= 82) ? 'rain' : 'dry');
      const nm = dayLong;
      const snow = D.find(d => kindOf(d.code) === 'snow'), storm = D.find(d => kindOf(d.code) === 'storm'), rain = D.find(d => kindOf(d.code) === 'rain');
      const cold = D.reduce((a, b) => (b.min < a.min ? b : a)), hot = D.reduce((a, b) => (b.max > a.max ? b : a));
      let msg, col = '#fff';
      if (storm) { msg = L('hl.storm', { day: nm(storm) }); col = '#ffd36a'; }
      else if (snow) { msg = L('hl.snow', { day: nm(snow) }); col = '#bfe6ff'; }
      else if (Math.round(hot.max) >= 35) { msg = L('hl.hot', { day: nm(hot), t: disp(hot.max) }); col = warmColor(hot.max); }
      else if (Math.round(cold.min) <= -3) { msg = L('hl.cold', { day: nm(cold), t: sgn(Math.round(cold.min)) }); col = '#8fd0ff'; }
      else if (rain) { msg = L('hl.rain', { day: nm(rain) }); col = '#bfe6ff'; }
      else { msg = L('hl.calm'); }
      $('days').innerHTML = `<div class="hl" style="color:${col}">${msg}</div>` + D.map(d => {
        const mx = Math.round(d.max), mn = Math.round(d.min);
        return `<div class="d"><div class="n">${dayName(d)}</div><div class="ic">${ICON(d.code, 1)}</div>
          <div class="pair"><b style="color:${colorOf(mx)}">${sgn(mx)}°</b><span class="sep">/</span><b style="color:${minColor(mn)}">${sgn(mn)}°</b></div></div>`;
      }).join('');
    } else if (CHART === 'rows') {
      // Rows: one line per day with a horizontal range bar on a shared scale
      document.body.classList.add('chart-rows');
      $('days').innerHTML = D.map(d => {
        const mx = Math.round(d.max), mn = Math.round(d.min), span = Math.max(1, hi - lo);
        const a = (mn - lo) / span * 100, b = (mx - lo) / span * 100;
        const grad = `linear-gradient(to right, ${mn < 0 ? '#8fd0ff' : warmColor(mn)}, ${mx < 0 ? '#8fd0ff' : warmColor(mx)})`;
        const z = zeroIn ? `<i class="rz" style="left:${(BASE - lo) / span * 100}%"></i>` : '';
        return `<div class="d"><div class="n">${dayName(d)}</div><div class="ic">${ICON(d.code, 1)}</div>
          <div class="rv mnv" style="color:${minColor(mn)}">${sgn(mn)}°</div>
          <div class="track">${z}<i class="seg" style="left:${a}%;width:${Math.max(2, b - a)}%;background:${grad}"></i></div>
          <div class="rv mxv" style="color:${colorOf(mx)}">${sgn(mx)}°</div></div>`;
      }).join('');
    } else if (CHART !== 'bars') {
      document.body.classList.add('chart-' + CHART);
      const charts = [...document.querySelectorAll('.d .chart')];
      const H = charts[0].clientHeight;
      const y = t => PAD + (hi - t) * ((H - PAD - PADB) / Math.max(1, hi - lo));
      const box = $('days').getBoundingClientRect();
      const xs = charts.map(c => { const r = c.getBoundingClientRect(); return r.left - box.left + r.width / 2; });
      const top0 = charts[0].getBoundingClientRect().top - box.top;
      if (CHART === 'thermo' || CHART === 'strip' || CHART === 'bigicon') {
        const H2 = charts[0].clientHeight;
        if (CHART === 'strip') {
          // colour strip: one band across all days, coloured by each day's temperature
          const stops = D.map((d, k) => { const t = Math.round((d.max + d.min) / 2); return `${t < 0 ? '#5fb4f0' : warmColor(t)} ${Math.round((xs[k] / box.width) * 100)}%`; }).join(',');
          $('days').insertAdjacentHTML('afterbegin', `<div class="strip" style="top:${top0 + H2 / 2 - 80}px;background:linear-gradient(to right, ${stops})"></div>`);
        }
        charts.forEach((c, k) => {
          const d = D[k], mx = Math.round(d.max), mn = Math.round(d.min), col = c.closest('.d');
          if (CHART === 'strip') {
            c.innerHTML = `<div class="nums"><span class="bigmx"><span class="num">${sgn(mx)}<i class="deg">°</i></span></span><span class="bigmn"><span class="num">${sgn(mn)}<i class="deg">°</i></span></span></div>`;
          } else if (CHART === 'bigicon') {
            col.classList.add('bigic');
            c.innerHTML = `<div class="nums"><span class="pair"><b style="color:${colorOf(mx)}">${sgn(mx)}°</b><span class="sep">/</span><b style="color:${minColor(mn)}">${sgn(mn)}°</b></span></div>`;
          } else {
            // thermometer: a tube scaled −10…40 °C, mercury up to the high, a tick at the low
            const T0 = Math.min(-10, lo - 2), T1 = Math.max(20, hi + 2), th = H2 - 70, ty = t => 14 + (T1 - t) / (T1 - T0) * th;
            const fillCol = mx < 0 ? '#8fd0ff' : warmColor(mx), bulbCol = mn < 0 ? '#8fd0ff' : warmColor(mn);
            c.innerHTML = `<svg class="thermo" viewBox="0 0 120 ${H2}" width="120" height="${H2}">
                <rect x="44" y="6" width="32" height="${th + 30}" rx="16" fill="rgba(255,255,255,.16)" stroke="rgba(255,255,255,.35)" stroke-width="2"/>
                <rect x="52" y="${ty(mx)}" width="16" height="${th + 26 - ty(mx)}" rx="8" fill="${fillCol}"/>
                <circle cx="60" cy="${th + 42}" r="24" fill="${bulbCol}" stroke="rgba(255,255,255,.35)" stroke-width="2"/>
                                <line x1="46" x2="74" y1="${ty(mn)}" y2="${ty(mn)}" stroke="#fff" stroke-width="3" stroke-linecap="round"/></svg>
              <span class="tmx" style="top:${Math.round(th * .5)}px;color:${colorOf(mx)}"><span class="num">${sgn(mx)}<i class="dg">°</i></span></span>
              <span class="tmn" style="top:${Math.round(th * .5) + Math.round((document.body.classList.contains('portrait') ? 46 : 72) * numScale)}px;color:${minColor(mn)}"><span class="num">${sgn(mn)}<i class="dg">°</i></span></span>`;
          }
        });
      } else if (CHART === 'cards' || CHART === 'rings' || CHART === 'words') {
        const FEEL = t => L('feel')[t <= 0 ? 0 : t <= 8 ? 1 : t <= 16 ? 2 : t <= 24 ? 3 : t <= 31 ? 4 : 5];
        const tint = (t, a) => (t < 0 ? `rgba(143,208,255,${a})` : warmColor(t).replace('rgb(', 'rgba(').replace(')', `,${a})`));
        charts.forEach((c, k) => {
          const d = D[k], mx = Math.round(d.max), mn = Math.round(d.min), col = c.closest('.d');
          if (CHART === 'cards') {
            // a card per day in its own colour: top edge = high, bottom edge = low
            col.classList.add('card');
            col.style.background = `linear-gradient(to bottom, ${tint(mx, .55)}, ${tint(mn, .35)})`;
            c.innerHTML = `<div class="nums"><span class="bigmx" style="color:#fff"><span class="num">${sgn(mx)}<i class="deg">°</i></span></span>
              <span class="bigmn" style="color:rgba(255,255,255,.85)"><span class="num">${sgn(mn)}<i class="deg">°</i></span></span></div>`;
          } else if (CHART === 'rings') {
            // ring: a 270° arc for −10…40 °C; the filled part is the day's range
            const R = 78, C0 = -10, C1 = 40, ang = t => (-225 + 270 * (Math.min(C1, Math.max(C0, t)) - C0) / (C1 - C0)) * Math.PI / 180;
            const pt = t => [100 + R * Math.cos(ang(t)), 100 + R * Math.sin(ang(t))];
            const arc = (t0, t1) => { const [x0, y0] = pt(t0), [x1, y1] = pt(t1); const large = (ang(t1) - ang(t0)) > Math.PI ? 1 : 0; return `M${x0},${y0} A${R},${R} 0 ${large} 1 ${x1},${y1}`; };
            c.innerHTML = `<div class="nums"><svg class="ring" viewBox="0 0 200 200">
                <defs><linearGradient id="rg${k}" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${mn < 0 ? '#8fd0ff' : warmColor(mn)}"/><stop offset="1" stop-color="${mx < 0 ? '#8fd0ff' : warmColor(mx)}"/></linearGradient></defs>
                <path d="${arc(C0, C1)}" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="16" stroke-linecap="round"/>
                <path d="${arc(mn, Math.max(mx, mn + .6))}" fill="none" stroke="url(#rg${k})" stroke-width="16" stroke-linecap="round"/></svg>
              <div class="ringtxt"><span class="bigmx" style="color:${colorOf(mx)}"><span class="num">${sgn(mx)}<i class="deg">°</i></span></span>
              <span class="bigmn" style="color:${minColor(mn)}"><span class="num">${sgn(mn)}<i class="deg">°</i></span></span></div></div>`;
          } else {
            // words: describe the day in one word (Freezing / Cold / Cool / Mild / Warm / Hot)
            c.innerHTML = `<div class="nums"><span class="feel" style="color:${colorOf(mx)}">${FEEL(mx)}</span>
              <span class="pair"><b style="color:${colorOf(mx)}">${sgn(mx)}°</b> <span class="sep">/</span> <b style="color:${minColor(mn)}">${sgn(mn)}°</b></span>
              <span class="cond">${esc(d.label || WX.label(d.code))}</span></div>`;
          }
        });
      } else if (CHART === 'numbers') {
        // big numbers only: high on top, low below, a thin coloured line between
        charts.forEach((c, k) => {
          const mx = Math.round(D[k].max), mn = Math.round(D[k].min);
          c.innerHTML = `<div class="nums"><span class="bigmx" style="color:${colorOf(mx)}"><span class="num">${sgn(mx)}<i class="deg">°</i></span></span>
            <i class="nline" style="background:linear-gradient(to right, ${mn < 0 ? '#8fd0ff' : warmColor(mn)}, ${warmColor(Math.max(mx, 0))})"></i>
            <span class="bigmn" style="color:${minColor(mn)}"><span class="num">${sgn(mn)}<i class="deg">°</i></span></span></div>`;
        });
      } else {
        // line: two curves (high / low); band: the area between them filled
        charts.forEach((c, k) => {
          const mx = Math.round(D[k].max), mn = Math.round(D[k].min);
          c.innerHTML = (zeroIn ? `<div class="zero" style="top:${y(BASE)}px"></div>` : '') +
            lab('mx', mx, colorOf(mx), `top:${y(mx) - (CHART === 'line' ? 78 : 74)}px`) +
            lab('mn', mn, minColor(mn), `top:${y(mn) + (CHART === 'line' ? 14 : 8)}px`);
        });
        const P = D.map((d, k) => [xs[k], top0 + y(Math.round(d.max)), top0 + y(Math.round(d.min))]);
        // smooth curve (Catmull-Rom → Bézier)
        const curve = pts => pts.map((p, i) => {
          if (!i) return `M${p[0]},${p[1]}`;
          const p0 = pts[i - 2] || pts[i - 1], p1 = pts[i - 1], p3 = pts[i + 1] || p;
          const c1 = [p1[0] + (p[0] - p0[0]) / 6, p1[1] + (p[1] - p0[1]) / 6], c2 = [p[0] - (p3[0] - p1[0]) / 6, p[1] - (p3[1] - p1[1]) / 6];
          return `C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${p[0]},${p[1]}`;
        }).join('');
        const top = P.map(p => [p[0], p[1]]), bot = P.map(p => [p[0], p[2]]);
        const yT = Math.min(...top.map(p => p[1])), yB = Math.max(...bot.map(p => p[1]));
        const zf = zeroIn ? Math.min(1, Math.max(0, (top0 + y(BASE) - yT) / Math.max(1, yB - yT))) : (lo >= 0 ? 1 : 0);
        const warmTop = warmColor(Math.max(hi, 0)), warmLow = warmColor(Math.max(lo, 0));
        const defs = `<defs><linearGradient id="gb" x1="0" y1="${yT}" x2="0" y2="${yB}" gradientUnits="userSpaceOnUse">
            <stop offset="0" stop-color="${warmTop}"/><stop offset="${zf}" stop-color="${warmLow}"/><stop offset="${zf}" stop-color="#8fd0ff"/><stop offset="1" stop-color="#8fd0ff"/></linearGradient></defs>`;
        let g;
        if (CHART === 'band') {
          const back = curve([...bot].reverse()).replace(/^M/, 'L');
          g = `<path d="${curve(top)}${back}Z" fill="url(#gb)" opacity=".85"/>
               <path d="${curve(top)}" fill="none" stroke="${warmTop}" stroke-width="4" stroke-linecap="round"/>
               <path d="${curve(bot)}" fill="none" stroke="#8fd0ff" stroke-width="4" stroke-linecap="round"/>`;
        } else {
          g = `<path d="${curve(top)}" fill="none" stroke="${warmTop}" stroke-width="7" stroke-linecap="round"/>
               <path d="${curve(bot)}" fill="none" stroke="#8fd0ff" stroke-width="7" stroke-linecap="round"/>` +
            P.map((p, k) => `<circle cx="${p[0]}" cy="${p[1]}" r="11" fill="${colorOf(Math.round(D[k].max)).replace('var(--cold)', '#8fd0ff')}" stroke="#1b2230" stroke-width="3"/>
               <circle cx="${p[0]}" cy="${p[2]}" r="11" fill="#8fd0ff" stroke="#1b2230" stroke-width="3"/>`).join('');
        }
        $('days').insertAdjacentHTML('afterbegin', `<svg class="alt" width="${box.width}" height="${box.height}" viewBox="0 0 ${box.width} ${box.height}">${defs}${g}</svg>`);
      }
    }

    if (w.sun) $('sun').textContent = L('sun', w.sun);
  }

  const ageMin = (Date.now() - (st.weatherFetchedAt || 0)) / 60e3;
  if (!w || ageMin > 60) {
    $('stale').textContent = w ? L('stale', { time: fmt({ hour: 'numeric', minute: '2-digit' }, new Date(st.weatherFetchedAt)) }) : L('noWeather');
  }

  // background
  const bgReady = new Promise(res => {
    if (!st.bg || isNight) return res();
    const img = new Image();
    img.onload = () => { $('bg').style.backgroundImage = `url("${st.bg.url}")`; res(); };
    img.onerror = () => res();
    img.src = st.bg.url;
  });
  if (st.bg && st.bg.credit) $('credit').textContent = st.bg.credit;

  const fontsReady = Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 4000))]);
  await Promise.all([bgReady, fontsReady]);
  // measure once fonts are loaded: thermometer centring and animated icon positions
  const finalize = () => {
    // thermometer style: centre the columns' content (day, cloud, tube, numbers) in the panel.
    // Number widths vary (3° vs 40°), so this is measured instead of using a fixed offset.
    if (document.body.classList.contains('chart-thermo')) {
      const days = $('days'), box = days.getBoundingClientRect();
      let L = Infinity, R = -Infinity;
      days.querySelectorAll('.d .n, .d .ic svg, .thermo, .tmx .num, .tmn .num').forEach(e => {
        const r = e.getBoundingClientRect(); if (!r.width) return; L = Math.min(L, r.left); R = Math.max(R, r.right);
      });
      if (isFinite(L)) days.style.transform = `translateX(${Math.round((box.left + box.right) / 2 - (L + R) / 2)}px)`;
    }

    // animated icons: store their positions and SVGs for the iPad (served as /screen/<layout>.json)
    window.__anim = { w: innerWidth, h: innerHeight, style: animOn ? animStyle : 'off', icons: [] };
    if (animOn && w && w.current) {
      const add = (el, code, isDay, limit) => {
        if (!el) return;
        const b0 = el.getBoundingClientRect();
        let r = { left: b0.left, top: b0.top, width: b0.width, height: b0.height };
        const a = WX.animIcon(code, isDay, animStyle);
        // the shadow is drawn into the image (a CSS shadow makes animated icons vanish on old iPads):
        // a dark, blurred copy of the same icon; the iPad puts the animated icon exactly on top
        const sh = document.createElement('div');
        sh.className = 'ishadow';
        sh.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
        sh.innerHTML = a.html;
        document.body.appendChild(sh);
        const s2 = sh.querySelector('svg'); if (s2 && s2.pauseAnimations) { s2.pauseAnimations(); s2.setCurrentTime(0); }
        // keep clear of the thermometer: if the drawing reaches past the limit (fog lines), shrink this icon
        if (limit != null && s2) {
          let B = -1e9;
          s2.querySelectorAll('path,circle,line,polyline,polygon,ellipse,rect').forEach(e => { const q2 = e.getBoundingClientRect(); if (q2.width || q2.height) B = Math.max(B, q2.bottom); });
          if (B > limit && B > r.top) {
            const f = Math.max(.6, (limit - r.top) / (B - r.top)), nw = r.width * f;
            r = { left: r.left + (r.width - nw) / 2, top: r.top, width: nw, height: r.height * f };
            sh.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
          }
        }
        window.__anim.icons.push({ x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), html: a.html, cls: a.cls });
        // admin live preview: draw the animated icon here, as the iPad would
        if (q.has('draft')) {
          const ai = document.createElement('div');
          ai.style.cssText = `position:absolute;pointer-events:none;z-index:6;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
          ai.innerHTML = a.html;
          const s3 = ai.querySelector('svg'); if (s3) s3.style.cssText += ';display:block;width:100%;height:100%';
          document.body.appendChild(ai);
        }
      };
      add(document.querySelector('#nowIcon svg'), w.current.code, w.current.isDay ? 1 : 0);
      document.querySelectorAll('.d .ic svg').forEach((el, i) => {
        const dd = (window.__days || [])[i]; if (!dd) return;
        const tube = el.closest('.d').querySelector('.thermo rect, .thermo path');
        add(el, dd.code, 1, tube ? tube.getBoundingClientRect().top - 12 : null);  // top of the tube, 12 px gap
      });
    }
  };
  finalize();
  requestAnimationFrame(() => requestAnimationFrame(() => { window.__ready = true; }));
})();
