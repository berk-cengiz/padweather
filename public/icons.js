// Weather icons (inline SVG, no dependencies) — 4 still styles:
//   line   : thin line (default)
//   filled : dolgulu, renkli
//   duo    : two-tone (line + translucent fill)
//   bold   : bold, single colour
//   wi     : Weather Icons (Erik Flowers, SIL OFL 1.1) — wi-icons.js gerekir
// WX.icon(wmoCode, isDay, style) → <svg>…</svg>
(function () {
  function kind(code) {
    if (code === 0) return 'clear';
    if (code === 1 || code === 2) return 'partly';
    if (code === 3) return 'cloudy';
    if (code === 45 || code === 48) return 'fog';
    if (code >= 51 && code <= 55) return 'drizzle';
    if (code === 56 || code === 57 || code === 66 || code === 67) return 'sleet';
    if ((code >= 61 && code <= 65) || (code >= 80 && code <= 82)) return 'rain';
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
    if (code >= 95) return 'thunder';
    return 'cloudy';
  }

  // ---------------------------------------------------------------- line families (24×24)
  var CF = 'M7.5 18.5h9a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.4A3.4 3.4 0 0 0 7.5 18.5z';
  var CH = 'M7.5 14.5h9a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.4A3.4 3.4 0 0 0 7.5 14.5z';
  var CG = 'M7.5 13.5h9a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.4A3.4 3.4 0 0 0 7.5 13.5z';
  var CS = 'M10 20.5h7.5a3.2 3.2 0 0 0 .3-6.4 4.4 4.4 0 0 0-8.5 1.1A2.7 2.7 0 0 0 10 20.5z';

  var LINE_STYLES = {
    line: { sw: 1.3, mono: false },
    duo: { sw: 1.4, mono: false, fc: 'rgba(143,208,255,.32)', fs: 'rgba(255,214,110,.75)', fm: 'rgba(230,227,245,.45)' },
    bold: { sw: 2.1, mono: true },
  };

  function lineIcon(k, day, o) {
    var SUN = o.mono ? '#fff' : '#ffc94a', MOON = o.mono ? '#fff' : '#e6e3f5';
    var RAIN = o.mono ? '#fff' : '#8fd0ff', BOLT = o.mono ? '#fff' : '#ffd43b';
    var fc = o.fc ? ' fill="' + o.fc + '"' : '', fs = o.fs ? ' fill="' + o.fs + '"' : '', fm = o.fm ? ' fill="' + o.fm + '"' : '';
    var cl = function (d) { return '<path d="' + d + '"' + fc + '/>'; };
    var r = (0.6 + o.sw * 0.25).toFixed(2);
    var sunS = '<circle cx="8.5" cy="8.5" r="3" stroke="' + SUN + '"' + fs + '/><path d="M8.5 2.6v1.2M2.6 8.5h1.2M4.3 4.3l.9.9M12.7 4.3l-.9.9" stroke="' + SUN + '"/>';
    var moonS = '<path d="M9 3.5a4.6 4.6 0 0 0 5.6 6.2A5 5 0 1 1 9 3.5z" stroke="' + MOON + '"' + fm + '/>';
    var sunB = '<circle cx="12" cy="12" r="4.2" stroke="' + SUN + '"' + fs + '/><path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" stroke="' + SUN + '"/>';
    var moonB = '<path d="M14.5 3.5a7.5 7.5 0 1 0 6 11.6A6.2 6.2 0 0 1 14.5 3.5z" stroke="' + MOON + '"' + fm + '/>';
    var rain = '<path d="M9 17.5l-1 2.5M13 17.5l-1 2.5M17 17.5l-1 2.5" stroke="' + RAIN + '"/>';
    var drizzle = '<path d="M9.5 17.5l-.6 1.6M13 17.5l-.6 1.6M16.5 17.5l-.6 1.6" stroke="' + RAIN + '"/>';
    var sleet = '<path d="M9 17.5l-1 2.5M13 17.5l-1 2.5" stroke="' + RAIN + '"/><circle cx="16.5" cy="19" r="' + r + '" fill="#fff" stroke="none"/>';
    var snow = '<g fill="#fff" stroke="none"><circle cx="9" cy="18" r="' + r + '"/><circle cx="12.5" cy="20.5" r="' + r + '"/><circle cx="16" cy="18" r="' + r + '"/></g>';
    var fog = '<path d="M5 17h14M7 20.5h10"/>';
    var bolt = '<path d="M12.5 15l-2.5 4h3l-1.5 3.5" stroke="' + BOLT + '"/>';
    var body = {
      clear: day ? sunB : moonB, partly: (day ? sunS : moonS) + cl(CS), cloudy: cl(CF), fog: cl(CG) + fog,
      drizzle: cl(CH) + drizzle, rain: cl(CH) + rain, sleet: cl(CH) + sleet, snow: cl(CH) + snow, thunder: cl(CH) + bolt,
    }[k];
    return '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="' + o.sw + '" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">' + body + '</svg>';
  }

  // ---------------------------------------------------------------- dolgulu (64×64)
  var F = { SUN: '#FFC94A', MOON: '#E9E7F5', CL: '#F3F6FA', CLD: '#B9C3D0', RAIN: '#6EC1FF', BOLT: '#FFD43B' };
  function fSun(cx, cy, r) {
    var rays = '';
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4;
      rays += '<line x1="' + (cx + Math.cos(a) * (r + 4)).toFixed(1) + '" y1="' + (cy + Math.sin(a) * (r + 4)).toFixed(1) +
        '" x2="' + (cx + Math.cos(a) * (r + 9)).toFixed(1) + '" y2="' + (cy + Math.sin(a) * (r + 9)).toFixed(1) + '"/>';
    }
    return '<g stroke="' + F.SUN + '" stroke-width="3.2" stroke-linecap="round">' + rays + '</g><circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="' + F.SUN + '"/>';
  }
  function fMoon(cx, cy, r) {
    return '<path fill="' + F.MOON + '" d="M' + (cx + r * .35) + ' ' + (cy - r) + 'A' + r + ' ' + r + ' 0 1 0 ' + (cx + r) + ' ' + (cy + r * .35) +
      'A' + (r * .8) + ' ' + (r * .8) + ' 0 0 1 ' + (cx + r * .35) + ' ' + (cy - r) + 'Z"/>';
  }
  function fCloud(dx, dy, s, f) {
    return '<g transform="translate(' + dx + ' ' + dy + ') scale(' + s + ')" fill="' + (f || F.CL) + '"><circle cx="22" cy="36" r="9"/><circle cx="35" cy="29" r="13"/><circle cx="47" cy="37" r="8"/><rect x="13" y="33" width="42" height="12" rx="6"/></g>';
  }
  function fDrops(xs, w) {
    var s = '<g stroke="' + F.RAIN + '" stroke-width="' + (w || 3) + '" stroke-linecap="round">';
    for (var i = 0; i < xs.length; i++) s += '<line x1="' + xs[i] + '" y1="50" x2="' + (xs[i] - 3) + '" y2="58"/>';
    return s + '</g>';
  }
  var fFlakes = '<g fill="#fff"><circle cx="22" cy="52" r="2.8"/><circle cx="33" cy="57" r="2.8"/><circle cx="44" cy="52" r="2.8"/><circle cx="28" cy="61" r="2.8"/><circle cx="39" cy="62" r="2.8"/></g>';
  function filledIcon(k, day) {
    var body = {
      clear: day ? fSun(32, 32, 13) : fMoon(30, 34, 18),
      partly: (day ? fSun(23, 22, 10) : fMoon(22, 22, 11)) + fCloud(6, 6, .9),
      cloudy: fCloud(-6, 0, .78, F.CLD) + fCloud(2, 4, .95),
      fog: fCloud(0, -6, 1) + '<g stroke="#DDE3EA" stroke-width="3.2" stroke-linecap="round"><line x1="12" y1="50" x2="52" y2="50"/><line x1="16" y1="57" x2="48" y2="57"/></g>',
      drizzle: fCloud(0, -6, 1, '#E3E9F1') + fDrops([24, 36], 2.4),
      rain: fCloud(0, -6, 1, '#E3E9F1') + fDrops([22, 33, 44]),
      sleet: fCloud(0, -6, 1, '#E3E9F1') + fDrops([24, 36]) + '<circle cx="46" cy="55" r="2.8" fill="#fff"/>',
      snow: fCloud(0, -8, 1) + fFlakes,
      thunder: fCloud(0, -8, 1, '#C9D2DE') + '<path fill="' + F.BOLT + '" d="M34 44 L26 56 H33 L29 64 L41 50 H34 L38 44 Z"/>',
    }[k];
    return '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' + body + '</svg>';
  }

  // ---------------------------------------------------------------- Weather Icons (Erik Flowers, SIL OFL 1.1)
  var WI_MAP = {
    clear: ['day-sunny', 'night-clear'], partly: ['day-cloudy', 'night-alt-cloudy'], cloudy: ['cloudy', 'cloudy'],
    fog: ['fog', 'fog'], drizzle: ['sprinkle', 'sprinkle'], rain: ['rain', 'rain'], sleet: ['rain-mix', 'rain-mix'],
    snow: ['snow', 'snow'], thunder: ['thunderstorm', 'thunderstorm'],
  };
  function wiIcon(k, day) {
    var name = WI_MAP[k][day ? 0 : 1];
    var d = window.WI_PATHS && window.WI_PATHS[name];
    if (!d) return lineIcon(k, day, LINE_STYLES.line);
    return '<svg viewBox="1 1 28 28" xmlns="http://www.w3.org/2000/svg"><path fill="#fff" d="' + d + '"/></svg>';
  }

  function icon(code, isDay, style) {
    var day = isDay !== 0 && isDay !== false;
    var k = kind(code);
    if (style === 'filled') return filledIcon(k, day);
    if (style === 'wi') return wiIcon(k, day);
    return lineIcon(k, day, LINE_STYLES[style] || LINE_STYLES.line);
  }

  // ---------------------------------------------------------------- ANIMATED ICONS
  // Drawn on top of the image by the iPad. Animations use SMIL (inside the SVG) for old Safari (iOS 5/9).
  var uid = 0;
  var anim = function (attr, vals, dur, begin, extra) {
    return '<animate' + (attr === 'transform' ? 'Transform attributeName="transform" type="' + extra + '"' : ' attributeName="' + attr + '"') +
      ' values="' + vals + '" dur="' + dur + 's"' + (begin ? ' begin="' + begin + 's"' : '') + ' repeatCount="indefinite"/>';
  };
  // Our own thin-line set, animated part by part
  function lineAnimIcon(k, day) {
    var SUN = '#ffc94a', MOON = '#e6e3f5', RAIN = '#8fd0ff', BOLT = '#ffd43b';
    var drift = function (d) { return '<g><path d="' + d + '"/>' + anim('transform', '0 0;0.7 0;0 0;-0.7 0;0 0', 8, 0, 'translate') + '</g>'; };
    var spin = function (cx, cy, inner, dur) { return '<g>' + inner + anim('transform', '0 ' + cx + ' ' + cy + ';360 ' + cx + ' ' + cy, dur, 0, 'rotate') + '</g>'; };
    var sunB = '<circle cx="12" cy="12" r="4.2" stroke="' + SUN + '"/>' + spin(12, 12, '<path d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" stroke="' + SUN + '"/>', 24);
    var sunS = '<circle cx="8.5" cy="8.5" r="3" stroke="' + SUN + '"/>' + spin(8.5, 8.5, '<path d="M8.5 2.6v1.2M2.6 8.5h1.2M4.3 4.3l.9.9M12.7 4.3l-.9.9M8.5 13.2v1.2M12.7 12.7l-.9-.9" stroke="' + SUN + '"/>', 20);
    var bob = function (inner) { return '<g>' + inner + anim('transform', '0 0;0 -0.6;0 0', 6, 0, 'translate') + '</g>'; };
    var moonB = bob('<path d="M14.5 3.5a7.5 7.5 0 1 0 6 11.6A6.2 6.2 0 0 1 14.5 3.5z" stroke="' + MOON + '"/>');
    var moonS = bob('<path d="M9 3.5a4.6 4.6 0 0 0 5.6 6.2A5 5 0 1 1 9 3.5z" stroke="' + MOON + '"/>');
    var fall = function (d, color, dur, begin, dist) {
      return '<g><path d="' + d + '" stroke="' + color + '"/>' + anim('transform', '0.6 -2;-0.6 ' + dist, dur, begin, 'translate') + anim('opacity', '0;1;1;0', dur, begin) + '</g>';
    };
    var flake = function (cx, cy, dur, begin) {
      return '<g><circle cx="' + cx + '" cy="' + cy + '" r="0.95" fill="#fff" stroke="none"/>' + anim('transform', '0 -2;0.8 0.5;-0.4 3', dur, begin, 'translate') + anim('opacity', '0;1;1;0', dur, begin) + '</g>';
    };
    var rain = fall('M9 16.5l-.8 2', RAIN, 0.9, -0.1, 3) + fall('M13 16.5l-.8 2', RAIN, 0.9, -0.55, 3) + fall('M17 16.5l-.8 2', RAIN, 0.9, -0.3, 3);
    var drizzle = fall('M9.5 16.5l-.5 1.3', RAIN, 1.6, -0.2, 2.5) + fall('M13 16.5l-.5 1.3', RAIN, 1.6, -1.0, 2.5) + fall('M16.5 16.5l-.5 1.3', RAIN, 1.6, -0.6, 2.5);
    var sleet = fall('M9 16.5l-.8 2', RAIN, 1.0, -0.2, 3) + fall('M13 16.5l-.8 2', RAIN, 1.0, -0.7, 3) + flake(16.5, 17.5, 2.2, -0.8);
    var snow = flake(9, 17, 2.4, -0.2) + flake(12.5, 18, 2.4, -1.4) + flake(16, 17, 2.4, -0.8);
    var fog = '<g><path d="M5 17h14"/>' + anim('transform', '-1 0;1 0;-1 0', 5, 0, 'translate') + '</g><g><path d="M7 20.5h10"/>' + anim('transform', '1 0;-1 0;1 0', 5, 0, 'translate') + '</g>';
    var bolt = '<g><path d="M12.5 15l-2.5 4h3l-1.5 3.5" stroke="' + BOLT + '"/>' + anim('opacity', '1;1;0.1;1;0.1;1;1;1', 2.5) + '</g>';
    var body = {
      clear: day ? sunB : moonB, partly: (day ? sunS : moonS) + drift(CS), cloudy: drift(CF), fog: drift(CG) + fog,
      drizzle: drift(CH) + drizzle, rain: drift(CH) + rain, sleet: drift(CH) + sleet, snow: drift(CH) + snow, thunder: drift(CH) + bolt,
    }[k];
    return '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">' + body + '</svg>';
  }

  // Meteocons (Bas Milius, MIT) — with their own animations
  var MC_MAP = {
    clear: ['clear-day', 'clear-night'], partly: ['partly-cloudy-day', 'partly-cloudy-night'], cloudy: ['cloudy', 'cloudy'],
    fog: ['fog', 'fog'], drizzle: ['drizzle', 'drizzle'], rain: ['rain', 'rain'], sleet: ['sleet', 'sleet'],
    snow: ['snow', 'snow'], thunder: ['thunderstorms-rain', 'thunderstorms-rain'],
  };
  function meteoconIcon(k, day) {
    var svg = window.METEOCONS && window.METEOCONS[MC_MAP[k][day ? 0 : 1]];
    if (!svg) return lineAnimIcon(k, day);
    // unique ids, so several icons can live on one page
    var suf = 'm' + (++uid);
    svg = svg.replace('viewBox="0 0 64 64"', 'viewBox="6 6 52 52"'); // trim the padding so it matches the other sets
    // horizontal drift of clouds/fog lines is removed (rain, snow, sun and lightning keep moving),
    // so the shadow baked into the image stays exactly under the cloud
    svg = svg.replace(/<animateTransform[^>]*type="translate"[^>]*values="-?[\d.]+ 0; ?-?[\d.]+ 0; ?-?[\d.]+ 0"[^>]*\/>/g, '')
             .replace(/<animateTransform[^>]*values="-?[\d.]+ 0; ?-?[\d.]+ 0; ?-?[\d.]+ 0"[^>]*type="translate"[^>]*\/>/g, '');
    return svg.replace(/id="([^"]+)"/g, 'id="$1' + suf + '"').replace(/url\(#([^)]+)\)/g, 'url(#$1' + suf + ')').replace(/href="#([^"]+)"/g, 'href="#$1' + suf + '"');
  }

  // anim: 'wi' | 'line' | 'meteocons'  →  { html, cls }  (cls: CSS animation applied on the iPad)
  function animIcon(code, isDay, animStyle) {
    var day = isDay !== 0 && isDay !== false;
    var k = kind(code);
    if (animStyle === 'line') return { html: lineAnimIcon(k, day), cls: '' };
    if (animStyle === 'meteocons') return { html: meteoconIcon(k, day), cls: '' };
    return { html: wiIcon(k, day), cls: (k === 'clear' && day) ? 'spin' : 'bob' };
  }

  // condition texts live in i18n.js (WX.label is kept for older callers)
  var LABEL = (typeof I18N !== 'undefined' && I18N.S.en.wmo) || {};

  window.WX = { icon: icon, animIcon: animIcon, kind: kind, label: function (c) { return LABEL[c] || '—'; }, styles: ['line', 'filled', 'duo', 'bold', 'wi'] };
})();
