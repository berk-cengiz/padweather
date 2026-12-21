// PadWeather admin page. Plain JS, no build step.
// Views are rendered from the server state (S) plus per-view drafts (D); saving sends only that view's part.
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clone = o => JSON.parse(JSON.stringify(o));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const icon = n => `<svg class="i"><use href="#i-${n}"/></svg>`;

  let S = null;              // server state (/admin/api/state)
  let D = {};                // drafts per view
  let view = (location.hash || '#overview').slice(1);
  let lang = null;

  // ---------------------------------------------------------------- i18n
  function t(key, vars) {
    const get = l => key.split('.').reduce((o, k) => (o == null ? o : o[k]), window.ADMIN_I18N[l]);
    let v = get(lang); if (v == null) v = get('en'); if (v == null) return key;
    if (typeof v === 'string' && vars) v = v.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
    return v;
  }
  const country = cc => { try { return new Intl.DisplayNames([lang], { type: 'region' }).of(cc); } catch (_) { return cc; } };
  function ago(ms) {
    if (!ms) return t('common.never');
    const s = Math.max(0, (Date.now() - ms) / 1000);
    return s < 10 ? t('common.ago.now') : s < 60 ? t('common.ago.s', { n: Math.round(s) }) : s < 3600 ? t('common.ago.m', { n: Math.round(s / 60) })
      : s < 86400 ? t('common.ago.h', { n: Math.round(s / 3600) }) : t('common.ago.d', { n: Math.round(s / 86400) });
  }
  const units = () => (S && S.settings.units) || { temp: 'c', wind: 'kmh', clock: '24h' };
  const deg = c => (c == null ? '–' : Math.round(units().temp === 'f' ? c * 9 / 5 + 32 : c) + '°');

  // ---------------------------------------------------------------- api + toast
  async function api(path, opts = {}) {
    const o = { ...opts };
    if (o.body && typeof o.body !== 'string' && !(o.body instanceof Blob)) { o.body = JSON.stringify(o.body); o.headers = { 'Content-Type': 'application/json', ...(o.headers || {}) }; }
    if (path.startsWith('/admin/api/') && lang) path += (path.includes('?') ? '&' : '?') + 'lang=' + lang;
    const r = await fetch(path, o);
    let j = null; try { j = await r.json(); } catch (_) {}
    if (!r.ok) throw new Error((j && j.error) || 'HTTP ' + r.status);
    return j;
  }
  let toastT;
  function toast(msg, err) {
    const el = $('#toast'); el.textContent = msg; el.className = 'toast on' + (err ? ' err' : '');
    clearTimeout(toastT); toastT = setTimeout(() => (el.className = 'toast'), 2600);
  }
  async function save(body, okMsg) {
    try { S = await api('/admin/api/settings', { method: 'PUT', body }); resetDrafts(); toast(okMsg || t('common.saved')); render(); }
    catch (e) { toast(t('errors.save', { e: e.message }), true); }
  }

  // ---------------------------------------------------------------- drafts
  function resetDrafts() {
    const s = S.settings;
    D = {
      screens: { profiles: clone(s.profiles), cur: (D.screens && s.profiles[D.screens.cur]) ? D.screens.cur : 'default', layout: (D.screens && D.screens.layout) || 'landscape' },
      weather: { location: clone(s.location), units: clone(s.units), weather: { source: s.weather.source, stationNo: s.weather.stationNo, blend: s.weather.blend, keys: {} }, weatherRefreshMin: s.weatherRefreshMin },
      alerts: clone(s.alerts),
      bg: { source: s.bg.source, provider: s.bg.provider, changeMin: s.bg.changeMin, keys: {} },
      system: { language: s.language },
    };
    window.__pvDraft = D.screens.profiles;
  }
  const base = {
    screens: () => ({ profiles: S.settings.profiles }),
    weather: () => ({ location: S.settings.location, units: S.settings.units, weather: { source: S.settings.weather.source, stationNo: S.settings.weather.stationNo, blend: S.settings.weather.blend, keys: {} }, weatherRefreshMin: S.settings.weatherRefreshMin }),
    alerts: () => S.settings.alerts,
    bg: () => ({ source: S.settings.bg.source, provider: S.settings.bg.provider, changeMin: S.settings.bg.changeMin, keys: {} }),
    system: () => ({ language: S.settings.language }),
  };
  const dirty = v => (v === 'screens' ? !same(D.screens.profiles, S.settings.profiles) : base[v] ? !same(D[v], base[v]()) : false);
  function markDirty() {
    const el = document.querySelector('[data-dirty]');
    if (el) el.classList.toggle('hidden', !dirty(view));
    const b = document.querySelector('[data-act="save"]');
    if (b) b.disabled = !dirty(view);
  }

  // ---------------------------------------------------------------- shell
  const VIEWS = ['overview', 'screens', 'weather', 'alerts', 'bg', 'system'];
  const NAVICON = { overview: 'home', screens: 'screen', weather: 'cloud', alerts: 'alert', bg: 'image', system: 'gear' };
  function renderNav() {
    const n = (S && S.alerts.length) || 0;
    $('#nav').innerHTML = VIEWS.map(v => `<a href="#${v}" class="${v === view ? 'on' : ''}">${icon(NAVICON[v])}${t('nav.' + v)}${v === 'alerts' && n ? ` <span class="badge ${S.alerts[0].level === 'red' ? 'bad' : 'warn'}">${n}</span>` : ''}</a>`).join('');
    document.querySelectorAll('#adminLang button').forEach(b => b.classList.toggle('on', b.dataset.lang === lang));
    if (S) $('#ver').innerHTML = `v${esc(S.version)}${S.homepage ? ` · <a href="${esc(S.homepage)}" target="_blank" rel="noopener">GitHub</a>` : ''}`;
    document.documentElement.lang = lang;
  }
  function topbar(title, sub, acts = '') {
    return `<div class="topbar"><div><h1>${esc(title)}</h1><div class="sub">${sub}</div></div><div class="sp"></div><div class="acts">${acts}</div></div>`;
  }
  const saveActs = () => `<span class="dirty hidden" data-dirty>${t('common.unsaved')}</span><button class="btn ghost" data-act="discard">${t('common.discard')}</button><button class="btn pri" data-act="save" disabled>${t('common.save')}</button>`;
  const seg = (name, opts, cur) => `<div class="seg" data-seg="${name}">${opts.map(([v, l, st]) => `<button type="button" data-v="${esc(v)}" class="${String(v) === String(cur) ? 'on' : ''}"${st ? ` style="${st}"` : ''}>${l}</button>`).join('')}</div>`;
  const toggle = (name, on) => `<label class="tg"><input type="checkbox" data-tg="${name}"${on ? ' checked' : ''}><span></span></label>`;
  const opt = (title, desc, ctl) => `<div class="opt"><div class="t"><b>${title}</b>${desc ? `<span>${desc}</span>` : ''}</div>${ctl}</div>`;
  const card = (title, body, hint = '', right = '') => `<div class="card"><div class="hd"><h2>${title}</h2>${hint ? `<span class="hint">${hint}</span>` : ''}${right ? `<div class="r">${right}</div>` : ''}</div><div class="bd">${body}</div></div>`;

  function render() {
    if (!S) return;
    if (!VIEWS.includes(view)) view = 'overview';
    renderNav();
    const fn = { overview: vOverview, screens: vScreens, weather: vWeather, alerts: vAlerts, bg: vBg, system: vSystem }[view];
    $('#main').innerHTML = `<section class="view">${fn()}</section>`;
    (mounts[view] || (() => {}))();
    markDirty();
    renderSetup();
  }

  // ---------------------------------------------------------------- overview
  function screenUrl(id, l) { return location.origin + '/' + (id && id !== 'default' ? '?screen=' + id : '') + (l ? (id && id !== 'default' ? '&' : '?') + 'l=' + l : ''); }
  function vOverview() {
    const s = S.settings, w = S.weather, st = S.status;
    const errs = ['weather', 'render', 'bg'].filter(k => st[k].err && st[k].errAt > st[k].okAt);
    const ov = D.overview || (D.overview = { screen: 'default', layout: 'landscape' });
    const fb = S.weatherSource.fallback;
    const wxLine = w ? [w.source, w.blend && w.blend.temp != null ? t('overview.blend', { a: w.blend.lower.short, b: w.blend.upper.short }) : w.station && w.station.name, deg(w.temp), t('overview.updated', { ago: ago(w.fetchedAt) })].filter(Boolean).join(' · ') : st.weather.err;
    const al = S.alerts;
    const devs = S.devices || [];
    const item = (ic, title, badge, line) => `<div class="si"><div class="ic">${icon(ic)}</div><div class="tx"><b>${title} ${badge}</b><div>${line}</div></div></div>`;
    const dot = k => `<span class="dot ${st[k].err && st[k].errAt > st[k].okAt ? 'bad' : st[k].okAt ? 'ok' : ''}"></span>`;
    const bgErr = st.bg.err && st.bg.errAt > st.bg.okAt ? st.bg.err : '';
    const bgLine = [t('overview.bgSources.' + s.bg.source), S.bg && S.bg.mood ? t('bg.moods.' + S.bg.mood) : '', S.bg ? S.bg.credit || photoName(S.bg.id) : '', bgErr].filter(Boolean).join(' · ') || '–';
    const status = [
      item('cloud', t('overview.weather'), fb ? '<span class="dot warn"></span>' : dot('weather'), esc(fb ? t('overview.fallback', { name: providerName(fb.wanted) }) + ' · ' + wxLine : wxLine)),
      item('alert', t('overview.alerts'), al.length ? `<span class="badge ${al[0].level === 'red' ? 'bad' : 'warn'}">${t('overview.nActive', { n: al.length })}</span>` : '', esc(al.length ? `${al[0].levelText} · ${al[0].title} · ${al[0].when}` : t('overview.noAlerts'))),
      item('image', t('overview.bg'), dot('bg'), esc(bgLine)),
      item('cpu', t('overview.render'), dot('render'), esc(st.render.okAt ? t('overview.screensEvery', { n: (st.render.screens || []).length, s: (st.render.ms / 1000).toFixed(1) }) : st.render.err || '…')),
      item('tablet', t('overview.devices'), devs.length ? `<span class="badge">${t('overview.online', { n: devs.filter(d => Date.now() - d.at < 5 * 60e3).length })}</span>` : '',
        devs.length ? devs.slice(0, 4).map(d => esc(`${/iPad/.test(d.ua) ? 'iPad' : /iPhone/.test(d.ua) ? 'iPhone' : t('overview.browser')} · ${d.ip} · ${t('common.' + d.layout)} · ${t('overview.seen', { ago: ago(d.at) })}`)).join('<br>') : esc(t('overview.noDevices'))),
    ].join('');
    const today = w ? `<div class="row" style="gap:14px;flex-wrap:nowrap">
        <div><div style="font-size:34px;font-weight:650;line-height:1">${deg(w.temp)}</div><div class="muted small">${esc(w.label)}${w.feels != null ? ' · ' + t('overview.feels', { t: deg(w.feels) }) : ''}${w.humidity != null ? ' · ' + Math.round(w.humidity) + '%' : ''}</div></div>
        <div class="sp"></div>${w.today ? `<div style="text-align:right"><b style="color:#fbbf24;font-size:18px">${deg(w.today.max)}</b> / <b style="color:#93c5fd;font-size:18px">${deg(w.today.min)}</b>` : '<div style="text-align:right">'}<div class="muted small">${w.sun ? t('overview.sun', w.sun) : ''}</div></div></div>` : `<div class="muted">${esc(st.weather.err || '…')}</div>`;
    const profs = Object.entries(s.profiles);
    const url = screenUrl(ov.screen);
    return topbar(t('overview.title'), esc(`${s.location.name} · ${errs.length ? t('overview.problems') : t('overview.running')}`),
      `<a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener">${icon('ext')}${t('common.openScreen')}</a><button class="btn" data-act="refresh">${icon('refresh')}${t('common.refresh')}</button>`) +
      `<div class="page grid g-main"><div class="grid">
        ${card(t('overview.preview'), `<div class="pvbox viewer"><iframe id="ovFrame" title="preview" src="${esc(screenUrl(ov.screen, ov.layout))}"></iframe></div>`, t('overview.previewHint'),
          (profs.length > 1 ? `<select data-ov="screen">${profs.map(([id, p]) => `<option value="${esc(id)}"${id === ov.screen ? ' selected' : ''}>${esc(p.label)}</option>`).join('')}</select>` : '') + seg('ovLayout', [['landscape', t('common.landscape')], ['portrait', t('common.portrait')]], ov.layout))}
        ${card(t('overview.connect'), `<div class="row" style="gap:20px;align-items:flex-start;flex-wrap:nowrap" id="connect">
            <div class="qr" id="qr"></div>
            <div class="grid" style="gap:10px"><div class="row"><span class="url">${esc(url)}</span><button class="btn sm" data-copy="${esc(url)}">${icon('copy')}${t('common.copy')}</button></div>
            <ol class="steps"><li>${t('overview.step1')}</li><li>${t('overview.step2')}</li><li>${t('overview.step3')}</li></ol></div></div>`)}
      </div><div class="grid">
        ${card(t('overview.status'), `<div class="slist">${status}</div>`)}
        ${card(t('overview.today'), today)}
      </div></div>`;
  }
  const photoName = id => (String(id || '').startsWith('local:') ? t('bg.src.local') + ': ' + id.slice(6) : '');
  const providerName = id => ((S.providers.find(p => p.id === id) || {}).name) || id;

  // ---------------------------------------------------------------- screens
  const CHARTS = ['thermo', 'bars', 'cards', 'line', 'band', 'numbers', 'rings', 'strip', 'rows', 'words', 'highlight', 'bigicon'];
  const FONTS = [['inter', 'Inter'], ['outfit', 'Outfit'], ['lexend', 'Lexend'], ['manrope', 'Manrope'], ['barlow', 'Barlow'], ['dm-sans', 'DM Sans']];
  function vScreens() {
    const sc = D.screens, p = sc.profiles[sc.cur], id = sc.cur;
    const tabs = Object.entries(sc.profiles).map(([k, v]) => [k, esc(v.label)]);
    const animOn = p.anim !== 'off';
    const url = screenUrl(id);
    const left = `<div class="card"><div class="hd">${tabs.length > 1 ? seg('profile', tabs, id) : `<h2>${t('screens.screen')}</h2>`}<div class="r"><button class="btn sm ghost" data-act="newScreen">${icon('plus')}${t('screens.newScreen')}</button></div></div><div class="bd">
      <div class="sec"><div class="kv" style="padding-top:0"><span>${t('screens.name')}</span><input type="text" data-p="label" value="${esc(p.label)}" style="width:100%"><span></span></div>
        <div class="kv"><span>${t('screens.address')}</span><div class="row"><span class="url" style="padding:4px 9px">${esc(url)}</span><button class="btn sm ghost" data-copy="${esc(url)}">${icon('copy')}</button></div>
          ${id !== 'default' ? `<button class="btn sm danger" data-act="delScreen">${icon('trash')}${t('screens.del')}</button>` : '<span></span>'}</div></div>
      <div class="sec"><h3>${t('screens.style')}</h3><p class="desc">${t('screens.styleDesc')}</p>${seg('chart', CHARTS.map(c => [c, t('screens.charts.' + c)]), p.chart)}</div>
      <div class="sec"><h3>${t('screens.anim')}</h3><p class="desc">${t('screens.animDesc')}</p>${seg('anim', ['off', 'meteocons', 'wi', 'line'].map(a => [a, t('screens.anims.' + a)]), p.anim)}</div>
      <div class="sec" style="${animOn ? 'opacity:.5' : ''}"><h3>${t('screens.icons')}</h3><p class="desc">${t('screens.iconsDesc')}</p>${seg('iconStyle', ['line', 'filled', 'duo', 'bold', 'wi'].map(a => [a, t('screens.iconStyles.' + a)]), p.iconStyle)}</div>
      <div class="sec"><h3>${t('screens.font')}</h3>${seg('font', FONTS.map(([k, n]) => [k, n, `font-family:'${n}'`]), p.font)}</div>
      <div class="sec"><h3>${t('screens.contrast')}</h3><p class="desc">${t('screens.contrastDesc')}</p>
        <div class="kv"><span>${t('screens.panel')}</span><input type="range" min="0" max="80" step="5" data-range="panelDark" value="${p.panelDark}"><b data-rv="panelDark">${p.panelDark}%</b></div>
        <div class="kv"><span>${t('screens.photo')}</span><input type="range" min="0" max="60" step="5" data-range="bgDark" value="${p.bgDark}"><b data-rv="bgDark">${p.bgDark}%</b></div></div>
      <div class="sec"><h3>${t('screens.sizes')}</h3><p class="desc">${t('screens.sizesDesc')}</p>
        ${['clock', 'now', 'day', 'icon', 'num'].map(k => `<div class="kv"><span>${t('screens.sz.' + k)}</span><input type="range" min="60" max="150" step="5" data-size="${k}" value="${(p.sizes || {})[k] || 100}"><b data-sv="${k}">${(p.sizes || {})[k] || 100}%</b></div>`).join('')}
        <button class="btn sm ghost" data-act="resetSizes" style="margin-top:6px">${t('screens.sizesReset')}</button></div>
      <div class="sec"><h3>${t('screens.show')}</h3>
        ${opt(t('screens.mAlerts'), t('screens.mAlertsDesc'), toggle('m.alerts', p.modules.alerts))}
        ${opt(t('screens.mDetails'), '', toggle('m.details', p.modules.details))}
        ${opt(t('screens.mCredit'), '', toggle('m.credit', p.modules.credit))}</div>
      <div class="sec"><h3>${t('screens.night')}</h3>
        ${opt(t('screens.nightOn'), t('screens.nightDesc'), toggle('n.enabled', p.night.enabled))}
        <div class="row ${p.night.enabled ? '' : 'hidden'}" style="margin-top:6px"><span class="muted">${t('screens.from')}</span><input type="time" data-night="start" value="${esc(p.night.start)}">
          <span class="muted">${t('screens.to')}</span><input type="time" data-night="end" value="${esc(p.night.end)}"></div>
        <div class="${p.night.enabled ? '' : 'hidden'}">${opt(t('screens.nightTemp'), '', toggle('n.showTemp', p.night.showTemp))}</div></div>
    </div></div>`;
    const right = `<div class="card sticky"><div class="hd"><h2>${t('screens.preview')}</h2><span class="badge warn hidden" data-dirty>${t('screens.notSaved')}</span>
        <div class="r">${seg('scLayout', [['landscape', t('common.landscape')], ['portrait', t('common.portrait')]], sc.layout)}</div></div>
      <div class="bd"><div class="pvbox" id="pvBox"><iframe id="pvFrame" title="preview"></iframe></div><p class="muted small" style="margin:10px 0 0">${t('screens.previewNote')}</p></div></div>`;
    return topbar(t('screens.title'), t('screens.sub'), saveActs()) + `<div class="page grid g-main">${left}${right}</div>`;
  }
  let pvTimer = null;
  function sizePreview() {
    const box = $('#pvBox'), f = $('#pvFrame'); if (!box || !f) return;
    const port = D.screens.layout === 'portrait', W = port ? 768 : 1024, H = port ? 1024 : 768;
    const sc = Math.min(box.clientWidth / W, port ? (innerHeight * 0.62) / H : 9);
    box.style.height = Math.round(H * sc) + 'px';
    f.style.width = W + 'px'; f.style.height = H + 'px';
    f.style.left = Math.round((box.clientWidth - W * sc) / 2) + 'px';
    f.style.transform = `scale(${sc})`;
  }
  function reloadPreview(delay = 350) {
    clearTimeout(pvTimer);
    pvTimer = setTimeout(() => { const f = $('#pvFrame'); if (f) f.src = `/dashboard?layout=${D.screens.layout}&profile=${encodeURIComponent(D.screens.cur)}&draft=1&t=${Date.now()}`; }, delay);
  }

  // ---------------------------------------------------------------- weather
  function resolveAuto(loc) {
    if (same(loc, S.settings.location)) return S.weatherSource.resolved;
    return loc.country === 'TR' ? 'mgm' : loc.country === 'US' ? 'nws' : 'openmeteo';
  }
  function vWeather() {
    const W = D.weather, loc = W.location, src = W.weather.source;
    const effective = src === 'auto' ? resolveAuto(loc) : src;
    const keys = S.settings.weather.keys;
    const fb = S.weatherSource.fallback;
    const where = [loc.admin2, loc.admin1, loc.country ? country(loc.country) : ''].filter(Boolean);
    const meta = [`${(+loc.lat).toFixed(4)}, ${(+loc.lon).toFixed(4)}`, loc.elev != null ? t('weather.elev', { n: loc.elev }) : '', loc.tz || ''].filter(Boolean).join(' · ');
    const locCard = card(t('weather.location'), `<div class="search">${icon('search')}<input type="search" id="geoQ" placeholder="${esc(t('weather.search'))}" autocomplete="off"></div>
        <div id="geoRes"></div>
        <div class="row" style="margin-top:12px">${icon('pin')}<b>${esc(loc.name)}</b>${where.length ? `<span class="muted small">${esc(where.join(', '))}</span>` : ''}<span class="sp"></span>
          <button class="btn sm ghost" data-act="coords">${t('weather.coords')}</button></div>
        <div class="muted small" style="margin:4px 0 0 28px">${esc(meta)}</div>
        <div class="coords hidden" id="coords">
          <div class="field"><label>${t('weather.lat')}</label><input type="text" id="cLat" value="${esc(loc.lat)}"></div>
          <div class="field"><label>${t('weather.lon')}</label><input type="text" id="cLon" value="${esc(loc.lon)}"></div>
          <div class="field"><label>${t('weather.name')}</label><input type="text" id="cName" value="${esc(loc.name)}"></div>
          <button class="btn" data-act="useCoords">${t('weather.use')}</button></div>`);
    const tag = (cls, txt) => `<span class="badge ${cls}">${txt}</span>`;
    const pcard = p => `<button type="button" class="cc${src === p.id ? ' on' : ''}" data-src="${p.id}"><span class="chk"></span><span class="nm">${esc(p.name)}</span>
        <span class="ds">${esc(t('weather.desc.' + p.id))}</span><span class="tags">${p.needsKey ? tag('', icon('key').replace('class="i"', 'class="i" style="width:12px;height:12px"') + t('common.freeKey')) : tag('ok', t('common.free'))}${tag('', t('weather.region.' + p.region))}
        ${p.needsKey && keys[p.id] ? tag('acc', '✓') : ''}</span></button>`;
    const autoCard = `<button type="button" class="cc${src === 'auto' ? ' on' : ''}" data-src="auto"><span class="chk"></span><span class="nm">${t('weather.auto')}</span><span class="ds">${t('weather.autoDesc')}</span>
        <span class="tags">${tag('acc', t('weather.using', { name: providerName(resolveAuto(loc)) }))}</span></button>`;
    const sel = S.providers.find(p => p.id === effective);
    const keyBox = sel && sel.needsKey ? `<div class="field" style="margin-top:4px"><label>${t('weather.key', { name: sel.name })} · <a href="${esc(sel.keyUrl)}" target="_blank" rel="noopener">${t('common.getKey')}</a></label>
        <div class="keyrow"><input type="password" id="wKey" autocomplete="off" placeholder="${esc(keys[sel.id] ? t('common.keySet', { last: keys[sel.id].slice(-4) }) : t('common.keyPlaceholder'))}" value="${esc(W.weather.keys[sel.id] || '')}">
        <button class="btn" data-act="testKey">${t('common.test')}</button></div><div class="testres" id="testRes"></div></div>` : `<div><button class="btn sm" data-act="testKey">${t('common.test')} ${esc(sel ? sel.name : '')}</button><div class="testres" id="testRes"></div></div>`;
    const note = src === 'auto' ? (resolveAuto(loc) === 'openmeteo' ? t('weather.autoNoteOther') : t('weather.autoNote', { country: esc(country(loc.country)), name: esc(providerName(resolveAuto(loc))) })) + ' ' + t('weather.fallbackNote') : t('weather.fallbackNote');
    const srcCard = card(t('weather.source'), `<div class="grid" style="gap:14px"><div class="cards">${autoCard}${S.providers.map(pcard).join('')}</div>${keyBox}
        ${fb && same(loc, S.settings.location) ? `<div class="note warn">${icon('alert')}<div>${esc(t('weather.failing', { name: providerName(fb.wanted), error: fb.error }))}</div></div>` : ''}
        <div class="note">${icon('info')}<div>${note}</div></div></div>`, t('weather.sourceHint'));
    const unitsCard = card(t('weather.units'), `<div class="kv"><span>${t('weather.temp')}</span>${seg('uTemp', [['c', '°C'], ['f', '°F']], W.units.temp)}<span></span></div>
        <div class="kv"><span>${t('weather.wind')}</span>${seg('uWind', ['kmh', 'mph', 'ms', 'kn'].map(u => [u, I18N.t(lang, 'units.' + u)]), W.units.wind)}<span></span></div>
        <div class="kv"><span>${t('weather.clock')}</span>${seg('uClock', [['24h', t('weather.h24')], ['12h', t('weather.h12')]], W.units.clock)}<span></span></div>
        <div class="kv"><span>${t('weather.refresh')}</span><select data-w="refresh">${[5, 10, 15, 30, 60].map(n => `<option value="${n}"${+W.weatherRefreshMin === n ? ' selected' : ''}>${t('weather.minutes', { n })}</option>`).join('')}</select><span></span></div>`);
    const mgmCard = effective === 'mgm' ? card(t('weather.mgm'), `${opt(t('weather.blend'), `<span id="blendDesc">${t('common.loading')}</span>`, toggle('w.blend', W.weather.blend && !W.weather.stationNo))}
        <div class="kv"><span class="muted">${t('weather.station')}</span><select id="mgmStation"><option value="">${t('weather.stationAuto')}</option></select><span></span></div>`, t('weather.mgmHint')) : '';
    return topbar(t('weather.title'), t('weather.sub'), saveActs()) + `<div class="page grid" style="max-width:1080px">${locCard}${srcCard}${mgmCard}${unitsCard}</div>`;
  }
  let geoTimer = null;
  function geoSearch(q, target, onPick) {
    clearTimeout(geoTimer);
    if (q.trim().length < 2) { $(target).innerHTML = ''; return; }
    geoTimer = setTimeout(async () => {
      try {
        const r = await api('/admin/api/geocode?q=' + encodeURIComponent(q) + '&lang=' + lang);
        const el = $(target); if (!el) return;
        el.innerHTML = r.results.length ? `<div class="results">${r.results.map((x, i) => `<button type="button" data-geo="${i}">${icon('pin')}<span><b>${esc(x.name)}</b> <span class="muted">${esc([x.admin2, x.admin1].filter(Boolean).join(', '))}</span></span><span class="muted">${esc(x.country)}</span></button>`).join('')}</div>`
          : `<div class="muted small" style="margin-top:8px">${t('weather.noResults')}</div>`;
        el.onclick = e => { const b = e.target.closest('[data-geo]'); if (!b) return; const x = r.results[+b.dataset.geo]; el.innerHTML = ''; onPick(x); };
      } catch (e) { toast(e.message, true); }
    }, 300);
  }
  const locFromGeo = x => ({ name: [x.name, x.admin2 && x.admin2 !== x.name ? x.admin2 : x.admin1].filter(Boolean).join(', '), lat: x.lat, lon: x.lon, elev: x.elev != null ? Math.round(x.elev) : null,
    country: x.country_code || null, admin1: x.admin1 || null, admin2: x.admin2 || null, tz: x.tz || null });
  const unitsFor = cc => (cc === 'US' ? { temp: 'f', wind: 'mph', clock: '12h' } : cc === 'GB' ? { temp: 'c', wind: 'mph', clock: '24h' } : { temp: 'c', wind: 'kmh', clock: '24h' });

  // ---------------------------------------------------------------- alerts
  function vAlerts() {
    const A = D.alerts, al = S.alerts, as = S.alertSource;
    const list = al.length ? `<div class="alist">${al.map(a => `<div class="alert ${a.level}"><span class="lv"></span><div><b>${esc(a.levelText)} · ${esc(a.title)}</b><div class="m">${esc([a.when, a.area, a.source].filter(Boolean).join(' · '))}</div></div></div>`).join('')}</div>`
      : `<div class="muted">${t('alerts.none')}</div>`;
    const NAMES = { mgm: t('alerts.sMgm'), nws: t('alerts.sNws'), meteoalarm: t('alerts.sMeteoalarm'), provider: t('alerts.sProvider'), off: t('alerts.sOff') };
    const resolved = A.source === 'auto' ? as.resolved : A.source;
    const src = card(t('alerts.source'), `${seg('alSrc', [['auto', t('alerts.sAuto')], ['mgm', NAMES.mgm], ['nws', NAMES.nws], ['meteoalarm', NAMES.meteoalarm], ['provider', NAMES.provider], ['off', NAMES.off]], A.source)}
        ${A.source === 'auto' ? `<p class="muted small" style="margin:10px 0 0">${t('alerts.usingSrc', { name: NAMES[as.resolved] || as.resolved })}</p>` : ''}
        ${resolved === 'provider' ? `<div class="note" style="margin-top:12px">${icon('info')}<div>${t('alerts.providerNote')}</div></div>` : ''}
        <div class="sec" style="margin-top:14px"><h3>${t('alerts.level')}</h3>${seg('alLevel', ['yellow', 'orange', 'red'].map(l => [l, t('alerts.levels.' + l)]), A.minLevel)}</div>
        ${resolved === 'meteoalarm' ? `<div class="sec"><h3>${t('alerts.region')}</h3><p class="desc">${t('alerts.regionDesc')} <span id="regions" class="muted">${t('common.loading')}</span></p>
          <input type="text" id="alRegion" list="regionList" value="${esc(A.region)}" placeholder="${esc(t('alerts.regionPh'))}" style="width:100%"><datalist id="regionList"></datalist></div>` : ''}
        <p class="muted small" style="margin:14px 0 0">${t('alerts.screenNote')}</p>`);
    return topbar(t('alerts.title'), t('alerts.sub'), saveActs()) + `<div class="page grid" style="max-width:1080px">${card(t('alerts.active'), list)}${src}</div>`;
  }

  // ---------------------------------------------------------------- backgrounds
  function vBg() {
    const B = D.bg, s = S.settings.bg, bg = S.bg;
    const cur = card(t('bg.current'), `<div class="curbg">${bg ? `<img src="/bg/current?v=${encodeURIComponent(bg.id)}" alt="">` : '<div class="pvbox" style="aspect-ratio:16/10"></div>'}
        <div class="grid" style="gap:10px;align-content:start"><div class="muted small">${esc(bg ? bg.credit || photoName(bg.id) || bg.id : S.status.bg.err || '–')}</div>
        ${bg && bg.mood ? `<div class="small">${t('bg.mood', { mood: esc(t('bg.moods.' + bg.mood)) })}</div>` : ''}
        <div class="row"><button class="btn" data-act="bgNext">${icon('next')}${t('bg.next')}</button><button class="btn ghost" data-act="bgBlock">${icon('eye-off')}${t('bg.hide')}</button></div>
        ${S.status.bg.err && S.status.bg.errAt > S.status.bg.okAt ? `<div class="note warn">${icon('alert')}<div>${esc(S.status.bg.err)}</div></div>` : ''}</div></div>`);
    const srcs = ['bing', 'weather', 'picsum', 'local'].map(k => `<button type="button" class="cc${B.source === k ? ' on' : ''}" data-bgsrc="${k}"><span class="chk"></span><span class="nm">${t('bg.src.' + k)}</span><span class="ds">${t('bg.srcDesc.' + k)}</span></button>`).join('');
    const KEYURL = { unsplash: 'https://unsplash.com/oauth/applications', pexels: 'https://www.pexels.com/api/' };
    const keyName = B.provider === 'pexels' ? 'Pexels' : 'Unsplash';
    const wx = B.source === 'weather' ? `<div class="sec" style="margin-top:14px"><h3>${t('bg.service')}</h3>${seg('bgProv', [['unsplash', 'Unsplash'], ['pexels', 'Pexels']], B.provider)}
        <div class="field" style="margin-top:12px"><label>${t('weather.key', { name: keyName })} · <a href="${KEYURL[B.provider]}" target="_blank" rel="noopener">${t('common.getKey')}</a></label>
        <input type="password" id="bgKey" autocomplete="off" value="${esc(B.keys[B.provider] || '')}" placeholder="${esc(s.keys[B.provider] ? t('common.keySet', { last: s.keys[B.provider].slice(-4) }) : t('common.keyPlaceholder'))}"></div></div>` : '';
    const every = [15, 30, 60, 180, 360, 720, 1440];
    const src = card(t('bg.source'), `<div class="cards">${srcs}</div>${wx}
        <div class="kv" style="margin-top:14px"><span>${t('bg.every')}</span><select data-bg="every">${every.map(n => `<option value="${n}"${+B.changeMin === n ? ' selected' : ''}>${n < 60 ? t('weather.minutes', { n }) : t('bg.hours', { n: n / 60 })}</option>`).join('')}</select><span></span></div>`);
    const photos = S.photos.length ? `<div class="photos">${S.photos.map(p => `<div class="ph${p.blocked ? ' off' : ''}"><img loading="lazy" src="/admin/photo/${encodeURIComponent(p.name)}" alt="">${p.blocked ? `<span class="badge">${t('bg.hiddenTag')}</span>` : ''}
        <div class="tools">${p.blocked ? `<button class="btn" data-unblock="local:${esc(p.name)}">${t('bg.unhide')}</button>` : ''}<button class="btn danger" data-delphoto="${esc(p.name)}">${icon('trash')}</button></div></div>`).join('')}</div>` : `<p class="muted">${t('bg.noPhotos')}</p>`;
    const mine = card(t('bg.mine'), `<label class="drop" id="drop">${icon('upload')} ${t('bg.drop')}<input type="file" id="upl" accept="image/jpeg,image/png,image/webp" multiple hidden></label><div style="margin-top:14px">${photos}</div>`);
    const blocked = s.blocked.filter(b => !b.id.startsWith('local:'));
    const hidden = blocked.length ? card(t('bg.hidden'), blocked.slice().reverse().map(b => `<div class="opt"><div class="t"><b>${esc(b.credit || b.id)}</b><span>${esc(new Date(b.at).toLocaleDateString(lang))}</span></div><button class="btn sm" data-unblock="${esc(b.id)}">${t('bg.unhide')}</button></div>`).join('')) : '';
    return topbar(t('bg.title'), t('bg.sub'), saveActs()) + `<div class="page grid" style="max-width:1080px">${cur}${src}${mine}${hidden}</div>`;
  }

  // ---------------------------------------------------------------- system
  function vSystem() {
    const hasPw = S.settings.hasPassword;
    const langCard = card(t('system.language'), `<p class="desc muted" style="margin:0 0 12px">${t('system.languageDesc')}</p>${seg('scrLang', Object.entries(I18N.LANGS), D.system.language)}<p class="muted small" style="margin:12px 0 0">${t('system.adminLang')}</p>`);
    const pw = card(t('system.password'), `<div class="row" style="margin-bottom:12px">${icon('lock')}<span>${hasPw ? t('system.hasPassword') : t('system.noPassword')}</span></div>
        <div class="row"><input type="password" id="pw" autocomplete="new-password" placeholder="${esc(t('system.newPassword'))}" style="flex:1;min-width:200px"><button class="btn pri" data-act="setPw">${t('system.setPassword')}</button>${hasPw ? `<button class="btn danger" data-act="rmPw">${t('system.removePassword')}</button>` : ''}</div>
        <p class="muted small" style="margin:12px 0 0">${t('system.passwordNote')}</p>`);
    const diag = card(t('system.diag'), `<h3 style="margin:0 0 8px;font-size:13.5px">${t('system.ipadLog')}</h3><div class="log" id="log">${t('common.loading')}</div>`);
    const about = card(t('system.about'), `<div class="row"><b>${esc(S.app)}</b><span class="muted">${t('system.version', { v: esc(S.version) })}</span>${S.homepage ? `<a href="${esc(S.homepage)}" target="_blank" rel="noopener">${t('system.source')}</a>` : ''}</div>`);
    return topbar(t('system.title'), t('system.sub'), saveActs()) + `<div class="page grid" style="max-width:1080px">${langCard}${pw}${diag}${about}</div>`;
  }

  // ---------------------------------------------------------------- after-render hooks
  const mounts = {
    overview() {
      const box = $('#qr');
      if (box && window.qrcode) { const q = qrcode(0, 'M'); q.addData(screenUrl(D.overview.screen)); q.make(); box.innerHTML = q.createSvgTag({ cellSize: 3, margin: 0, scalable: true }); }
    },
    screens() { sizePreview(); reloadPreview(0); },
    async weather() {
      const q = $('#geoQ');
      if (q) q.addEventListener('input', () => geoSearch(q.value, '#geoRes', x => { D.weather.location = locFromGeo(x); D.weather.units = unitsFor(x.country_code); render(); }));
      if (!$('#mgmStation')) return;
      try {
        const r = await api('/admin/api/mgm/stations');
        const sel = $('#mgmStation'); if (!sel) return;
        sel.innerHTML += r.stations.map(s => `<option value="${s.no}"${D.weather.weather.stationNo === s.no ? ' selected' : ''}>${esc(s.name)} · ${s.km} km · ${s.elev} m${s.temp != null ? ' · ' + deg(s.temp) : ''}</option>`).join('');
        const b = r.blend;
        $('#blendDesc').textContent = b ? t('weather.blendDesc', { a: b.lower.short, ea: b.lower.elev, b: b.upper.short, eb: b.upper.elev, e: r.elev }) : t('weather.blendNone');
      } catch (e) { const d = $('#blendDesc'); if (d) d.textContent = e.message; }
    },
    async alerts() {
      if (!$('#regions')) return;
      try {
        const r = await api('/admin/api/alerts/regions');
        $('#regions').textContent = r.regions.length ? r.regions.slice(0, 12).join(', ') + (r.regions.length > 12 ? '…' : '') : t('common.none');
        $('#regionList').innerHTML = r.regions.map(x => `<option value="${esc(x)}">`).join('');
      } catch (e) { $('#regions').textContent = e.message; }
    },
    bg() {
      const drop = $('#drop'), inp = $('#upl'); if (!drop) return;
      inp.onchange = () => upload([...inp.files]);
      drop.ondragover = e => { e.preventDefault(); drop.classList.add('on'); };
      drop.ondragleave = () => drop.classList.remove('on');
      drop.ondrop = e => { e.preventDefault(); drop.classList.remove('on'); upload([...e.dataTransfer.files]); };
    },
    async system() {
      try {
        const r = await api('/admin/api/log');
        $('#log').textContent = r.lines.length ? r.lines.slice(-40).reverse().map(l => `${l.at.slice(5, 19).replace('T', ' ')}  ${l.ip || ''}  ${l.t || ''}  ${JSON.stringify(Object.fromEntries(Object.entries(l).filter(([k]) => !['at', 'ip', 't', 'ua'].includes(k))))}`).join('\n') : t('system.noLog');
      } catch (e) { $('#log').textContent = e.message; }
    },
  };
  async function upload(files) {
    for (const f of files) {
      try { S = await api('/admin/api/photos?name=' + encodeURIComponent(f.name), { method: 'POST', body: f }); } catch (e) { toast(e.message, true); }
    }
    render();
  }

  // ---------------------------------------------------------------- events
  document.addEventListener('click', async e => {
    const el = e.target.closest('button, a'); if (!el) return;
    const segEl = el.closest('[data-seg]');
    if (segEl && el.dataset.v != null) return onSeg(segEl.dataset.seg, el.dataset.v);
    if (el.dataset.lang) { lang = el.dataset.lang; localStorage.setItem('pw-admin-lang', lang); try { S = await api('/admin/api/state'); } catch (_) {} return render(); }
    if (el.dataset.copy) { try { await navigator.clipboard.writeText(el.dataset.copy); toast(t('common.copied')); } catch (_) { prompt('', el.dataset.copy); } return; }
    if (el.dataset.src) { D.weather.weather.source = el.dataset.src; return rerender(); }
    if (el.dataset.bgsrc) { D.bg.source = el.dataset.bgsrc; return rerender(); }
    if (el.dataset.unblock) { S = await api('/admin/api/bg/unblock', { method: 'POST', body: { id: el.dataset.unblock } }); return render(); }
    if (el.dataset.delphoto) { if (!confirm(t('bg.delConfirm', { name: el.dataset.delphoto }))) return; S = await api('/admin/api/photos/' + encodeURIComponent(el.dataset.delphoto), { method: 'DELETE' }); return render(); }
    const act = el.dataset.act; if (!act) return;
    if (act === 'save') return saveView();
    if (act === 'discard') { resetDrafts(); return render(); }
    if (act === 'refresh') { el.disabled = true; try { S = await api('/admin/api/refresh', { method: 'POST' }); toast(t('common.saved')); } catch (er) { toast(er.message, true); } return render(); }
    if (act === 'newScreen') {
      const name = prompt(t('screens.newName')); if (!name) return;
      let id = name.toLocaleLowerCase('en').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'screen';
      while (D.screens.profiles[id]) id += '-2';
      D.screens.profiles[id] = { ...clone(D.screens.profiles[D.screens.cur]), label: name };
      D.screens.cur = id; return render();
    }
    if (act === 'delScreen') {
      const p = D.screens.profiles[D.screens.cur]; if (!confirm(t('screens.delConfirm', { name: p.label }))) return;
      delete D.screens.profiles[D.screens.cur]; D.screens.cur = 'default'; return render();
    }
    if (act === 'resetSizes') { D.screens.profiles[D.screens.cur].sizes = { clock: 100, now: 100, day: 100, icon: 100, num: 100 }; return rerender(); }
    if (act === 'coords') return $('#coords').classList.toggle('hidden');
    if (act === 'useCoords') {
      const lat = parseFloat($('#cLat').value), lon = parseFloat($('#cLon').value);
      if (!isFinite(lat) || !isFinite(lon)) return toast('?', true);
      D.weather.location = { name: $('#cName').value || `${lat}, ${lon}`, lat, lon, elev: null, country: null, admin1: null, admin2: null, tz: null };
      return render();
    }
    if (act === 'testKey') {
      const W = D.weather, src = W.weather.source === 'auto' ? resolveAuto(W.location) : W.weather.source;
      const res = $('#testRes'); res.className = 'testres'; res.textContent = t('common.loading');
      try {
        const r = await api('/admin/api/weather/test', { method: 'POST', body: { source: src, key: W.weather.keys[src] || '' } });
        res.className = 'testres ' + (r.ok ? 'ok' : 'bad');
        res.textContent = r.ok ? t('weather.testOk', { temp: deg(r.temp), days: r.days }) : t('weather.testFail', { error: r.error });
      } catch (er) { res.className = 'testres bad'; res.textContent = er.message; }
      return;
    }
    if (act === 'bgNext' || act === 'bgBlock') { el.disabled = true; S = await api(act === 'bgNext' ? '/admin/api/bg/next' : '/admin/api/bg/block', { method: 'POST' }); return render(); }
    if (act === 'setPw' || act === 'rmPw') {
      try { S = await api('/admin/api/password', { method: 'POST', body: { password: act === 'setPw' ? $('#pw').value : '' } }); toast(t('common.saved')); render(); }
      catch (er) { toast(er.message, true); }
    }
  });

  function rerender() { const y = scrollY; render(); scrollTo(0, y); }
  function onSeg(name, v) {
    const p = D.screens && D.screens.profiles[D.screens.cur];
    switch (name) {
      case 'profile': D.screens.cur = v; return rerender();
      case 'scLayout': D.screens.layout = v; return rerender();
      case 'chart': case 'anim': case 'iconStyle': case 'font': p[name] = v; break;
      case 'ovLayout': D.overview.layout = v; return rerender();
      case 'uTemp': D.weather.units.temp = v; break;
      case 'uWind': D.weather.units.wind = v; break;
      case 'uClock': D.weather.units.clock = v; break;
      case 'alSrc': D.alerts.source = v; return rerender();
      case 'alLevel': D.alerts.minLevel = v; break;
      case 'bgProv': D.bg.provider = v; return rerender();
      case 'scrLang': D.system.language = v; break;
    }
    document.querySelectorAll(`[data-seg="${name}"] button`).forEach(b => b.classList.toggle('on', b.dataset.v === v));
    if (view === 'screens') { if (name === 'anim') rerender(); else reloadPreview(); }
    markDirty();
  }

  document.addEventListener('input', e => {
    const el = e.target;
    const p = D.screens && D.screens.profiles[D.screens.cur];
    if (el.dataset.range) {
      p[el.dataset.range] = +el.value;
      const rv = document.querySelector(`[data-rv="${el.dataset.range}"]`); if (rv) rv.textContent = el.value + '%';
      try { $('#pvFrame').contentWindow.__setDark(p.panelDark, p.bgDark); } catch (_) { reloadPreview(); }
    } else if (el.dataset.size) {
      p.sizes = { ...(p.sizes || {}), [el.dataset.size]: +el.value };
      const sv = document.querySelector(`[data-sv="${el.dataset.size}"]`); if (sv) sv.textContent = el.value + '%';
      reloadPreview(250);
    } else if (el.dataset.p === 'label') { p.label = el.value; }
    else if (el.id === 'wKey') { const W = D.weather; W.weather.keys[W.weather.source === 'auto' ? resolveAuto(W.location) : W.weather.source] = el.value.trim(); }
    else if (el.id === 'bgKey') { D.bg.keys[D.bg.provider] = el.value.trim(); }
    else if (el.id === 'alRegion') { D.alerts.region = el.value; }
    markDirty();
  });
  document.addEventListener('change', e => {
    const el = e.target;
    const p = D.screens && D.screens.profiles[D.screens.cur];
    if (el.dataset.tg) {
      const [grp, k] = el.dataset.tg.split('.');
      if (grp === 'm') p.modules[k] = el.checked;
      else if (grp === 'n') { p.night[k] = el.checked; if (k === 'enabled') return rerender(); }
      else if (grp === 'w') { D.weather.weather.blend = el.checked; if (el.checked) D.weather.weather.stationNo = null; const s = $('#mgmStation'); if (s && el.checked) s.value = ''; }
      if (view === 'screens') reloadPreview();
    } else if (el.dataset.night) { p.night[el.dataset.night] = el.value; reloadPreview(); }
    else if (el.id === 'mgmStation') { D.weather.weather.stationNo = el.value ? +el.value : null; if (el.value) D.weather.weather.blend = false; const tg = document.querySelector('[data-tg="w.blend"]'); if (tg) tg.checked = !el.value && D.weather.weather.blend; }
    else if (el.dataset.w === 'refresh') D.weather.weatherRefreshMin = +el.value;
    else if (el.dataset.bg === 'every') D.bg.changeMin = +el.value;
    else if (el.dataset.ov === 'screen') { D.overview.screen = el.value; return rerender(); }
    markDirty();
  });

  async function saveView() {
    const v = view;
    if (v === 'screens') return save({ profiles: D.screens.profiles });
    if (v === 'weather') {
      const W = D.weather, keys = Object.fromEntries(Object.entries(W.weather.keys).filter(([, k]) => k));
      const body = { units: W.units, weatherRefreshMin: W.weatherRefreshMin, weather: { source: W.weather.source, stationNo: W.weather.stationNo, blend: W.weather.blend, keys } };
      if (!same(W.location, S.settings.location)) body.location = W.location;
      return save(body);
    }
    if (v === 'alerts') return save({ alerts: D.alerts });
    if (v === 'bg') { const keys = Object.fromEntries(Object.entries(D.bg.keys).filter(([, k]) => k)); return save({ bg: { source: D.bg.source, provider: D.bg.provider, changeMin: D.bg.changeMin, keys } }); }
    if (v === 'system') return save({ language: D.system.language });
  }

  // ---------------------------------------------------------------- first-run setup
  let wiz = null;
  function renderSetup() {
    if (S.settings.setupDone && !wiz) { $('#modal').innerHTML = ''; return; }
    if (!wiz) wiz = { step: 0, language: lang, location: null };
    const steps = `<div class="steps">${[0, 1, 2].map(i => `<i class="${i <= wiz.step ? 'on' : ''}"></i>`).join('')}</div>`;
    let body = '';
    if (wiz.step === 0) body = `<h2>${t('setup.title')}</h2><p class="lead">${t('setup.lead')}</p><div class="sec"><h3>${t('setup.language')}</h3>
        <div class="langs">${Object.entries(I18N.LANGS).map(([k, n]) => `<button type="button" class="cc${wiz.language === k ? ' on' : ''}" data-wlang="${k}"><span class="chk"></span><span class="nm">${n}</span></button>`).join('')}</div></div>
        <div class="foot"><button class="btn pri" data-wiz="next">${t('common.next')}</button></div>`;
    else if (wiz.step === 1) body = `<h2>${t('setup.where')}</h2><p class="lead">${t('setup.whereDesc')}</p>
        <div class="search">${icon('search')}<input type="search" id="wizQ" placeholder="${esc(t('weather.search'))}" autocomplete="off"></div><div id="wizRes"></div>
        ${wiz.location ? `<div class="row" style="margin-top:12px">${icon('pin')}<b>${esc(wiz.location.name)}</b><span class="muted small">${esc(country(wiz.location.country || ''))}</span></div>` : ''}
        <div class="foot"><button class="btn ghost" data-wiz="back">${t('common.back')}</button><button class="btn pri" data-wiz="next"${wiz.location ? '' : ' disabled'}>${t('common.next')}</button></div>`;
    else {
      const cc = wiz.location.country, src = cc === 'TR' ? 'mgm' : cc === 'US' ? 'nws' : 'openmeteo';
      const u = wiz.units || (wiz.units = unitsFor(cc));
      body = `<h2>${t('setup.ready')}</h2><p class="lead">${t('setup.readyDesc', { name: esc(providerName(src)) })}</p>
        <div class="sec"><h3>${t('setup.units')}</h3><div class="kv"><span>${t('weather.temp')}</span>${seg('wzTemp', [['c', '°C'], ['f', '°F']], u.temp)}<span></span></div>
        <div class="kv"><span>${t('weather.clock')}</span>${seg('wzClock', [['24h', t('weather.h24')], ['12h', t('weather.h12')]], u.clock)}<span></span></div></div>
        <div class="foot"><button class="btn ghost" data-wiz="back">${t('common.back')}</button><button class="btn pri" data-wiz="finish">${t('setup.start')}</button></div>`;
    }
    $('#modal').innerHTML = `<div class="modal"><div class="wiz">${steps}${body}</div></div>`;
    const q = $('#wizQ'); if (q) { q.focus(); q.addEventListener('input', () => geoSearch(q.value, '#wizRes', x => { wiz.location = locFromGeo(x); wiz.units = null; renderSetup(); })); }
  }
  $('#modal').addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.wlang) { wiz.language = lang = b.dataset.wlang; localStorage.setItem('pw-admin-lang', lang); renderNav(); return renderSetup(); }
    const sg = b.closest('[data-seg]');
    if (sg && b.dataset.v) { const k = sg.dataset.seg === 'wzTemp' ? 'temp' : 'clock'; wiz.units[k] = b.dataset.v; if (k === 'temp') wiz.units.wind = b.dataset.v === 'f' ? 'mph' : 'kmh'; return renderSetup(); }
    if (b.dataset.wiz === 'next') { wiz.step++; return renderSetup(); }
    if (b.dataset.wiz === 'back') { wiz.step--; return renderSetup(); }
    if (b.dataset.wiz === 'finish') {
      b.disabled = true;
      const body = { language: wiz.language, location: wiz.location, units: wiz.units, weather: { source: 'auto' }, setupDone: true };
      const dp = S.settings.profiles.default;
      if (dp && ['Default', 'Varsayılan'].includes(dp.label)) body.profiles = { ...S.settings.profiles, default: { ...dp, label: wiz.language === 'tr' ? 'Varsayılan' : 'Default' } };
      wiz = null;
      await save(body);
    }
  });

  // ---------------------------------------------------------------- start
  addEventListener('hashchange', () => { view = location.hash.slice(1) || 'overview'; render(); scrollTo(0, 0); });
  addEventListener('resize', () => { if (view === 'screens') sizePreview(); });
  async function load() {
    lang = localStorage.getItem('pw-admin-lang');
    S = await api('/admin/api/state');
    if (!lang) {
      lang = S.settings.setupDone ? S.settings.language : ((navigator.language || '').startsWith('tr') ? 'tr' : 'en');
      if (!window.ADMIN_I18N[lang]) lang = 'en';
      S = await api('/admin/api/state');   // again, now with texts in the admin page's language
    }
    if (!window.ADMIN_I18N[lang]) lang = 'en';
    resetDrafts();
    render();
  }
  // refresh the status every 20 s; only the overview re-renders (other views keep their form state)
  setInterval(async () => {
    try {
      const fresh = await api('/admin/api/state');
      const before = S; S = fresh;
      if (view === 'overview' && !document.querySelector('#main input:focus, #main select:focus')) {
        const f = $('#ovFrame'); if (f) f.remove(); render(); const g = $('#ovFrame'); if (g && f) g.replaceWith(f);
      } else renderNav();
      if (!before.settings.setupDone && fresh.settings.setupDone) render();
    } catch (_) {}
  }, 20000);
  load().catch(e => { $('#main').innerHTML = `<div class="page"><div class="note warn">${esc(e.message)}</div></div>`; });
})();
