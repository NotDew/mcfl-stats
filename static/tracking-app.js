(function () {
  var D = JSON.parse(document.getElementById('tk-data').textContent);
  var ROOT = window.TK_ROOT || '';
  var G = D.game;
  var TEAM = { home: G.home, away: G.away };
  var P = {};
  D.players.forEach(function (p) { P[p.id] = p; });
  var PLAYS = D.plays;
  var app = document.getElementById('tk-app');
  var PERIOD = (G.rules && G.rules.period) || 240;

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function nm(id) { return id ? (P[id] ? P[id].name : id.slice(0, 8)) : ''; }
  function side(id) { return P[id] ? P[id].team : 'home'; }
  function col(s) { return TEAM[s] ? TEAM[s].color : '#888'; }
  function pcol(id) { return col(side(id)); }
  function plink(id) {
    if (!id) return '<span class="faint">-</span>';
    var p = P[id];
    var n = esc(nm(id));
    var inner = p && p.url ? '<a href="' + ROOT + esc(p.url) + '">' + n + '</a>' : n;
    return '<span class="tk-name"><span class="tk-chip" style="--c:' + pcol(id) + '"></span>' + inner + '</span>';
  }
  function clock(sec) { sec = Math.max(0, Math.round(sec || 0)); return Math.floor(sec / 60) + ':' + ('0' + (sec % 60)).slice(-2); }
  function qname(q) { return q > (G.rules.periods || 4) ? 'OT' : 'Q' + q; }
  function f1(v) { return v == null || isNaN(v) ? '-' : (Math.round(v * 10) / 10).toFixed(1); }
  function f2(v) { return v == null || isNaN(v) ? '-' : (Math.round(v * 100) / 100).toFixed(2); }
  function n0(v) { return v == null ? 0 : v; }
  function pct(a, b) { return b ? Math.round(a / b * 1000) / 10 + '%' : '-'; }
  function ord(n) { return n + (['th', 'st', 'nd', 'rd'][n] || 'th'); }
  function ddText(r) {
    if (r.phase === 'KICKOFF') return 'Kickoff';
    if (r.phase === 'PAT_ONE') return 'Extra point';
    if (r.phase === 'PAT_TWO') return 'Two-point try';
    if (r.phase === 'FIELD_GOAL') return 'Field goal';
    return ord(r.down) + ' & ' + (r.goal ? 'Goal' : r.togo);
  }
  function gsec(q, c) { return (q - 1) * PERIOD + (PERIOD - c); }
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function resCls(r) { return r === 'TD' ? 'td' : r === 'COMPLETE' ? 'c' : r === 'INTERCEPTED' ? 'x' : 'i'; }
  function resText(r) { return r === 'TD' ? 'TD' : r === 'COMPLETE' ? 'Complete' : r === 'INTERCEPTED' ? 'Interception' : 'Incomplete'; }
  function box(id) { return D.box[id] || {}; }
  function teamPlayers(s) { return D.players.filter(function (p) { return p.team === s; }); }
  function sides() { return ['away', 'home']; }

  var meta = document.getElementById('tk-meta');
  var when = G.when ? new Date(G.when) : null;
  var q = G.quality || {};
  meta.innerHTML = [
    when && !isNaN(when) ? '<span>' + esc(when.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })) + '</span>' : '',
    '<span>Field <b>' + esc(G.field || '-') + '</b></span>',
    '<span><b>' + q.plays + '</b> plays tracked</span>',
    '<span><b>' + Number(q.samples || 0).toLocaleString() + '</b> position samples</span>',
    '<span><b>' + D.players.length + '</b> players</span>',
    '<span>Game ' + esc(G.id) + '</span>'
  ].join('');

  var panes = {};
  var built = {};
  var tabs = document.querySelectorAll('#tk-tabs .pill-tab');
  var builders = {};

  function show(name, opts) {
    tabs.forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-tab') === name); });
    Object.keys(panes).forEach(function (k) { panes[k].hidden = k !== name; });
    if (!panes[name]) {
      panes[name] = el('section', 'tk-pane');
      app.appendChild(panes[name]);
    }
    panes[name].hidden = false;
    if (!built[name]) { built[name] = true; builders[name](panes[name]); }
    if (name === 'replay' && opts && opts.play != null) Replay.select(opts.play, true);
    if (name === 'replay') Replay.resize();
    var h = '#' + name + (name === 'replay' && Replay.cur != null ? '/' + Replay.cur : '');
    if (location.hash !== h) history.replaceState(null, '', h);
  }
  tabs.forEach(function (t) { t.addEventListener('click', function () { show(t.getAttribute('data-tab')); }); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-play]');
    if (b && !b.closest('.tk-plist')) {
      e.preventDefault();
      show('replay', { play: +b.getAttribute('data-play') });
      window.scrollTo({ top: document.querySelector('.tk-tabs-wrap').offsetTop - 60, behavior: 'smooth' });
    }
  });

  var TRACKS = null, trackWait = [];
  function tracks(cb) {
    if (TRACKS) return cb(TRACKS);
    trackWait.push(cb);
    if (trackWait.length > 1) return;
    fetch('tracks.json').then(function (r) { return r.json(); }).then(function (raw) {
      var out = {};
      Object.keys(raw).forEach(function (k) {
        var pl = raw[k], pp = {};
        Object.keys(pl.p).forEach(function (pid) {
          var a = pl.p[pid], n = a.length / 4, t = new Float64Array(n), x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n);
          var lt = 0, lx = 0, ly = 0, lz = 0;
          for (var i = 0; i < n; i++) {
            lt += a[i * 4]; lx += a[i * 4 + 1]; ly += a[i * 4 + 2]; lz += a[i * 4 + 3];
            t[i] = lt; x[i] = lx / 10; y[i] = ly / 10; z[i] = lz / 10;
          }
          pp[pid] = { t: t, x: x, y: y, z: z };
        });
        var balls = pl.b.map(function (a) {
          var n = a.length / 4, t = new Float64Array(n), x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n);
          var lt = 0, lx = 0, ly = 0, lz = 0;
          for (var i = 0; i < n; i++) {
            lt += a[i * 4]; lx += a[i * 4 + 1]; ly += a[i * 4 + 2]; lz += a[i * 4 + 3];
            t[i] = lt; x[i] = lx / 10; y[i] = ly / 10; z[i] = lz / 10;
          }
          return { t: t, x: x, y: y, z: z };
        });
        out[k] = { p: pp, b: balls };
      });
      TRACKS = out;
      trackWait.forEach(function (f) { f(out); });
      trackWait = [];
    }).catch(function () {
      trackWait.forEach(function (f) { f(null); });
      trackWait = [];
    });
  }
  function idx(t, arr) {
    var lo = 0, hi = arr.length - 1;
    if (t <= arr[0]) return 0;
    if (t >= arr[hi]) return hi;
    while (hi - lo > 1) { var m = (lo + hi) >> 1; if (arr[m] <= t) lo = m; else hi = m; }
    return lo;
  }
  function at(s, t) {
    if (!s || !s.t.length) return null;
    var n = s.t.length;
    if (t <= s.t[0]) return { x: s.x[0], z: s.z[0], y: s.y ? s.y[0] : 1 };
    if (t >= s.t[n - 1]) return { x: s.x[n - 1], z: s.z[n - 1], y: s.y ? s.y[n - 1] : 1 };
    var i = idx(t, s.t), j = i + 1, f = (t - s.t[i]) / ((s.t[j] - s.t[i]) || 1);
    return { x: s.x[i] + (s.x[j] - s.x[i]) * f, z: s.z[i] + (s.z[j] - s.z[i]) * f, y: s.y ? s.y[i] + (s.y[j] - s.y[i]) * f : 1 };
  }
  function distUntil(s, t) {
    if (!s) return 0;
    var d = 0;
    for (var i = 1; i < s.t.length && s.t[i] <= t; i++) {
      var st = Math.hypot(s.x[i] - s.x[i - 1], s.z[i] - s.z[i - 1]);
      var dt = (s.t[i] - s.t[i - 1]) / 1000;
      if (dt > 0 && st / dt < 15) d += st;
    }
    return d;
  }

  function cmpRows(rows) {
    var H = '<div class="tk-cmp-head"><span class="tk-team-cell"><span class="tk-chip" style="--c:' + G.away.color + '"></span>' + esc(G.away.name) + '</span><span class="tk-team-cell">' + esc(G.home.name) + '<span class="tk-chip" style="--c:' + G.home.color + '"></span></span></div>';
    return '<div class="tk-cmp">' + H + rows.map(function (r) {
      var a = +r[1] || 0, h = +r[2] || 0, tot = Math.abs(a) + Math.abs(h) || 1;
      var aw = r[4] === 'low' ? Math.abs(h) / tot : Math.abs(a) / tot;
      return '<div class="tk-cmp-row"><span class="v">' + (r[5] != null ? r[5] : r[3] ? r[3](r[1]) : r[1]) + '</span><div class="tk-cmp-mid"><span class="tk-cmp-k">' + r[0] + '</span><div class="tk-cmp-bar"><span style="width:' + (aw * 100) + '%;background:' + G.away.color + '"></span><span style="width:' + ((1 - aw) * 100) + '%;background:' + G.home.color + '"></span></div></div><span class="v r">' + (r[6] != null ? r[6] : r[3] ? r[3](r[2]) : r[2]) + '</span></div>';
    }).join('') + '</div>';
  }

  builders.overview = function (root) {
    var w = el('div', 'wrap');
    root.appendChild(w);
    var L = D.line, nq = L.home.length;
    var th = '<th>Team</th>';
    for (var i = 0; i < nq; i++) th += '<th>' + qname(i + 1) + '</th>';
    th += '<th>T</th>';
    function lrow(s) {
      var t = TEAM[s], cells = L[s].map(function (v) { return '<td>' + v + '</td>'; }).join('');
      return '<tr><td><span class="tk-team-cell"><span class="tk-chip" style="--c:' + t.color + '"></span>' + esc(t.name) + '</span></td>' + cells + '<td class="t">' + t.score + '</td></tr>';
    }
    var A = D.team.away, H = D.team.home;
    var cmp = cmpRows([
      ['Total yards', n0(A.yards), n0(H.yards)],
      ['Yards per play', n0(A.ypp), n0(H.ypp)],
      ['Plays', n0(A.plays), n0(H.plays)],
      ['First downs', n0(A.fd), n0(H.fd)],
      ['Net passing yards', n0(A.passYds), n0(H.passYds)],
      ['Rushing yards', n0(A.rushYds), n0(H.rushYds)],
      ['Completions / attempts', n0(A.cmp), n0(H.cmp), null, null, n0(A.cmp) + '/' + n0(A.att), n0(H.cmp) + '/' + n0(H.att)],
      ['3rd down conversions', n0(A.d3c), n0(H.d3c), null, null, n0(A.d3c) + '/' + n0(A.d3a), n0(H.d3c) + '/' + n0(H.d3a)],
      ['4th down conversions', n0(A.d4c), n0(H.d4c), null, null, n0(A.d4c) + '/' + n0(A.d4a), n0(H.d4c) + '/' + n0(H.d4a)],
      ['Red zone TDs / trips', n0(A.rzTd), n0(H.rzTd), null, null, n0(A.rzTd) + '/' + n0(A.rzTrips), n0(H.rzTd) + '/' + n0(H.rzTrips)],
      ['Explosive plays (20+)', n0(A.explosive), n0(H.explosive)],
      ['Turnovers', n0(A.turnovers), n0(H.turnovers), null, 'low'],
      ['Sacks by defense', n0(A.sacks), n0(H.sacks)],
      ['Pressures by defense', n0(A.pressures), n0(H.pressures)],
      ['Pancakes', n0(A.pancakes), n0(H.pancakes)],
      ['Avg time to throw', n0(A.tttAvg), n0(H.tttAvg), function (v) { return f2(v) + 's'; }, 'low'],
      ['Avg depth of target', n0(A.adot), n0(H.adot), function (v) { return f1(v); }],
      ['Game clock with ball', n0(A.clock), n0(H.clock), clock]
    ]);

    var top2 = el('div', 'tk-grid-main');
    top2.innerHTML = '<div class="tk-stack"><div class="card tk-card"><div class="tk-card-head"><div><h2 class="tk-h">Scoring by quarter</h2></div></div><table class="tk-line"><thead><tr>' + th + '</tr></thead><tbody>' + lrow('away') + lrow('home') + '</tbody></table></div>' +
      '<div class="card tk-card"><div class="tk-card-head"><div><h2 class="tk-h">Score flow</h2><p class="tk-sub">Score after every scoring play. Click a point to watch it.</p></div></div>' + flowChart() + '</div>' +
      '<div class="card tk-card"><div class="tk-card-head"><div><h2 class="tk-h">Win probability</h2><p class="tk-sub">Chance to win before every snap, from the score, time left, who has the ball, field position, down and distance. Scoring pace comes from this game\'s drives. Hover for the score and time left, click to watch the play.</p></div></div>' + wpChart() + '</div></div>' +
      '<div class="card tk-card"><div class="tk-card-head"><div><h2 class="tk-h">Team stats</h2></div></div>' + cmp + '</div>';
    w.appendChild(top2);

    var lead = el('div', 'card tk-card');
    lead.innerHTML = '<div class="tk-card-head"><div><h2 class="tk-h">Tracking highlights</h2><p class="tk-sub">Measured from player and ball tracking. 1 block counts as 1 yard.</p></div></div><div class="tk-tiles">' +
      D.leaders.map(function (l) {
        var tag = l.play != null ? 'button' : 'div';
        return '<' + tag + ' class="tk-tile"' + (l.play != null ? ' data-play="' + l.play + '"' : '') + '><span class="k">' + esc(l.label) + '</span><span class="v">' + esc(l.value) + '<small>' + esc(l.unit) + '</small></span><span class="w">' + esc(nm(l.pid)) + '</span>' + (l.play != null ? '<span class="go">' + qname(PLAYS[l.play].q) + ' ' + clock(PLAYS[l.play].clk) + ', watch play</span>' : '') + '</' + tag + '>';
      }).join('') + '</div>';
    w.appendChild(lead);

    var perf = el('div', 'tk-grid-3');
    function best(key, label, fmt) {
      var ids = Object.keys(D.box).filter(function (id) { return D.box[id][key]; });
      ids.sort(function (a, b) { return (D.box[b][key] || 0) - (D.box[a][key] || 0); });
      return '<div class="card tk-card"><div class="tk-card-head"><h2 class="tk-h">' + label + '</h2></div><table class="tk-table"><tbody>' + ids.slice(0, 4).map(function (id) {
        return '<tr><td class="l">' + plink(id) + '</td><td class="l">' + fmt(D.box[id]) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    }
    perf.innerHTML = best('PASS_YARDS', 'Passing leaders', function (b) { return n0(b.PASS_COMPLETION) + '/' + n0(b.PASS_ATTEMPT) + ', ' + n0(b.PASS_YARDS) + ' yds, ' + n0(b.PASS_TD) + ' TD, ' + n0(b.THROWN_INT) + ' INT'; }) +
      best('RECEIVING_YARDS', 'Receiving leaders', function (b) { return n0(b.RECEPTION) + ' rec, ' + n0(b.RECEIVING_YARDS) + ' yds, ' + n0(b.RECEIVING_TD) + ' TD'; }) +
      best('TACKLE', 'Defensive leaders', function (b) { return n0(b.TACKLE) + ' tkl, ' + n0(b.DEF_INT) + ' INT, ' + n0(b.SACK) + ' sk, ' + n0(b.SWAT) + ' PD'; });
    w.appendChild(perf);
    var tg = el('div', 'tk-grid-2');
    function topG(kind, label) {
      var ids = Object.keys(GR[kind]).sort(function (a, b) { return GR[kind][b].overall - GR[kind][a].overall; }).slice(0, 5);
      return '<div class="card tk-card"><div class="tk-card-head"><h2 class="tk-h">' + label + '</h2></div>' + table(['Player', 'Grade', 'Plays'], ids.map(function (id) { return { cells: [plink(id), gcell(GR[kind][id].overall), GR[kind][id].n] }; })) + '</div>';
    }
    tg.innerHTML = topG('rec', 'Top graded receivers') + topG('def', 'Top graded defenders');
    w.appendChild(tg);

    var sc = PLAYS.filter(function (r) { return r.ph || r.pa; });
    var ss = el('div', 'card tk-card');
    ss.innerHTML = '<div class="tk-card-head"><h2 class="tk-h">Scoring summary</h2></div><div class="tk-table-wrap"><table class="tk-table"><thead><tr><th class="l">Qtr</th><th class="l">Time</th><th class="l">Team</th><th class="l">Play</th><th>' + esc(G.away.abbr) + '</th><th>' + esc(G.home.abbr) + '</th></tr></thead><tbody>' +
      sc.map(function (r) {
        var who = r.ph ? 'home' : 'away';
        return '<tr class="click" data-play="' + r.i + '"><td class="l">' + qname(r.endQ) + '</td><td class="l">' + clock(r.endClk) + '</td><td class="l"><span class="tk-team-cell"><span class="tk-chip" style="--c:' + col(who) + '"></span>' + esc(TEAM[who].abbr) + '</span></td><td class="l">' + esc(r.desc) + '</td><td class="b">' + (r.as + r.pa) + '</td><td class="b">' + (r.hs + r.ph) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    w.appendChild(ss);
  };

  function wpChart() {
    var WP = D.wp || { points: [] }, pts = WP.points;
    if (!pts.length) return '<p class="tk-empty">No plays.</p>';
    var W = 720, Hh = 260, pl = 40, pr = 12, pt = 14, pb = 26;
    var nq = Math.max(G.quarters || 4, 4), maxT = Math.max(nq * PERIOD, pts[pts.length - 1][0]);
    function X(t) { return pl + (W - pl - pr) * t / maxT; }
    function Y(v) { return pt + (Hh - pt - pb) * (1 - v / 100); }
    var g = '';
    [0, 25, 50, 75, 100].forEach(function (v) {
      g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="' + (v === 50 ? '#4a4d55' : '#26282d') + '"/>';
      g += '<text x="' + (pl - 6) + '" y="' + (Y(v) + 4) + '" fill="#7d7f86" font-size="10" text-anchor="end">' + (v === 50 ? '50%' : (v > 50 ? v : 100 - v) + '%') + '</text>';
    });
    for (var i = 0; i <= nq; i++) {
      g += '<line x1="' + X(i * PERIOD) + '" x2="' + X(i * PERIOD) + '" y1="' + pt + '" y2="' + (Hh - pb) + '" stroke="#33363c"/>';
      if (i < nq) g += '<text x="' + X(i * PERIOD + PERIOD / 2) + '" y="' + (Hh - 8) + '" fill="#7d7f86" font-size="11" text-anchor="middle">' + qname(i + 1) + '</text>';
    }
    g += '<text x="' + (pl + 6) + '" y="' + (pt + 12) + '" fill="' + G.home.color + '" font-size="11" font-weight="700">' + esc(G.home.name) + '</text>';
    g += '<text x="' + (pl + 6) + '" y="' + (Hh - pb - 6) + '" fill="' + G.away.color + '" font-size="11" font-weight="700">' + esc(G.away.name) + '</text>';
    var d = '';
    pts.forEach(function (p, k) { d += (k ? ' L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); });
    var id = 'wpc' + Math.random().toString(36).slice(2, 7);
    g += '<defs><clipPath id="' + id + 'a"><rect x="0" y="0" width="' + W + '" height="' + Y(50) + '"/></clipPath><clipPath id="' + id + 'b"><rect x="0" y="' + Y(50) + '" width="' + W + '" height="' + (Hh - Y(50)) + '"/></clipPath></defs>';
    g += '<path d="' + d + '" fill="none" stroke="' + G.home.color + '" stroke-width="2.5" clip-path="url(#' + id + 'a)"/>';
    g += '<path d="' + d + '" fill="none" stroke="' + G.away.color + '" stroke-width="2.5" clip-path="url(#' + id + 'b)"/>';
    g += '<line class="wp-guide" x1="0" x2="0" y1="' + pt + '" y2="' + (Hh - pb) + '" stroke="#8a8d94" stroke-dasharray="3 3" visibility="hidden"/>';
    g += '<circle class="wp-dot" r="5" stroke="#0e0f11" stroke-width="2" visibility="hidden"/>';
    g += '<rect class="wp-hit" x="' + pl + '" y="' + pt + '" width="' + (W - pl - pr) + '" height="' + (Hh - pt - pb) + '" fill="transparent" style="cursor:pointer"/>';
    if (!wpChart.bound) {
      wpChart.bound = true;
      function hide(box2) { box2.querySelector('.tk-tip').hidden = true; box2.querySelector('.wp-guide').setAttribute('visibility', 'hidden'); box2.querySelector('.wp-dot').setAttribute('visibility', 'hidden'); box2.querySelector('svg').removeAttribute('data-play'); }
      document.addEventListener('mousemove', function (e) {
        var box2 = e.target.closest && e.target.closest('.tk-wp');
        document.querySelectorAll('.tk-wp').forEach(function (b2) { if (b2 !== box2) hide(b2); });
        if (!box2) return;
        var sv = box2.querySelector('svg'), rc = sv.getBoundingClientRect(), k = W / rc.width;
        var x = (e.clientX - rc.left) * k;
        if (x < pl || x > W - pr) { hide(box2); return; }
        var best = null;
        pts.forEach(function (p) { if (p[2] != null && (best == null || Math.abs(X(p[0]) - x) < Math.abs(X(best[0]) - x))) best = p; });
        if (!best) return;
        var r = PLAYS[best[2]], v = best[1], fav = v >= 50 ? 'home' : 'away', fv = fav === 'home' ? v : 100 - v;
        var left = Math.max(0, maxT - best[0]), lm = Math.floor(left / 60), ls = Math.round(left % 60);
        var gd = sv.querySelector('.wp-guide'), dt = sv.querySelector('.wp-dot');
        gd.setAttribute('x1', X(best[0])); gd.setAttribute('x2', X(best[0])); gd.setAttribute('visibility', 'visible');
        dt.setAttribute('cx', X(best[0])); dt.setAttribute('cy', Y(v)); dt.setAttribute('fill', col(fav)); dt.setAttribute('visibility', 'visible');
        sv.setAttribute('data-play', best[2]);
        var tip = box2.querySelector('.tk-tip');
        tip.innerHTML = '<div class="tk-tip-h">' + esc(qname(r.q) + ' ' + clock(r.clk)) + '<span>' + (r.q > nq ? 'Overtime' : lm + ':' + (ls < 10 ? '0' : '') + ls + ' left in the game') + '</span></div>' +
          '<div class="tk-tip-s">' + esc(G.away.abbr) + ' <b>' + r.as + '</b> &nbsp; ' + esc(G.home.abbr) + ' <b>' + r.hs + '</b></div>' +
          '<div class="tk-tip-p"><span class="tk-chip" style="--c:' + col(fav) + '"></span>' + esc(TEAM[fav].name) + ' ' + fv.toFixed(1) + '% to win</div>' +
          '<div class="tk-tip-d">' + esc(ddText(r) + (r.phase === 'NORMAL' ? ' at ' + r.yl : '') + ', ' + TEAM[r.off].abbr + ' ball') + '</div>' +
          '<div class="tk-tip-d">Next: ' + esc(r.desc) + '</div>';
        tip.hidden = false;
        var bx = box2.getBoundingClientRect(), px = X(best[0]) / k + rc.left - bx.left, py = Y(v) / k + rc.top - bx.top;
        var tw = tip.offsetWidth;
        tip.style.left = Math.max(0, Math.min(bx.width - tw, px + (px + 14 + tw > bx.width ? -tw - 14 : 14))) + 'px';
        tip.style.top = Math.max(0, Math.min(rc.height - tip.offsetHeight, py - tip.offsetHeight / 2)) + 'px';
      });
    }
    var sw = (WP.swings || []).slice(0, 6);
    var tbl = table(['Play', 'Swing', 'Before', 'After', 'What happened'], sw.map(function (x) {
      var r = PLAYS[x[0]], to = x[1] >= 0 ? 'home' : 'away';
      return { attrs: ' class="click" data-play="' + x[0] + '"', cells: [qname(r.q) + ' ' + clock(r.clk), '<span class="tk-team-cell"><span class="tk-chip" style="--c:' + col(to) + '"></span>+' + Math.abs(x[1]).toFixed(1) + '% ' + esc(TEAM[to].abbr) + '</span>', (to === 'home' ? x[2] : 100 - x[2]).toFixed(1) + '%', (to === 'home' ? x[3] : 100 - x[3]).toFixed(1) + '%', esc(r.desc)] };
    }));
    return '<div class="tk-wp"><svg class="tk-chart" viewBox="0 0 ' + W + ' ' + Hh + '">' + g + '</svg><div class="tk-tip" hidden></div></div><div class="tk-tbl-label">Biggest swings</div><div class="tk-swings">' + tbl.replace(/<th class="">What happened<\/th>/, '<th class="l">What happened</th>') + '</div>';
  }

  function flowChart() {
    var F = D.flow, W = 720, Hh = 260, pl = 34, pr = 12, pt = 12, pb = 26;
    var nq = Math.max(G.quarters || 4, 4);
    var maxT = nq * PERIOD;
    var maxS = Math.max(G.home.score, G.away.score, 7);
    maxS = Math.ceil(maxS / 7) * 7;
    function X(t) { return pl + (W - pl - pr) * t / maxT; }
    function Y(s) { return pt + (Hh - pt - pb) * (1 - s / maxS); }
    var g = '';
    for (var s = 0; s <= maxS; s += 7 * Math.ceil(maxS / 56)) {
      g += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + Y(s) + '" y2="' + Y(s) + '" stroke="#26282d"/><text x="' + (pl - 6) + '" y="' + (Y(s) + 4) + '" fill="#7d7f86" font-size="10" text-anchor="end">' + s + '</text>';
    }
    for (var i = 0; i <= nq; i++) {
      g += '<line x1="' + X(i * PERIOD) + '" x2="' + X(i * PERIOD) + '" y1="' + pt + '" y2="' + (Hh - pb) + '" stroke="#33363c"/>';
      if (i < nq) g += '<text x="' + X(i * PERIOD + PERIOD / 2) + '" y="' + (Hh - 8) + '" fill="#7d7f86" font-size="11" text-anchor="middle">' + qname(i + 1) + '</text>';
    }
    function path(k) {
      var d = 'M' + X(0) + ' ' + Y(0), last = 0;
      F.forEach(function (p) { d += ' H' + X(p[0]) + ' V' + Y(p[k]); last = p[k]; });
      d += ' H' + X(maxT);
      return d;
    }
    var dots = '';
    F.forEach(function (p) {
      if (p[3] == null) return;
      var r = PLAYS[p[3]], who = r.ph ? 'home' : 'away', k = who === 'home' ? 1 : 2;
      dots += '<circle cx="' + X(p[0]) + '" cy="' + Y(p[k]) + '" r="4.5" fill="' + col(who) + '" stroke="#0e0f11" stroke-width="1.5" style="cursor:pointer" data-play="' + p[3] + '"><title>' + esc(qname(r.endQ) + ' ' + clock(r.endClk) + ': ' + r.desc) + '</title></circle>';
    });
    return '<svg class="tk-chart" viewBox="0 0 ' + W + ' ' + Hh + '">' + g +
      '<path d="' + path(2) + '" fill="none" stroke="' + G.away.color + '" stroke-width="2.5"/>' +
      '<path d="' + path(1) + '" fill="none" stroke="' + G.home.color + '" stroke-width="2.5"/>' + dots + '</svg>' +
      '<div class="tk-legend"><span><i style="background:' + G.away.color + '"></i>' + esc(G.away.name) + '</span><span><i style="background:' + G.home.color + '"></i>' + esc(G.home.name) + '</span></div>';
  }

  function table(cols, rows, foot) {
    return '<div class="tk-table-wrap"><table class="tk-table"><thead><tr>' + cols.map(function (c, i) { return '<th class="' + (i === 0 ? 'l' : '') + '">' + c + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr' + (r.attrs || '') + '>' + r.cells.map(function (c, i) { return '<td class="' + (i === 0 ? 'l' : '') + '">' + c + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody>' + (foot ? '<tfoot><tr>' + foot.map(function (c, i) { return '<td class="' + (i === 0 ? 'l' : '') + '">' + c + '</td>'; }).join('') + '</tr></tfoot>' : '') + '</table></div>';
  }
  function sum(ids, k) { return ids.reduce(function (a, id) { return a + (box(id)[k] || 0); }, 0); }

  builders.box = function (root) {
    var w = el('div', 'wrap');
    root.appendChild(w);
    var grid = el('div', 'tk-grid-2');
    w.appendChild(grid);
    sides().forEach(function (s) {
      var t = TEAM[s];
      var ids = teamPlayers(s).map(function (p) { return p.id; });
      var c = el('div', 'card tk-card');
      var h = '<h2 class="tk-team-title"><span class="tk-chip" style="--c:' + t.color + '"></span>' + esc(t.name) + '<span class="s">' + t.score + '</span></h2>';
      function sec(label, key, cols, fn, footFn) {
        var list = ids.filter(function (id) { return box(id)[key]; });
        list.sort(function (a, b) { return (box(b)[key] || 0) - (box(a)[key] || 0); });
        if (!list.length) return '';
        return '<div class="tk-tbl-label">' + label + '</div>' + table(cols, list.map(function (id) { return { cells: [plink(id)].concat(fn(box(id), id)) }; }), footFn ? footFn(list) : null);
      }
      h += sec('Passing', 'PASS_ATTEMPT', ['Player', 'C/ATT', 'YDS', 'Y/A', 'TD', 'INT', 'SK', 'LNG', 'RTG', 'TTT', 'aDOT'], function (b) {
        return [n0(b.PASS_COMPLETION) + '/' + n0(b.PASS_ATTEMPT), n0(b.PASS_YARDS), f1(n0(b.PASS_YARDS) / b.PASS_ATTEMPT), n0(b.PASS_TD), n0(b.THROWN_INT), n0(b.SACKED) + '-' + n0(b.SACK_YDS), n0(b.PASS_LONG), f1(b.RATING), f2(b.TTT_AVG) + 's', f1(b.ADOT)];
      });
      h += sec('Rushing', 'RUSH_ATTEMPT', ['Player', 'ATT', 'YDS', 'AVG', 'TD', 'LNG'], function (b) {
        return [n0(b.RUSH_ATTEMPT), n0(b.RUSH_YARDS), f1(n0(b.RUSH_YARDS) / b.RUSH_ATTEMPT), n0(b.RUSH_TD), n0(b.RUSH_LONG)];
      });
      h += sec('Receiving', 'TARGET', ['Player', 'TGT', 'REC', 'YDS', 'AVG', 'TD', 'YAC', 'LNG', 'aDOT', 'SEP'], function (b) {
        return [n0(b.TARGET), n0(b.RECEPTION), n0(b.RECEIVING_YARDS), b.RECEPTION ? f1(b.RECEIVING_YARDS / b.RECEPTION) : '-', n0(b.RECEIVING_TD), n0(b.YAC), n0(b.REC_LONG), f1(b.TADOT), f1(b.SEP_AVG)];
      }, function (l) { return ['Team', sum(l, 'TARGET'), sum(l, 'RECEPTION'), sum(l, 'RECEIVING_YARDS'), '', sum(l, 'RECEIVING_TD'), sum(l, 'YAC'), '', '', '']; });
      h += sec('Defense', 'SNAP', ['Player', 'TKL', 'SK', 'INT', 'PD', 'PRES', 'QBH', 'BLTZ', 'CMP ALW', 'YDS ALW', 'SFTY'], function (b) {
        return [n0(b.TACKLE), n0(b.SACK), n0(b.DEF_INT), n0(b.SWAT), n0(b.PRESSURE_CREATED), n0(b.QB_HIT), n0(b.BLITZ), n0(b.COMPLETION_ALLOWED), n0(b.YARDS_ALLOWED), n0(b.SAFETY)];
      }, function (l) { return ['Team', sum(l, 'TACKLE'), sum(l, 'SACK'), sum(l, 'DEF_INT'), sum(l, 'SWAT'), sum(l, 'PRESSURE_CREATED'), sum(l, 'QB_HIT'), sum(l, 'BLITZ'), sum(l, 'COMPLETION_ALLOWED'), sum(l, 'YARDS_ALLOWED'), sum(l, 'SAFETY')]; });
      h += sec('Blocking', 'BLOCKS', ['Player', 'BLOCKS', 'PANCAKES', 'PANCAKED', 'PRES ALW', 'SK ALW'], function (b) {
        return [n0(b.BLOCKS), n0(b.PANCAKE), n0(b.PANCAKED), n0(b.PRESSURE_ALLOWED), n0(b.SACK_ALLOWED)];
      });
      var stIds = ids.filter(function (id) { var b = box(id); return b.KO || b.KR || b.FG_ATTEMPT || b.XP_ATTEMPT || b.ST_TKL || b.TWO_PT_ATTEMPT; });
      if (stIds.length) {
        h += '<div class="tk-tbl-label">Special teams</div>' + table(['Player', 'KO', 'TB', 'KR', 'KR YDS', 'LNG', 'ST TKL', 'XP', 'FG', '2PT'], stIds.map(function (id) {
          var b = box(id);
          return { cells: [plink(id), n0(b.KO), n0(b.KO_TB), n0(b.KR), n0(b.KR_YDS), b.KR_LONG == null ? '-' : b.KR_LONG, n0(b.ST_TKL), n0(b.XP_MADE) + '/' + n0(b.XP_ATTEMPT), n0(b.FG_MADE) + '/' + n0(b.FG_ATTEMPT), n0(b.TWO_PT_MADE) + '/' + n0(b.TWO_PT_ATTEMPT)] };
        }));
      }
      c.innerHTML = h;
      grid.appendChild(c);
    });
    w.appendChild(el('p', 'tk-note', 'TTT is average time to throw. aDOT is average depth of target in air yards. SEP is average distance in yards from the target to the nearest defender when the ball arrived. Sacks count against passing, not rushing. Two-point tries are listed under special teams.'));
  };

  function qbList() {
    return Object.keys(D.box).filter(function (id) { return box(id).PASS_ATTEMPT; }).sort(function (a, b) { return box(b).PASS_ATTEMPT - box(a).PASS_ATTEMPT; });
  }
  function seg(items, on, cb) {
    var s = el('div', 'tk-seg');
    items.forEach(function (it) {
      var b = el('button', it[0] === on ? 'on' : '', it[1]);
      b.addEventListener('click', function () { s.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); }); b.classList.add('on'); cb(it[0]); });
      s.appendChild(b);
    });
    return s;
  }
  var RES_COL = { COMPLETE: '#45c486', TD: '#9db6ff', INCOMPLETE: '#b3b4b8', INTERCEPTED: '#ef6a6a' };

  function passChart(passes, opts) {
    opts = opts || {};
    var W = 460, Hh = 540, latMax = 22, airMin = -15, airMax = 75;
    passes.forEach(function (p) { if (p.depth != null) airMax = Math.max(airMax, Math.ceil((p.depth + 5) / 10) * 10); });
    airMax = Math.min(airMax, 110);
    function X(l) { return W / 2 + l / latMax * (W / 2 - 16); }
    function Y(a) { return 12 + (Hh - 30) * (1 - (a - airMin) / (airMax - airMin)); }
    var g = '<rect x="0" y="0" width="' + W + '" height="' + Hh + '" fill="#1e3527" rx="4"/>';
    for (var a = -10; a <= airMax; a += 5) {
      g += '<line x1="8" x2="' + (W - 8) + '" y1="' + Y(a) + '" y2="' + Y(a) + '" stroke="rgba(255,255,255,' + (a % 10 === 0 ? 0.18 : 0.07) + ')"/>';
      if (a % 10 === 0 && a !== 0) g += '<text x="14" y="' + (Y(a) - 3) + '" fill="rgba(255,255,255,.45)" font-size="10">' + (a > 0 ? '+' : '') + a + '</text>';
    }
    g += '<line x1="8" x2="' + (W - 8) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="#3f6fe6" stroke-width="2"/><text x="' + (W - 12) + '" y="' + (Y(0) - 4) + '" fill="#9db6ff" font-size="10" text-anchor="end">Line of scrimmage</text>';
    g += '<line x1="' + X(-latMax / 3) + '" x2="' + X(-latMax / 3) + '" y1="12" y2="' + (Hh - 18) + '" stroke="rgba(255,255,255,.08)" stroke-dasharray="4 4"/><line x1="' + X(latMax / 3) + '" x2="' + X(latMax / 3) + '" y1="12" y2="' + (Hh - 18) + '" stroke="rgba(255,255,255,.08)" stroke-dasharray="4 4"/>';
    g += '<text x="' + X(-latMax * 2 / 3) + '" y="' + (Hh - 6) + '" fill="rgba(255,255,255,.4)" font-size="10" text-anchor="middle">Left</text><text x="' + X(0) + '" y="' + (Hh - 6) + '" fill="rgba(255,255,255,.4)" font-size="10" text-anchor="middle">Middle</text><text x="' + X(latMax * 2 / 3) + '" y="' + (Hh - 6) + '" fill="rgba(255,255,255,.4)" font-size="10" text-anchor="middle">Right</text>';
    passes.forEach(function (p) {
      if (p.depth == null || p.lat == null) return;
      var lx = Math.max(-latMax, Math.min(latMax, p.lat)), ay = Math.max(airMin, Math.min(airMax, p.depth));
      var c = RES_COL[p.result] || '#ccc';
      var shape = p.result === 'INTERCEPTED' ? '<path d="M' + (X(lx) - 5) + ' ' + (Y(ay) - 5) + 'l10 10m0 -10l-10 10" stroke="' + c + '" stroke-width="2.5"' : '<circle cx="' + X(lx) + '" cy="' + Y(ay) + '" r="6" fill="' + (p.result === 'INCOMPLETE' ? 'none' : c) + '" stroke="' + c + '" stroke-width="2"';
      g += shape + ' style="cursor:pointer" data-play="' + p.play + '"><title>' + esc(qname(p.q) + ': ' + resText(p.result) + (p.target ? ' to ' + nm(p.target) : '') + ', ' + f1(p.air) + ' air yds') + '</title>' + (p.result === 'INTERCEPTED' ? '</path>' : '</circle>');
    });
    return '<svg class="tk-chart" viewBox="0 0 ' + W + ' ' + Hh + '" style="max-width:' + W + 'px;margin:0 auto">' + g + '</svg>' +
      '<div class="tk-legend"><span><i style="background:#45c486;height:10px;width:10px;border-radius:50%"></i>Complete</span><span><i style="background:#9db6ff;height:10px;width:10px;border-radius:50%"></i>Touchdown</span><span><i style="border:2px solid #b3b4b8;height:10px;width:10px;border-radius:50%;background:none"></i>Incomplete</span><span><i style="background:#ef6a6a"></i>Interception</span></div>';
  }
  function depthGrid(passes) {
    var rows = [['Deep 20+', 20, 999], ['Mid 10-19', 10, 20], ['Short 0-9', 0, 10], ['Behind LOS', -999, 0]];
    var cols = [['Left', -999, -22 / 3], ['Middle', -22 / 3, 22 / 3], ['Right', 22 / 3, 999]];
    var h = '<div class="tk-dist"><div class="h"></div>' + cols.map(function (c) { return '<div class="h">' + c[0] + '</div>'; }).join('');
    rows.forEach(function (r) {
      h += '<div class="rl">' + r[0] + '</div>';
      cols.forEach(function (c) {
        var ps = passes.filter(function (p) { return p.depth != null && p.lat != null && p.depth >= r[1] && p.depth < r[2] && p.lat >= c[1] && p.lat < c[2]; });
        var cm = ps.filter(function (p) { return p.result === 'COMPLETE' || p.result === 'TD'; });
        var yd = cm.reduce(function (a, p) { return a + (p.yds || 0); }, 0);
        var td = ps.filter(function (p) { return p.result === 'TD'; }).length, it = ps.filter(function (p) { return p.result === 'INTERCEPTED'; }).length;
        h += '<div>' + (ps.length ? '<b>' + cm.length + '/' + ps.length + '</b><span>' + yd + ' yds' + (td ? ', ' + td + ' TD' : '') + (it ? ', ' + it + ' INT' : '') + '</span>' : '<span>-</span>') + '</div>';
      });
    });
    return h + '</div>';
  }
  function tttHist(passes) {
    var B = [[0, 3, 'Under 3s'], [3, 5, '3 to 5s'], [5, 7, '5 to 7s'], [7, 9, '7 to 9s'], [9, 99, '9s+']];
    var max = 1;
    var data = B.map(function (b) {
      var ps = passes.filter(function (p) { return p.ttt / 1000 >= b[0] && p.ttt / 1000 < b[1]; });
      max = Math.max(max, ps.length);
      return [b[2], ps.length, ps.filter(function (p) { return p.result === 'COMPLETE' || p.result === 'TD'; }).length];
    });
    return '<div class="tk-zones">' + data.map(function (d) {
      return '<div class="tk-zone"><span>' + d[0] + '</span><span class="bar"><span style="width:' + (d[1] / max * 100) + '%"></span></span><span class="n">' + d[2] + '/' + d[1] + '</span></div>';
    }).join('') + '</div>';
  }

  function shotText(p) { return p.kind ? p.kind + (p.fifty ? ', 50/50' : '') + (p.stride ? ', stride' : '') : '-'; }
  builders.passing = function (root) {
    var w = el('div', 'wrap');
    root.appendChild(w);
    var qbs = qbList();
    if (!qbs.length) { w.innerHTML = '<p class="tk-empty">No passes in this game.</p>'; return; }
    var head = el('div', 'tk-card-head');
    head.innerHTML = '<div><h2 class="tk-h">Quarterback breakdown</h2><p class="tk-sub">Every throw, where it was caught or landed, plotted from the line of scrimmage. Air yards are measured downfield from where the ball was thrown. A throw counts as pressured when a defender was within 5 yards of the QB at the release or the game logged a pressure or hit before it.</p></div>';
    var body = el('div');
    head.appendChild(seg(qbs.map(function (id) { return [id, esc(nm(id))]; }), qbs[0], draw));
    w.appendChild(head);
    w.appendChild(body);
    function draw(qb) {
      var ps = D.passes.filter(function (p) { return p.qb === qb && !p.conv; });
      var b = box(qb);
      var cmpd = ps.filter(function (p) { return p.result === 'COMPLETE' || p.result === 'TD'; });
      var pr = ps.filter(function (p) { return p.pressured; }), bl = ps.filter(function (p) { return p.blitz; });
      var cpr = pr.filter(function (p) { return p.result === 'COMPLETE' || p.result === 'TD'; }).length;
      var cbl = bl.filter(function (p) { return p.result === 'COMPLETE' || p.result === 'TD'; }).length;
      var drop = ps.filter(function (p) { return p.drop != null; });
      var avgD = drop.length ? drop.reduce(function (a, p) { return a + p.drop; }, 0) / drop.length : null;
      var hang = ps.length ? ps.reduce(function (a, p) { return a + p.hang; }, 0) / ps.length / 1000 : null;
      var tiles = [
        ['Comp / Att', n0(b.PASS_COMPLETION) + '/' + n0(b.PASS_ATTEMPT), pct(n0(b.PASS_COMPLETION), b.PASS_ATTEMPT)],
        ['Yards', n0(b.PASS_YARDS), f1(n0(b.PASS_YARDS) / (b.PASS_ATTEMPT || 1)) + ' per attempt'],
        ['TD / INT', n0(b.PASS_TD) + ' / ' + n0(b.THROWN_INT), 'Passer rating ' + f1(b.RATING)],
        ['Avg time to throw', f2(b.TTT_AVG) + 's', 'From snap to release'],
        ['Avg depth of target', f1(b.ADOT), 'Downfield from the throw'],
        ['Avg hang time', f2(hang) + 's', 'Release to arrival'],
        ['Avg drop depth', f1(avgD == null ? null : -avgD) + ' yds', 'Behind the line at release'],
        ['Under pressure', cpr + '/' + pr.length, (pr.length ? pct(cpr, pr.length) + ' complete' : 'No pressured throws') + (b.SACKED ? ', plus ' + b.SACKED + ' sacked' : '')],
        ['Pressure rate', pct(pr.length + n0(b.SACKED), ps.length + n0(b.SACKED)), 'Of dropbacks, sacks included'],
        ['Against the blitz', cbl + '/' + bl.length, bl.length ? pct(cbl, bl.length) + ' complete' : 'Never blitzed'],
        ['Completed air yards', f1(b.CAY), 'Air yards on catches'],
        ['Sacked', n0(b.SACKED), n0(b.SACK_YDS) + ' yards lost'],
        ['Crossbow throws', n0(b.SHOTC_CROSSBOW) + '/' + n0(b.SHOT_CROSSBOW), b.SHOT_CROSSBOW ? pct(n0(b.SHOTC_CROSSBOW), b.SHOT_CROSSBOW) + ' complete' : 'None thrown'],
        ['Lobs', n0(b.SHOTC_LOB) + '/' + n0(b.SHOT_LOB), b.SHOT_LOB ? pct(n0(b.SHOTC_LOB), b.SHOT_LOB) + ' complete' : 'None thrown'],
        ['50/50 lobs', n0(b.SHOTC_FIFTY) + '/' + n0(b.SHOT_FIFTY), b.SHOT_FIFTY ? pct(n0(b.SHOTC_FIFTY), b.SHOT_FIFTY) + ' complete' : 'None thrown'],
        ['Stride lobs', n0(b.SHOTC_STRIDE) + '/' + n0(b.SHOT_STRIDE), b.SHOT_STRIDE ? pct(n0(b.SHOTC_STRIDE), b.SHOT_STRIDE) + ' complete' : 'None thrown']
      ];
      var tilesH = '<div class="tk-tiles">' + tiles.map(function (t) { return '<div class="tk-tile"><span class="k">' + t[0] + '</span><span class="v">' + t[1] + '</span><span class="w">' + t[2] + '</span></div>'; }).join('') + '</div>';
      var list = table(['Play', 'Down', 'Throw', 'Target', 'Result', 'Air', 'Yds', 'TTT', 'Nearest rusher', 'Sep at throw', 'Sep at catch', 'Defender', 'Pressure'], ps.map(function (p) {
        var r = PLAYS[p.play];
        return { attrs: ' class="click" data-play="' + p.play + '"', cells: [qname(r.q) + ' ' + clock(r.clk), ddText(r), shotText(p), p.target ? esc(nm(p.target)) : '<span class="faint">' + (p.closest ? 'None, ' + esc(nm(p.closest[0])) + ' ' + f1(p.closest[1]) + ' yds away' : 'None') + '</span>', '<span class="tk-res ' + resCls(p.result) + '">' + resText(p.result) + '</span>', f1(p.air), p.yds, f2(p.ttt / 1000), f1(p.rushD), f1(p.sepT), f1(p.sepA), p.defender ? esc(nm(p.defender)) : '-', p.pressured ? 'Yes' : (p.blitz ? 'Blitz' : '')] };
      }));
      body.innerHTML = '';
      body.appendChild(el('div', '', tilesH));
      var g = el('div', 'tk-grid-2');
      g.style.marginTop = '18px';
      g.innerHTML = '<div class="card tk-card"><div class="tk-card-head"><div><h2 class="tk-h">Pass chart</h2><p class="tk-sub">Offense moving up. Click a throw to watch it.</p></div></div>' + passChart(ps) + '</div>' +
        '<div style="display:grid;gap:18px;align-content:start"><div class="card tk-card"><div class="tk-card-head"><div><h2 class="tk-h">By depth and direction</h2><p class="tk-sub">Completions / attempts</p></div></div>' + depthGrid(ps) + '</div>' +
        '<div class="card tk-card"><div class="tk-card-head"><div><h2 class="tk-h">Time to throw</h2><p class="tk-sub">Completions / attempts by how long the ball was held</p></div></div>' + tttHist(ps) + '</div></div>';
      body.appendChild(g);
      var lc = el('div', 'card tk-card');
      lc.style.marginTop = '18px';
      lc.innerHTML = '<div class="tk-card-head"><h2 class="tk-h">Every throw</h2></div>' + list;
      body.appendChild(lc);
    }
    draw(qbs[0]);
  };

  var GR = D.grades || { rec: {}, def: {} };
  function gcell(v) {
    if (v == null) return '<span class="faint">-</span>';
    var c = v >= 80 ? 'a' : v >= 70 ? 'b' : v >= 60 ? 'c' : 'd';
    return '<span class="tk-g ' + c + '">' + v + '</span>';
  }
  function gradeCard(kind, ids, title, sub, parts) {
    var card = el('div', 'card tk-card');
    var head = el('div', 'tk-card-head');
    head.innerHTML = '<div><h2 class="tk-h">' + title + '</h2><p class="tk-sub">' + sub + '</p></div>';
    var sel = el('select', 'tk-select');
    ids.forEach(function (id) { var o = el('option', '', esc(nm(id)) + ' (' + GR[kind][id].overall + ')'); o.value = id; sel.appendChild(o); });
    head.appendChild(sel);
    var body = el('div');
    card.appendChild(head);
    card.appendChild(body);
    function draw(id) {
      var g = GR[kind][id];
      var by = {};
      g.log.forEach(function (x) { (by[x[0]] = by[x[0]] || []).push(x); });
      var plays = Object.keys(by).map(Number).sort(function (a, b) { return a - b; });
      body.innerHTML = '<div class="tk-kv" style="margin:0 0 14px">' + [['Overall', g.overall]].concat(parts.map(function (p) { return [p[1], g[p[0]]]; })).map(function (x) {
        return '<div><span class="k">' + x[0] + '</span><span class="v">' + gcell(x[1]) + '</span></div>';
      }).join('') + '<div><span class="k">Graded plays</span><span class="v">' + g.n + '</span></div></div>' +
        table(['Play', 'Down', 'What happened', 'Graded on', 'Score'], plays.map(function (i) {
          var r = PLAYS[i], xs = by[i], tot = xs.reduce(function (a, x) { return a + x[2]; }, 0);
          return { attrs: ' class="click" data-play="' + i + '"', cells: [qname(r.q) + ' ' + clock(r.clk), esc(ddText(r)), esc(xs.map(function (x) { return x[3]; }).join(', ')), esc(Array.from(new Set(xs.map(function (x) { return x[1]; }))).join(', ')), '<span class="tk-res ' + (tot >= 0.05 ? 'c' : tot <= -0.05 ? 'x' : 'i') + '">' + (tot > 0 ? '+' : '') + tot.toFixed(2) + '</span>'] };
        }));
    }
    sel.addEventListener('change', function () { draw(sel.value); });
    if (ids.length) draw(ids[0]);
    return card;
  }
  var GRADE_NOTE = 'Grades run from 0 to 100 and are built from every play the player was involved in, scored up or down using the tracking. 80+ is elite, 70s good, 60s average, under 60 poor. Small samples are pulled toward average.';

  builders.receiving = function (root) {
    var w = el('div', 'wrap');
    root.appendChild(w);
    var ids = Object.keys(D.box).filter(function (id) { return box(id).TARGET || box(id).LOB_ATT; }).sort(function (a, b) { return (box(b).RECEIVING_YARDS || 0) - (box(a).RECEIVING_YARDS || 0); });
    if (!ids.length) { w.innerHTML = '<p class="tk-empty">No targets in this game.</p>'; return; }
    var tc = el('div', 'card tk-card');
    tc.innerHTML = '<div class="tk-card-head"><div><h2 class="tk-h">Receivers</h2><p class="tk-sub">Separation is the distance to the nearest defender. Contested means under 1.5 yards of space at the catch point. Lob catches only count 50/50 lobs, where the receiver and a defender were both within 4 blocks of where the ball came down.</p></div></div>' +
      table(['Player', 'Grade', 'Route', 'Hands', 'YAC grd', 'TGT', 'REC', 'Catch %', 'YDS', 'TD', 'YAC', 'YAC/rec', 'aDOT', 'Air yds', 'Sep at throw', 'Sep at catch', 'Contested', 'Lob catches', 'LNG'], ids.map(function (id) {
        var b = box(id);
        var ps = D.passes.filter(function (p) { return p.target === id && !p.conv; });
        var st = ps.filter(function (p) { return p.sepT != null; });
        var con = ps.filter(function (p) { return p.sepA != null && p.sepA < 1.5; });
        var conC = con.filter(function (p) { return p.result === 'COMPLETE' || p.result === 'TD'; });
        var gr = GR.rec[id] || {};
        return { cells: [plink(id), gcell(gr.overall), gcell(gr.route), gcell(gr.hands), gcell(gr.yac), n0(b.TARGET), n0(b.RECEPTION), pct(n0(b.RECEPTION), b.TARGET), n0(b.RECEIVING_YARDS), n0(b.RECEIVING_TD), n0(b.YAC), b.RECEPTION ? f1(b.YAC / b.RECEPTION) : '-', f1(b.TADOT), f1(b.TAIR), st.length ? f1(st.reduce(function (a, p) { return a + p.sepT; }, 0) / st.length) : '-', f1(b.SEP_AVG), conC.length + '/' + con.length, b.LOB_ATT ? n0(b.LOB_CATCH) + '/' + b.LOB_ATT + ' (' + pct(n0(b.LOB_CATCH), b.LOB_ATT) + ')' : '-', n0(b.REC_LONG)] };
      }));
    w.appendChild(tc);
    var rids = Object.keys(GR.rec).sort(function (a, b) { return GR.rec[b].overall - GR.rec[a].overall; });
    if (rids.length) w.appendChild(gradeCard('rec', rids, 'Receiver grades', GRADE_NOTE + ' Route is how open they got, Hands is catching the ball and winning contested throws, YAC is what they did after the catch.', [['route', 'Route'], ['hands', 'Hands'], ['yac', 'After catch']]));
    var rc = el('div', 'card tk-card');
    var head = el('div', 'tk-card-head');
    head.innerHTML = '<div><h2 class="tk-h">Route chart</h2><p class="tk-sub">Every route run on a targeted throw, from the snap until the ball arrived. Green after the catch. Offense moving up.</p></div>';
    var body = el('div', 'tk-grid-2');
    rc.appendChild(head);
    rc.appendChild(body);
    head.appendChild(seg(ids.map(function (id) { return [id, esc(nm(id))]; }), ids[0], draw));
    w.appendChild(rc);
    function draw(id) {
      body.innerHTML = '<div class="tk-loading">Loading tracking data</div>';
      tracks(function (T) {
        var ps = D.passes.filter(function (p) { return p.target === id && !p.conv; });
        var W = 460, Hh = 540, latMax = 22, airMin = -15, airMax = 75;
        ps.forEach(function (p) { if (p.depth != null) airMax = Math.max(airMax, Math.min(110, Math.ceil((p.depth + 8) / 10) * 10)); });
        function X(l) { return W / 2 + l / latMax * (W / 2 - 16); }
        function Y(a) { return 12 + (Hh - 30) * (1 - (a - airMin) / (airMax - airMin)); }
        var g = '<rect width="' + W + '" height="' + Hh + '" fill="#1e3527" rx="4"/>';
        for (var a = -10; a <= airMax; a += 10) g += '<line x1="8" x2="' + (W - 8) + '" y1="' + Y(a) + '" y2="' + Y(a) + '" stroke="rgba(255,255,255,.14)"/>' + (a ? '<text x="14" y="' + (Y(a) - 3) + '" fill="rgba(255,255,255,.45)" font-size="10">' + (a > 0 ? '+' : '') + a + '</text>' : '');
        g += '<line x1="8" x2="' + (W - 8) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="#3f6fe6" stroke-width="2"/>';
        ps.forEach(function (p) {
          var r = PLAYS[p.play];
          var s = T && T[p.play] && T[p.play].p[id];
          if (!s) return;
          var t1 = p.ttt + p.hang, pre = '', post = '';
          for (var i = 0; i < s.t.length; i++) {
            var l = -s.x[i] * r.dir, d = (s.z[i] - r.los) * r.dir;
            l = Math.max(-latMax, Math.min(latMax, l)); d = Math.max(airMin, Math.min(airMax, d));
            var pt = X(l).toFixed(1) + ' ' + Y(d).toFixed(1);
            if (s.t[i] <= t1) pre += (pre ? ' L' : 'M') + pt;
            else if (p.result === 'COMPLETE' || p.result === 'TD') post += (post ? ' L' : 'M') + pt;
          }
          var c = RES_COL[p.result];
          g += '<g style="cursor:pointer" data-play="' + p.play + '"><title>' + esc(qname(r.q) + ' ' + clock(r.clk) + ': ' + resText(p.result) + ', ' + f1(p.air) + ' air yds') + '</title><path d="' + pre + '" fill="none" stroke="' + (p.result === 'INCOMPLETE' ? 'rgba(255,255,255,.55)' : c) + '" stroke-width="2"/>' +
            (post ? '<path d="' + post + '" fill="none" stroke="#45c486" stroke-width="1.5" stroke-dasharray="4 3" opacity=".8"/>' : '') +
            (p.to ? '<circle cx="' + X(Math.max(-latMax, Math.min(latMax, p.lat))) + '" cy="' + Y(Math.max(airMin, Math.min(airMax, p.depth))) + '" r="5" fill="' + c + '" stroke="#0e0f11"/>' : '') + '</g>';
        });
        var tbl = table(['Play', 'Result', 'Air', 'Yds', 'YAC', 'Sep at throw', 'Sep at catch', 'Covered by'], ps.map(function (p) {
          var r = PLAYS[p.play];
          return { attrs: ' class="click" data-play="' + p.play + '"', cells: [qname(r.q) + ' ' + clock(r.clk), '<span class="tk-res ' + resCls(p.result) + '">' + resText(p.result) + '</span>', f1(p.air), p.yds, p.yac, f1(p.sepT), f1(p.sepA), p.defender ? esc(nm(p.defender)) : '-'] };
        }));
        body.innerHTML = '<div><svg class="tk-chart" viewBox="0 0 ' + W + ' ' + Hh + '" style="max-width:' + W + 'px;margin:0 auto">' + g + '</svg></div><div>' + tbl + '</div>';
      });
    }
    draw(ids[0]);
  };

  builders.defense = function (root) {
    var w = el('div', 'wrap');
    root.appendChild(w);
    sides().forEach(function (s) {
      var ids = teamPlayers(s).map(function (p) { return p.id; });
      var c = el('div', 'card tk-card');
      var h = '<h2 class="tk-team-title"><span class="tk-chip" style="--c:' + col(s) + '"></span>' + esc(TEAM[s].name) + ' defense</h2>';
      var gids = ids.filter(function (id) { return GR.def[id]; }).sort(function (a, b) { return GR.def[b].overall - GR.def[a].overall; });
      if (gids.length) h += '<div class="tk-tbl-label">Grades</div>' + table(['Player', 'Overall', 'Coverage', 'Pass rush', 'Tackling', 'Graded plays'], gids.map(function (id) {
        var g = GR.def[id];
        return { cells: [plink(id), gcell(g.overall), gcell(g.coverage), gcell(g.rush), gcell(g.tackling), g.n] };
      }));
      var cov = ids.map(function (id) {
        var ps = D.passes.filter(function (p) { return p.defender === id && !p.conv; });
        var b = box(id);
        var cm = ps.filter(function (p) { return p.result === 'COMPLETE' || p.result === 'TD'; });
        var td = ps.filter(function (p) { return p.result === 'TD'; }).length;
        var it = ps.filter(function (p) { return p.result === 'INTERCEPTED'; }).length;
        var yds = cm.reduce(function (a, p) { return a + p.yds; }, 0);
        var sep = ps.filter(function (p) { return p.sepA != null; });
        var rating = null;
        if (ps.length) {
          var A = Math.max(0, Math.min(2.375, (cm.length / ps.length - 0.3) * 5)), B = Math.max(0, Math.min(2.375, (yds / ps.length - 3) * 0.25)), C = Math.max(0, Math.min(2.375, td / ps.length * 20)), E = Math.max(0, Math.min(2.375, 2.375 - it / ps.length * 25));
          rating = (A + B + C + E) / 6 * 100;
        }
        return { id: id, n: ps.length, cells: [plink(id), ps.length, cm.length, pct(cm.length, ps.length), yds, td, n0(b.DEF_INT), n0(b.SWAT), b.LOB_DEF ? n0(b.LOB_WON) + '/' + b.LOB_DEF : '-', f1(rating), sep.length ? f1(sep.reduce(function (a, p) { return a + p.sepA; }, 0) / sep.length) : '-'] };
      }).filter(function (r) { return r.n || box(r.id).DEF_INT || box(r.id).SWAT || box(r.id).LOB_DEF; }).sort(function (a, b) { return b.n - a.n; });
      h += '<div class="tk-tbl-label">Coverage</div>' + (cov.length ? table(['Player', 'TGT', 'CMP', 'CMP %', 'YDS', 'TD', 'INT', 'PD', 'Lobs won', 'RTG allowed', 'Sep allowed'], cov) : '<p class="tk-empty">No targets against.</p>');
      var rush = ids.map(function (id) {
        var b = box(id);
        var pt = PLAYS.filter(function (r) { return r.press && r.press.indexOf(id) >= 0 && r.presstime != null; });
        var avg = pt.length ? pt.reduce(function (a, r) { return a + r.presstime; }, 0) / pt.length / 1000 : null;
        var sk = PLAYS.filter(function (r) { return r.sacker === id && r.sacktime != null; });
        var fs = sk.length ? Math.min.apply(null, sk.map(function (r) { return r.sacktime; })) / 1000 : null;
        return { id: id, k: n0(b.PRESSURE_CREATED) + n0(b.SACK) + n0(b.BLITZ) + n0(b.QB_HIT), cells: [plink(id), n0(b.PRESSURE_CREATED), n0(b.SACK), n0(b.QB_HIT), n0(b.BLITZ), n0(b.PANCAKE), n0(b.SAFETY), avg == null ? '-' : f2(avg) + 's', fs == null ? '-' : f2(fs) + 's'] };
      }).filter(function (r) { return r.k; }).sort(function (a, b) { return b.k - a.k; });
      h += '<div class="tk-tbl-label">Pass rush</div>' + (rush.length ? table(['Player', 'Pressures', 'Sacks', 'QB hits', 'Blitzes', 'Pancakes', 'Safeties', 'Avg time to pressure', 'Fastest sack'], rush) : '<p class="tk-empty">No pass rush stats.</p>');
      var tk = ids.filter(function (id) { var b = box(id); return b.TACKLE || b.ST_TKL; }).sort(function (a, b) { return n0(box(b).TACKLE) - n0(box(a).TACKLE); });
      h += '<div class="tk-tbl-label">Tackling</div>' + table(['Player', 'Tackles', 'Special teams', 'INT return yds'], tk.map(function (id) {
        var b = box(id);
        return { cells: [plink(id), n0(b.TACKLE), n0(b.ST_TKL), n0(b.INT_YDS)] };
      }));
      c.innerHTML = h;
      w.appendChild(c);
    });
    var dids = Object.keys(GR.def).sort(function (a, b) { return GR.def[b].overall - GR.def[a].overall; });
    if (dids.length) w.appendChild(gradeCard('def', dids, 'Defender grades', GRADE_NOTE + ' Coverage counts targets, catches and yards allowed, tight coverage, breakups and picks. Pass rush counts pressures, hits, sacks and pancakes. Tackling counts tackles.', [['coverage', 'Coverage'], ['rush', 'Pass rush'], ['tackling', 'Tackling']]));
    w.appendChild(el('p', 'tk-note', 'The covering defender is the one the game assigned to the throw, or the closest defender to the target when the ball arrived. Avg time to pressure counts from the snap.'));
  };

  builders.movement = function (root) {
    var w = el('div', 'wrap');
    root.appendChild(w);
    var ids = Object.keys(D.tracking).sort(function (a, b) { return D.tracking[b].dist - D.tracking[a].dist; });
    var maxDist = Math.max.apply(null, ids.map(function (id) { return D.tracking[id].dist; }).concat([1]));
    var tc = el('div', 'card tk-card');
    tc.innerHTML = '<div class="tk-card-head"><div><h2 class="tk-h">Distance covered</h2><p class="tk-sub">Ground covered from the snap to the whistle on every play. A jump counts when a player leaves the ground by more than half a block.</p></div></div>' +
      table(['Player', 'Pos', 'Plays', 'Distance', 'Per play', 'Time moving', 'Jumps', 'Jumps per play'], ids.map(function (id) {
        var t = D.tracking[id];
        return { cells: [plink(id), '<span class="tk-pos">' + esc((P[id] || {}).pos || '') + '</span>', t.plays, '<span class="tk-hbar" style="width:' + (t.dist / maxDist * 90) + 'px;--c:' + pcol(id) + '"></span>' + Number(t.dist).toLocaleString() + ' yds', f1(t.per) + ' yds', clock(t.moving), n0(t.jumps), f1(n0(t.jumps) / (t.plays || 1))] };
      }));
    w.appendChild(tc);

    var hc = el('div', 'card tk-card');
    var head = el('div', 'tk-card-head');
    head.innerHTML = '<div><h2 class="tk-h">Where they played</h2><p class="tk-sub">Time spent in each spot on the field, lined up to the line of scrimmage with the offense moving up. Covers every snap the player was on the field.</p></div>';
    var body = el('div', 'tk-heat-wrap');
    hc.appendChild(head);
    var sel = el('select', 'tk-select');
    ids.slice().sort(function (a, b) { return nm(a).localeCompare(nm(b)); }).forEach(function (id) { var o = el('option', '', esc(nm(id)) + ' (' + esc(TEAM[side(id)].abbr) + ')'); o.value = id; sel.appendChild(o); });
    head.appendChild(sel);
    hc.appendChild(body);
    w.appendChild(hc);
    function draw(id) {
      var t = D.tracking[id];
      var cw = 18, ch = 36, s = 12;
      var cv = el('canvas', 'tk-heat');
      cv.width = cw * s; cv.height = ch * s;
      var c = cv.getContext('2d');
      c.fillStyle = '#1e3527'; c.fillRect(0, 0, cv.width, cv.height);
      var mx = Math.max.apply(null, t.heat) || 1;
      var rgb = hex(pcol(id));
      for (var gz = 0; gz < ch; gz++) for (var gx = 0; gx < cw; gx++) {
        var v = t.heat[gz * cw + gx];
        if (!v) continue;
        var a = Math.pow(v / mx, 0.5);
        c.fillStyle = 'rgba(' + Math.round(255 * a + rgb[0] * (1 - a)) + ',' + Math.round(220 * a + rgb[1] * (1 - a)) + ',' + Math.round(90 * a + rgb[2] * (1 - a)) + ',' + (0.25 + a * 0.75) + ')';
        c.fillRect(gx * s, (ch - 1 - gz) * s, s, s);
      }
      c.strokeStyle = 'rgba(255,255,255,.18)';
      for (var yd = -20; yd <= 52; yd += 10) { var y = (ch - (yd + 20) / 2) * s; c.beginPath(); c.moveTo(0, y); c.lineTo(cv.width, y); c.stroke(); }
      c.strokeStyle = '#3f6fe6'; c.lineWidth = 2;
      var ly = (ch - 10) * s; c.beginPath(); c.moveTo(0, ly); c.lineTo(cv.width, ly); c.stroke();
      c.fillStyle = 'rgba(255,255,255,.6)'; c.font = '10px Inter, sans-serif';
      c.fillText('LOS', 4, ly - 4);
      [10, 20, 30, 40].forEach(function (yd) { c.fillText('+' + yd, 4, (ch - (yd + 20) / 2) * s - 3); });
      var Z = t.zones, tot = Z.reduce(function (a, b) { return a + b; }, 0) || 1;
      var p = P[id] || {};
      var roles = Object.keys(p.roles || {}).map(function (r) { return r + ' ' + p.roles[r]; }).join(', ');
      var info = el('div', 'tk-zones');
      info.innerHTML = '<div style="margin-bottom:6px">' + plink(id) + '<p class="tk-sub">Snaps by role: ' + esc(roles || 'none') + '</p></div>' +
        [['Behind the line', Z[0]], ['0 to 9 yds past', Z[1]], ['10 to 19 yds past', Z[2]], ['20+ yds past', Z[3]]].map(function (z) {
          return '<div class="tk-zone"><span>' + z[0] + '</span><span class="bar"><span style="width:' + (z[1] / tot * 100) + '%"></span></span><span class="n">' + Math.round(z[1] / tot * 100) + '%</span></div>';
        }).join('') +
        '<div class="tk-kv" style="margin-top:14px"><div><span class="k">Distance</span><span class="v">' + Number(t.dist).toLocaleString() + ' yds</span></div><div><span class="k">Plays</span><span class="v">' + t.plays + '</span></div><div><span class="k">Per play</span><span class="v">' + f1(t.per) + ' yds</span></div></div>';
      body.innerHTML = '';
      body.appendChild(cv);
      body.appendChild(info);
    }
    sel.addEventListener('change', function () { draw(sel.value); });
    sel.value = ids[0];
    draw(ids[0]);
  };
  function hex(h) { h = (h || '#888888').replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }

  builders.drives = function (root) {
    var w = el('div', 'wrap');
    root.appendChild(w);
    var Dv = D.drives;
    var c = el('div', 'card tk-card');
    var chart = '<div class="tk-drive-chart">' + Dv.map(function (d, i) {
      var a = Math.max(0, Math.min(100, d.own)), b = Math.max(0, Math.min(100, d.endOwn));
      var lo = Math.min(a, b), hi = Math.max(a, b);
      return '<button class="tk-drow" data-play="' + d.start + '"><span class="n">' + (i + 1) + '</span><span class="tk-dfield"><span class="mid"></span><span class="seg" style="--c:' + col(d.team) + ';left:' + lo + '%;width:' + (hi - lo) + '%"></span></span><span class="r ' + (d.result === 'Touchdown' ? 'td' : '') + '">' + esc(d.result) + '</span></button>';
    }).join('') + '</div>';
    c.innerHTML = '<div class="tk-card-head"><div><h2 class="tk-h">Drive chart</h2><p class="tk-sub">Each bar runs from where the drive started to where it ended, with every offense moving left to right. Click to watch the drive.</p></div><div class="tk-legend"><span><i style="background:' + G.away.color + '"></i>' + esc(G.away.name) + '</span><span><i style="background:' + G.home.color + '"></i>' + esc(G.home.name) + '</span></div></div>' + chart;
    w.appendChild(c);
    var t = el('div', 'card tk-card');
    t.innerHTML = '<div class="tk-card-head"><h2 class="tk-h">Every drive</h2></div>' + table(['#', 'Team', 'Qtr', 'Start', 'Field position', 'Plays', 'Yards', 'First downs', 'Clock used', 'Result', 'Pts'], Dv.map(function (d, i) {
      return { attrs: ' class="click" data-play="' + d.start + '"', cells: [i + 1, '<span class="tk-team-cell"><span class="tk-chip" style="--c:' + col(d.team) + '"></span>' + esc(TEAM[d.team].abbr) + '</span>', qname(d.q), clock(d.clk), esc(d.startYL), d.plays, d.yards, d.first, clock(d.dur), esc(d.result), d.pts || ''] };
    }));
    w.appendChild(t);
    var avg = {};
    sides().forEach(function (s) {
      var ds = Dv.filter(function (d) { return d.team === s; });
      avg[s] = {
        n: ds.length, start: ds.length ? ds.reduce(function (a, d) { return a + d.own; }, 0) / ds.length : 0,
        pts: ds.reduce(function (a, d) { return a + (d.pts || 0); }, 0), td: ds.filter(function (d) { return d.result === 'Touchdown'; }).length,
        yds: ds.length ? ds.reduce(function (a, d) { return a + d.yards; }, 0) / ds.length : 0,
        plays: ds.length ? ds.reduce(function (a, d) { return a + d.plays; }, 0) / ds.length : 0,
        three: ds.filter(function (d) { return d.plays <= 3 && d.result !== 'Touchdown'; }).length
      };
    });
    var s = el('div', 'card tk-card');
    s.innerHTML = '<div class="tk-card-head"><h2 class="tk-h">Drive summary</h2></div>' + cmpRows([
      ['Drives', avg.away.n, avg.home.n],
      ['Touchdown drives', avg.away.td, avg.home.td],
      ['Points per drive', avg.away.n ? avg.away.pts / avg.away.n : 0, avg.home.n ? avg.home.pts / avg.home.n : 0, f2],
      ['Avg start (own yard line)', avg.away.start, avg.home.start, f1],
      ['Avg yards per drive', avg.away.yds, avg.home.yds, f1],
      ['Avg plays per drive', avg.away.plays, avg.home.plays, f1],
      ['Three plays or fewer, no score', avg.away.three, avg.home.three, null, 'low']
    ]);
    w.appendChild(s);
  };

  var Replay = {
    cur: null, t: 0, playing: false, speed: 1, last: 0, opts: { trails: true, names: true, paths: false, auto: true, follow: true, view3d: true }, filter: 'all',
    init: function (root) {
      var R = this;
      var w = el('div', 'wrap');
      root.appendChild(w);
      var g = el('div', 'tk-grid-main');
      w.appendChild(g);
      var left = el('div');
      left.style.display = 'grid';
      left.style.gap = '18px';
      left.style.minWidth = '0';
      g.appendChild(left);
      var fc = el('div', 'card tk-field-card');
      fc.innerHTML = '<canvas class="tk-canvas"></canvas>' +
        '<div class="tk-controls"><button class="tk-btn" data-k="prev" title="Previous play">Prev</button><button class="tk-btn primary" data-k="play">Play</button><button class="tk-btn" data-k="next" title="Next play">Next</button>' +
        '<div class="tk-scrub"><div class="tk-ticks"></div><input type="range" min="0" max="1000" step="10" value="0"></div><span class="tk-time">0.0s</span>' +
        '<select class="tk-select" data-k="speed"><option value="0.25">0.25x</option><option value="0.5">0.5x</option><option value="1" selected>1x</option><option value="2">2x</option><option value="4">4x</option></select></div>' +
        '<div class="tk-toggles"><label><input type="checkbox" data-o="view3d" checked> 3D view</label><span class="tk-seg tk-views"><button data-v="side" class="on">Sideline</button><button data-v="behind">Behind offense</button><button data-v="top">Overhead</button></span><select class="tk-pov" aria-label="Player view"><option value="">Player view: off</option>' + Object.keys(P).sort(function (a, b) { return nm(a).localeCompare(nm(b)); }).map(function (id) { return '<option value="' + id + '">' + esc(nm(id)) + ' POV</option>'; }).join('') + '</select><label><input type="checkbox" data-o="follow" checked> Follow the action</label><label><input type="checkbox" data-o="trails" checked> Trails</label><label><input type="checkbox" data-o="names" checked> Names</label><label><input type="checkbox" data-o="paths"> Full paths</label><label><input type="checkbox" data-o="auto" checked> Play next automatically</label></div>' +
        '<div class="tk-legend"><span><i style="background:#3f6fe6"></i>Line of scrimmage</span><span><i style="background:#e8b54d"></i>Line to gain</span><span><i style="background:#fff;height:10px;width:10px;border-radius:50%"></i>Ball carrier ring</span><span><i style="background:#e9c547;height:3px;width:14px"></i>Ball (spectral arrow), larger when higher</span><span><i style="background:transparent;border:2px solid #e8b54d;height:10px;width:10px;border-radius:50%"></i>Swat</span></div>';
      left.appendChild(fc);
      var info = el('div', 'card tk-card tk-playhead');
      left.appendChild(info);
      var bottom = el('div', 'tk-grid-2');
      left.appendChild(bottom);
      var onf = el('div', 'card tk-card');
      var evc = el('div', 'card tk-card');
      bottom.appendChild(onf);
      bottom.appendChild(evc);
      var right = el('div', 'card tk-card');
      right.style.position = 'sticky';
      right.style.top = '120px';
      g.appendChild(right);
      var rh = el('div', 'tk-card-head');
      rh.innerHTML = '<div><h2 class="tk-h">Play-by-play</h2><p class="tk-sub">' + PLAYS.length + ' plays</p></div>';
      right.appendChild(rh);
      var f = seg([['all', 'All'], ['score', 'Scores'], ['pass', 'Passes'], ['lob', 'Lobs'], ['fifty', '50/50'], ['stride', 'Stride'], ['big', '20+ yds'], ['turnover', 'Turnovers'], ['sack', 'Sacks'], ['kick', 'Kicks']], 'all', function (k) { R.filter = k; R.list(); });
      f.style.marginBottom = '10px';
      right.appendChild(f);
      var pl = el('div', 'tk-plist');
      right.appendChild(pl);
      R.cv = fc.querySelector('canvas');
      R.ctx = R.cv.getContext('2d');
      R.range = fc.querySelector('input[type=range]');
      R.ticks = fc.querySelector('.tk-ticks');
      R.timeEl = fc.querySelector('.tk-time');
      R.playBtn = fc.querySelector('[data-k=play]');
      R.info = info; R.onf = onf; R.evc = evc; R.pl = pl;
      R.playBtn.addEventListener('click', function () { R.toggle(); });
      fc.querySelector('[data-k=prev]').addEventListener('click', function () { R.step(-1); });
      fc.querySelector('[data-k=next]').addEventListener('click', function () { R.step(1); });
      fc.querySelector('[data-k=speed]').addEventListener('change', function (e) { R.speed = +e.target.value; });
      R.range.addEventListener('input', function () { R.t = +R.range.value; R.pause(); R.draw(); });
      fc.querySelectorAll('[data-o]').forEach(function (c) { c.addEventListener('change', function () { R.opts[c.getAttribute('data-o')] = c.checked; if (c.getAttribute('data-o') === 'view3d') { fc.querySelector('.tk-views').hidden = !c.checked; fc.querySelector('.tk-pov').hidden = !c.checked; } if (c.getAttribute('data-o') === 'follow' || c.getAttribute('data-o') === 'view3d') R.resize(); else R.draw(); }); });
      fc.querySelectorAll('[data-v]').forEach(function (bt) { bt.addEventListener('click', function () { fc.querySelectorAll('[data-v]').forEach(function (x) { x.classList.toggle('on', x === bt); }); R.pov = null; fc.querySelector('.tk-pov').value = ''; R.preset(bt.getAttribute('data-v')); }); });
      var povSel = fc.querySelector('.tk-pov');
      povSel.addEventListener('change', function () { R.pov = povSel.value || null; R.povYaw = 0; R.povPitch = null; R.povF = null; fc.querySelectorAll('[data-v]').forEach(function (x) { x.classList.toggle('on', !R.pov && x.getAttribute('data-v') === 'side'); }); if (!R.pov) R.preset('side'); else R.draw(); });
      R.cv.style.touchAction = 'pan-y';
      pl.addEventListener('click', function (e) { var b = e.target.closest('[data-play]'); if (b) R.select(+b.getAttribute('data-play'), true); });
      evc.addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (b) { R.t = +b.getAttribute('data-t'); R.pause(); R.draw(); } });
      document.addEventListener('keydown', function (e) {
        if (panes.replay && panes.replay.hidden) return;
        if (/input|select|textarea/i.test((e.target || {}).tagName || '') && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
        if (e.key === ' ') { e.preventDefault(); R.toggle(); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); R.t = Math.min(R.dur, R.t + 1000); R.draw(); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); R.t = Math.max(0, R.t - 1000); R.draw(); }
        else if (e.key === 'ArrowDown' || e.key === 'n') { e.preventDefault(); R.step(1); }
        else if (e.key === 'ArrowUp' || e.key === 'p') { e.preventDefault(); R.step(-1); }
      });
      window.addEventListener('resize', function () { R.resize(); });
      R.bind3d();
      R.list();
      R.resize();
      var start = R.cur != null ? R.cur : 0;
      R.cur = null;
      R.select(start, false);
      tracks(function () { R.draw(); R.panels(); });
    },
    visible: function () {
      var f = this.filter;
      return PLAYS.filter(function (r) { return f === 'all' || r.tags.indexOf(f) >= 0; });
    },
    list: function () {
      var R = this, h = '', lastQ = null;
      R.visible().forEach(function (r) {
        if (r.q !== lastQ) { h += '<div class="tk-pq">' + (r.q > (G.rules.periods || 4) ? 'Overtime' : ord(r.q) + ' quarter') + '</div>'; lastQ = r.q; }
        var sc = r.ph || r.pa;
        h += '<button class="tk-prow' + (sc ? ' score' : '') + (r.i === R.cur ? ' on' : '') + '" data-play="' + r.i + '" style="--c:' + col(r.off) + '"><span class="bar"></span><span class="when">' + clock(r.clk) + '<br>' + esc(TEAM[r.off].abbr) + '</span><span class="what"><b style="font-weight:600;color:var(--text-2)">' + esc(ddText(r)) + (r.phase === 'NORMAL' ? ' at ' + esc(r.yl) : '') + '</b><br>' + esc(r.desc) + (sc ? '<span class="sc">' + esc(G.away.abbr) + ' ' + (r.as + r.pa) + ', ' + esc(G.home.abbr) + ' ' + (r.hs + r.ph) + '</span>' : '') + '</span></button>';
      });
      R.pl.innerHTML = h || '<p class="tk-empty" style="padding:12px">No plays match.</p>';
    },
    select: function (i, scroll) {
      var R = this;
      if (i == null || !PLAYS[i]) return;
      if (!R.cv) { R.cur = i; return; }
      R.cur = i;
      R.t = 0;
      R.dur = Math.max(1000, PLAYS[i].dur || 1000);
      R.range.max = R.dur;
      R.pl.querySelectorAll('.tk-prow').forEach(function (b) { b.classList.toggle('on', +b.getAttribute('data-play') === i); });
      var on = R.pl.querySelector('.tk-prow.on');
      if (on && scroll) { var top = on.offsetTop - R.pl.offsetTop - 80; R.pl.scrollTo({ top: top, behavior: 'smooth' }); }
      R.ticks.innerHTML = PLAYS[i].events.filter(function (e) { return /PASS_RELEASE|KICK_RELEASE|CATCH_CONFIRMED|TACKLE|TOUCHDOWN|SACK|SAFETY|SWAT|PRESSURE|POSSESSION/.test(e[1]); }).map(function (e) {
        return '<i class="' + (/TOUCHDOWN|SACK|SAFETY|CATCH_CONFIRMED/.test(e[1]) ? 'k' : '') + '" style="left:' + (e[0] / R.dur * 100) + '%"></i>';
      }).join('');
      R.carriers = R.carrierTimeline(PLAYS[i]);
      if (location.hash.indexOf('#replay') === 0) history.replaceState(null, '', '#replay/' + i);
      R.panels();
      R.draw();
      if (scroll === true && R.playing === false && R.opts.auto && R.wasPlaying) R.play();
    },
    carrierTimeline: function (r) {
      var out = [[0, r.qb]];
      r.events.forEach(function (e) {
        if (e[1] === 'SNAP') out.push([e[0], e[2]]);
        else if (e[1] === 'POSSESSION') out.push([e[0], e[2]]);
        else if (e[1] === 'PASS_RELEASE' || e[1] === 'KICK_RELEASE') out.push([e[0], null]);
      });
      return out;
    },
    marks: function (r, t) {
      var qb = r.parts.find(function (x) { return x[1] === 'QB'; });
      var rel = r.events.find(function (e) { return e[1] === 'PASS_RELEASE' || e[1] === 'KICK_RELEASE'; });
      var sw = r.events.filter(function (e) { return e[1] === 'SWAT' && e[0] <= t; }).map(function (e) { return e[2]; });
      return { qb: qb ? qb[0] : null, loaded: !rel || t < rel[0], swat: sw };
    },
    skin: function (id) {
      var R = this;
      R.skins = R.skins || {};
      var sk = R.skins[id];
      if (sk === undefined) {
        sk = R.skins[id] = null;
        var img = new Image(), name = nm(id), tried = false;
        img.onload = function () { if (img.naturalWidth === 64) { R.skins[id] = img; if (!R.playing && R.opts.view3d) R.draw(); } };
        img.onerror = function () { if (!tried && name && name.charAt(0) !== '.') { tried = true; img.src = 'https://mc-heads.net/skin/' + encodeURIComponent(name); } };
        img.src = 'https://mc-heads.net/skin/' + id.replace(/-/g, '');
      }
      return sk;
    },
    facing: function (T, id, t, p, r) {
      var R = this;
      R.face = R.face || {};
      var prev = R.face[id], fr0 = R.facingRole(T, id, t, p, r);
      if (fr0) { R.face[id] = fr0; return fr0; }
      var a = at(T.p[id], t - 150), b = at(T.p[id], t + 150), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz);
      var f = l > 0.25 ? [dx / l, dz / l] : (prev || [0, ((R.sideMap && R.sideMap[id]) === r.off ? 1 : -1) * (r.dir || 1)]);
      R.face[id] = f;
      return f;
    },
    stride: function (T, id, t) {
      var a = at(T.p[id], t - 100), b = at(T.p[id], t + 100), sp = Math.hypot(b.x - a.x, b.z - a.z) * 5;
      return Math.sin(t / 90) * Math.min(1, sp / 6) * 0.8;
    },
    fieldTex: function (negOwner) {
      var R = this, b = G.bounds;
      R.texCache = R.texCache || {};
      if (R.texCache[negOwner]) return R.texCache[negOwner];
      var B = 4, K = 8, fx0 = b.minX - b.ox, fx1 = b.maxX - b.ox, z0 = b.minZ - b.oz, z1 = b.maxZ - b.oz;
      var u0 = Math.floor(z0) - B, v0 = Math.floor(fx0) - B, nu = Math.ceil(z1) + B - u0, nv = Math.ceil(fx1) + B - v0;
      var cv = document.createElement('canvas'); cv.width = nu * K; cv.height = nv * K;
      var g = cv.getContext('2d'), seed = 7;
      function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
      var WOOL = [[233, 236, 236], [240, 118, 19], [189, 68, 179], [58, 175, 217], [248, 198, 39], [112, 185, 25], [237, 141, 172], [62, 68, 71], [142, 142, 134], [21, 137, 145], [121, 42, 172], [53, 57, 157], [114, 71, 40], [84, 109, 27], [160, 39, 34], [20, 21, 25]];
      function wool(team) { var c0 = hex(col(team)), best = WOOL[0], bd = 1e9; WOOL.forEach(function (w) { var d = (w[0] - c0[0]) * (w[0] - c0[0]) * 2 + (w[1] - c0[1]) * (w[1] - c0[1]) * 4 + (w[2] - c0[2]) * (w[2] - c0[2]) * 3; if (d < bd) { bd = d; best = w; } }); return best; }
      var GRASS = [[78, 128, 48], [88, 140, 56], [72, 118, 43], [95, 147, 62], [83, 134, 52]];
      var WHITE = [207, 213, 214];
      function block(bu, bv, kind, base) {
        for (var i = 0; i < K; i++) for (var j = 0; j < K; j++) {
          var cc;
          if (kind === 'grass') cc = GRASS[Math.floor(rnd() * GRASS.length)];
          else { var n = (rnd() - 0.5) * (kind === 'wool' ? 22 : 8); cc = [base[0] + n, base[1] + n, base[2] + n]; }
          g.fillStyle = 'rgb(' + Math.round(cc[0]) + ',' + Math.round(cc[1]) + ',' + Math.round(cc[2]) + ')';
          g.fillRect(bu * K + i, bv * K + j, 1, 1);
        }
      }
      var DIG = { 0: ['111', '101', '101', '101', '111'], 1: ['010', '110', '010', '010', '111'], 2: ['111', '001', '111', '100', '111'], 3: ['111', '001', '111', '001', '111'], 4: ['101', '101', '111', '001', '001'], 5: ['111', '100', '111', '001', '111'] };
      var numCells = {};
      for (var yd = -40; yd <= 40; yd += 10) {
        var txt = String(50 - Math.abs(yd)), wdt = txt.length * 4 - 1, su = Math.round(yd - wdt / 2);
        [Math.round(fx0) + 2, Math.round(fx1) - 7].forEach(function (sv, side2) {
          for (var k = 0; k < txt.length; k++) {
            var bm = DIG[txt.charAt(k)];
            for (var rr = 0; rr < 5; rr++) for (var cc2 = 0; cc2 < 3; cc2++) {
              var ch = side2 ? bm[4 - rr].charAt(2 - cc2) : bm[rr].charAt(cc2);
              var uu = side2 ? su + wdt - 1 - (k * 4 + cc2) : su + k * 4 + cc2;
              if (ch === '1') numCells[uu + ',' + (side2 ? sv + rr : sv + 4 - rr)] = 1;
            }
          }
        });
      }
      var posOwner = negOwner === 'home' ? 'away' : 'home', wn = wool(negOwner), wp = wool(posOwner);
      for (var a = 0; a < nu; a++) for (var bb = 0; bb < nv; bb++) {
        var z = u0 + a + 0.5, x = v0 + bb + 0.5, kind = 'grass', base = null;
        var inside = z > z0 && z < z1 && x > fx0 && x < fx1;
        if (inside) {
          if (z < -50) { kind = 'wool'; base = wn; }
          else if (z > 50) { kind = 'wool'; base = wp; }
          if (z > -50.5 && z < 50.5 && Math.abs(((z - 0.5) % 5 + 5) % 5) < 1e-6) { kind = 'concrete'; base = WHITE; }
          if (numCells[Math.floor(z) + ',' + Math.floor(x)]) { kind = 'concrete'; base = WHITE; }
        }
        if (!inside && (z > z0 - 1 && z < z1 + 1 && x > fx0 - 1 && x < fx1 + 1)) { kind = 'concrete'; base = WHITE; }
        block(a, nv - 1 - bb, kind, base);
      }
      var tex = { cv: cv, u0: u0, v0: v0, nu: nu, nv: nv, K: K };
      R.texCache[negOwner] = tex;
      return tex;
    },
    facingRole: function (T, id, t, p, r) {
      var R = this, part = r.parts.find(function (x) { return x[0] === id; }), role = part && part[1];
      if (role !== 'OL' && role !== 'DL') return null;
      var mine = R.sideMap ? R.sideMap[id] : null, tgt = null;
      if (role === 'DL') {
        var car = R.carrierAt(t), qb = r.parts.find(function (x) { return x[1] === 'QB'; });
        var who = car && car !== id ? car : (qb ? qb[0] : null);
        if (who && T.p[who]) tgt = at(T.p[who], t);
      } else {
        var bd = 7;
        r.parts.forEach(function (x) {
          if (x[1] !== 'DL' || !T.p[x[0]] || (R.sideMap && R.sideMap[x[0]] === mine)) return;
          var q = at(T.p[x[0]], t), d = Math.hypot(q.x - p.x, q.z - p.z);
          if (d < bd) { bd = d; tgt = q; }
        });
      }
      if (!tgt) return null;
      var dx = tgt.x - p.x, dz = tgt.z - p.z, l = Math.hypot(dx, dz);
      return l > 0.3 ? [dx / l, dz / l] : null;
    },
    carrierAt: function (t) {
      var c = null;
      (this.carriers || []).forEach(function (x) { if (x[0] <= t) c = x[1]; });
      return c;
    },
    step: function (d) {
      var v = this.visible(), R = this;
      var pos = v.findIndex(function (r) { return r.i === R.cur; });
      var n = pos < 0 ? (d > 0 ? v.find(function (r) { return r.i > R.cur; }) : v.slice().reverse().find(function (r) { return r.i < R.cur; })) : v[pos + d];
      if (n) { var was = R.playing; R.select(n.i, true); if (was) R.play(); }
    },
    toggle: function () { if (this.playing) this.pause(); else { if (this.t >= this.dur) this.t = 0; this.play(); } },
    play: function () {
      var R = this;
      R.playing = true; R.wasPlaying = true; R.playBtn.textContent = 'Pause'; R.last = performance.now();
      function tick(now) {
        if (!R.playing) return;
        var dt = now - R.last; R.last = now;
        R.t += dt * R.speed;
        if (R.t >= R.dur) {
          R.t = R.dur; R.draw();
          if (R.opts.auto) {
            var v = R.visible(), pos = v.findIndex(function (r) { return r.i === R.cur; });
            if (pos >= 0 && v[pos + 1]) {
              R.pause(true);
              setTimeout(function () { if (!R.playing && R.wasPlaying) { R.select(v[pos + 1].i, true); R.play(); } }, 900);
              return;
            }
          }
          R.pause();
          return;
        }
        R.draw();
        requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    },
    pause: function (keep) { this.playing = false; if (!keep) this.wasPlaying = false; if (this.playBtn) this.playBtn.textContent = 'Play'; },
    resize: function () {
      var R = this;
      if (!R.cv) return;
      var b = G.bounds;
      R.minX = (b.minX - b.ox) - 5; R.maxX = (b.maxX - b.ox) + 5;
      R.fieldMinZ = (b.minZ - b.oz) - 4; R.fieldMaxZ = (b.maxZ - b.oz) + 4;
      R.span = R.opts.follow ? Math.min(66, R.fieldMaxZ - R.fieldMinZ) : R.fieldMaxZ - R.fieldMinZ;
      R.minZ = R.fieldMinZ; R.maxZ = R.minZ + R.span;
      var cssW = R.cv.clientWidth || 800;
      var ratio = (R.maxX - R.minX) / R.span;
      var cssH = R.opts.view3d ? Math.max(260, cssW * 0.56) : Math.max(220, cssW * ratio);
      var dpr = window.devicePixelRatio || 1;
      R.cv.width = Math.round(cssW * dpr); R.cv.height = Math.round(cssH * dpr);
      R.cv.style.height = cssH + 'px';
      R.scale = cssW / R.span;
      R.dpr = dpr;
      R.draw();
    },
    camera: function (T, r) {
      var R = this;
      var cz = r.los, n = 0, sz = 0;
      if (T) {
        Object.keys(T.p).forEach(function (id) { var p = at(T.p[id], R.t); if (p) { sz += p.z; n++; } });
        var carrier = R.carrierAt(R.t), ball = null;
        T.b.forEach(function (bt) { if (bt.t.length && R.t >= bt.t[0] && R.t <= bt.t[bt.t.length - 1]) ball = at(bt, R.t); });
        if (ball) { sz += ball.z * 4; n += 4; }
        else if (carrier && T.p[carrier]) { var cp = at(T.p[carrier], R.t); sz += cp.z * 4; n += 4; }
        if (n) cz = sz / n;
      }
      R.cz = R.cz == null || !R.playing ? cz : R.cz + (cz - R.cz) * 0.15;
      if (!R.opts.follow) { R.minZ = R.fieldMinZ; return; }
      R.minZ = Math.max(R.fieldMinZ, Math.min(R.fieldMaxZ - R.span, cz - R.span / 2));
      R.maxZ = R.minZ + R.span;
    },
    cam3: { yaw: -Math.PI / 2, pitch: 0.45, dist: 30, cz: 0 },
    preset: function (k) {
      var R = this, r = PLAYS[R.cur] || { dir: 1 };
      if (k === 'side') { R.cam3.yaw = -Math.PI / 2; R.cam3.pitch = 0.45; R.cam3.dist = 30; }
      else if (k === 'behind') { R.cam3.yaw = r.dir > 0 ? Math.PI : 0; R.cam3.pitch = 0.32; R.cam3.dist = 24; }
      else if (k === 'top') { R.cam3.yaw = -Math.PI / 2; R.cam3.pitch = 1.45; R.cam3.dist = 75; }
      R.draw();
    },
    bind3d: function () {
      var R = this, cv = R.cv, drag = null;
      cv.addEventListener('pointerdown', function (e) {
        if (!R.opts.view3d) return;
        drag = { x: e.clientX, y: e.clientY, yaw: R.cam3.yaw, pitch: R.cam3.pitch, py: R.povYaw || 0, pp: R.povPitch == null ? -0.12 : R.povPitch };
        cv.setPointerCapture(e.pointerId);
      });
      cv.addEventListener('pointermove', function (e) {
        if (!drag) return;
        if (R.pov) {
          R.povYaw = drag.py + (e.clientX - drag.x) * 0.006;
          R.povPitch = Math.max(-1.2, Math.min(0.8, drag.pp - (e.clientY - drag.y) * 0.006));
          if (!R.playing) R.draw();
          return;
        }
        R.cam3.yaw = drag.yaw - (e.clientX - drag.x) * 0.008;
        R.cam3.pitch = Math.max(0.15, Math.min(1.5, drag.pitch + (e.clientY - drag.y) * 0.006));
        document.querySelectorAll('[data-v].on').forEach(function (x) { x.classList.remove('on'); });
        if (!R.playing) R.draw();
      });
      cv.addEventListener('pointerup', function () { drag = null; });
      cv.addEventListener('pointercancel', function () { drag = null; });
      cv.addEventListener('wheel', function (e) {
        if (!R.opts.view3d) return;
        e.preventDefault();
        R.cam3.dist = Math.max(5, Math.min(160, R.cam3.dist * (e.deltaY > 0 ? 1.1 : 0.9)));
        if (!R.playing) R.draw();
      }, { passive: false });
    },
    draw3d: function () {
      var R = this, c = R.ctx, r = PLAYS[R.cur], b = G.bounds;
      c.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
      var W = R.cv.width / R.dpr, H = R.cv.height / R.dpr;
      var T = TRACKS && TRACKS[R.cur];
      R.camera(T, r);
      var GY = 1;
      var tz = R.opts.follow ? R.cz : 0, cm = R.cam3;
      var dist = R.opts.follow ? cm.dist : Math.max(cm.dist, 110);
      var tgt = [0, GY, tz];
      var cp = Math.cos(cm.pitch);
      var eye = [tgt[0] + dist * cp * Math.sin(cm.yaw), tgt[1] + dist * Math.sin(cm.pitch), tgt[2] + dist * cp * Math.cos(cm.yaw)];
      var povP = null;
      if (R.pov && T && T.p[R.pov]) {
        var pp = at(T.p[R.pov], R.t);
        if (pp) {
          var mk0 = R.marks(r, R.t), ff = R.pov === mk0.qb && mk0.loaded ? [0, r.dir || 1] : R.facing(T, R.pov, R.t, pp, r);
          R.povF = R.povF && R.playing ? [R.povF[0] + (ff[0] - R.povF[0]) * 0.15, R.povF[1] + (ff[1] - R.povF[1]) * 0.15] : ff;
          var fl = Math.hypot(R.povF[0], R.povF[1]) || 1, yo = R.povYaw || 0, ux = R.povF[0] / fl, uz = R.povF[1] / fl;
          var lx = ux * Math.cos(yo) - uz * Math.sin(yo), lz = ux * Math.sin(yo) + uz * Math.cos(yo);
          var pit = R.povPitch == null ? -0.12 : R.povPitch, eh = GY + 1.62;
          eh = Math.max(GY, pp.y || GY) + 1.62; eye = [pp.x, eh, pp.z];
          tgt = [pp.x + lx * 10 * Math.cos(pit), eh + 10 * Math.sin(pit), pp.z + lz * 10 * Math.cos(pit)];
          povP = R.pov;
        }
      }
      function sub(a, b2) { return [a[0] - b2[0], a[1] - b2[1], a[2] - b2[2]]; }
      function dot(a, b2) { return a[0] * b2[0] + a[1] * b2[1] + a[2] * b2[2]; }
      function cross(a, b2) { return [a[1] * b2[2] - a[2] * b2[1], a[2] * b2[0] - a[0] * b2[2], a[0] * b2[1] - a[1] * b2[0]]; }
      function norm(a) { var l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
      var f = norm(sub(tgt, eye)), rt = norm(cross(f, [0, 1, 0])), up = cross(rt, f);
      var focal = H / (2 * Math.tan((povP ? 40 : 25) * Math.PI / 180));
      var NEAR = 1;
      function cam(p) { var d = sub(p, eye); return [dot(d, rt), dot(d, up), dot(d, f)]; }
      function scr(q) { return [W / 2 + focal * q[0] / q[2], H / 2 - focal * q[1] / q[2], q[2]]; }
      function P(x, y, z) { var q = cam([x, y, z]); return q[2] < NEAR ? null : scr(q); }
      function tri(img, sp, tp) {
        var cx = (sp[0][0] + sp[1][0] + sp[2][0]) / 3, cy = (sp[0][1] + sp[1][1] + sp[2][1]) / 3;
        var e = sp.map(function (q) { var dx = q[0] - cx, dy = q[1] - cy, l = Math.hypot(dx, dy) || 1; return [q[0] + dx / l * 0.7, q[1] + dy / l * 0.7]; });
        var x0 = sp[0][0], y0 = sp[0][1], x1 = sp[1][0], y1 = sp[1][1], x2 = sp[2][0], y2 = sp[2][1];
        var u0 = tp[0][0], v0 = tp[0][1], u1 = tp[1][0], v1 = tp[1][1], u2 = tp[2][0], v2 = tp[2][1];
        var den = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
        if (!den) return;
        var a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / den, bq = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / den;
        var cc = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / den, d = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / den;
        var ee = x0 - a * u0 - cc * v0, f = y0 - bq * u0 - d * v0;
        c.save();
        c.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
        c.beginPath(); c.moveTo(e[0][0], e[0][1]); c.lineTo(e[1][0], e[1][1]); c.lineTo(e[2][0], e[2][1]); c.closePath(); c.clip();
        c.setTransform(R.dpr * a, R.dpr * bq, R.dpr * cc, R.dpr * d, R.dpr * ee, R.dpr * f);
        c.drawImage(img, 0, 0);
        c.restore();
      }
      function poly(pts, fill) {
        var q = pts.map(function (p) { return cam(p); }), out = [];
        for (var i = 0; i < q.length; i++) {
          var a = q[i], bb = q[(i + 1) % q.length];
          if (a[2] >= NEAR) out.push(a);
          if ((a[2] >= NEAR) !== (bb[2] >= NEAR)) {
            var t = (NEAR - a[2]) / (bb[2] - a[2]);
            out.push([a[0] + (bb[0] - a[0]) * t, a[1] + (bb[1] - a[1]) * t, NEAR]);
          }
        }
        if (out.length < 3) return;
        c.beginPath();
        out.forEach(function (o, k) { var s2 = scr(o); if (k) c.lineTo(s2[0], s2[1]); else c.moveTo(s2[0], s2[1]); });
        c.closePath(); c.fillStyle = fill; c.fill();
      }
      function seg(a, b2, stroke, w, dash) {
        var qa = cam(a), qb = cam(b2);
        if (qa[2] < NEAR && qb[2] < NEAR) return;
        if (qa[2] < NEAR) { var t = (NEAR - qa[2]) / (qb[2] - qa[2]); qa = [qa[0] + (qb[0] - qa[0]) * t, qa[1] + (qb[1] - qa[1]) * t, NEAR]; }
        if (qb[2] < NEAR) { var t2 = (NEAR - qb[2]) / (qa[2] - qb[2]); qb = [qb[0] + (qa[0] - qb[0]) * t2, qb[1] + (qa[1] - qb[1]) * t2, NEAR]; }
        var sa = scr(qa), sb = scr(qb);
        c.strokeStyle = stroke; c.lineWidth = w; c.setLineDash(dash || []);
        c.beginPath(); c.moveTo(sa[0], sa[1]); c.lineTo(sb[0], sb[1]); c.stroke(); c.setLineDash([]);
      }
      function path(pts, stroke, w, alpha, dash) {
        c.globalAlpha = alpha;
        for (var i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i], stroke, w, dash);
        c.globalAlpha = 1;
      }
      c.fillStyle = '#16251c'; c.fillRect(0, 0, W, H);
      var fx0 = b.minX - b.ox, fx1 = b.maxX - b.ox, z0 = b.minZ - b.oz, z1 = b.maxZ - b.oz;
      poly([[fx0 - 30, GY - 0.02, z0 - 30], [fx1 + 30, GY - 0.02, z0 - 30], [fx1 + 30, GY - 0.02, z1 + 30], [fx0 - 30, GY - 0.02, z1 + 30]], '#3f6b2a');
      var negOwner = r.dir === 1 ? r.off : (r.off === 'home' ? 'away' : 'home');
      var tex = R.fieldTex(negOwner), CS = 4;
      c.imageSmoothingEnabled = false;
      var cells = [];
      for (var cu = 0; cu < tex.nu; cu += CS) for (var cvv = 0; cvv < tex.nv; cvv += CS) cells.push([cu, Math.min(tex.nu, cu + CS), cvv, Math.min(tex.nv, cvv + CS), 1]);
      for (var ci = 0; ci < cells.length; ci++) {
        var cl = cells[ci], ua = cl[0], ub = cl[1], va = cl[2], vb = cl[3];
        var q00 = cam([tex.v0 + va, GY, tex.u0 + ua]), q10 = cam([tex.v0 + va, GY, tex.u0 + ub]), q01 = cam([tex.v0 + vb, GY, tex.u0 + ua]), q11 = cam([tex.v0 + vb, GY, tex.u0 + ub]);
        if (q00[2] < NEAR || q10[2] < NEAR || q01[2] < NEAR || q11[2] < NEAR) {
          if (cl[4] && Math.max(q00[2], q10[2], q01[2], q11[2]) >= NEAR) for (var su = ua; su < ub; su++) for (var sv = va; sv < vb; sv++) cells.push([su, su + 1, sv, sv + 1, 0]);
          continue;
        }
        var s00 = scr(q00), s10 = scr(q10), s01 = scr(q01), s11 = scr(q11);
        var mnx = Math.min(s00[0], s10[0], s01[0], s11[0]), mxx = Math.max(s00[0], s10[0], s01[0], s11[0]), mny = Math.min(s00[1], s10[1], s01[1], s11[1]), mxy = Math.max(s00[1], s10[1], s01[1], s11[1]);
        if (mxx < 0 || mnx > W || mxy < 0 || mny > H) continue;
        var tu = function (u) { return u * tex.K; }, tv = function (v) { return (tex.nv - v) * tex.K; };
        tri(tex.cv, [s00, s10, s11], [[tu(ua), tv(va)], [tu(ub), tv(va)], [tu(ub), tv(vb)]]);
        tri(tex.cv, [s00, s11, s01], [[tu(ua), tv(va)], [tu(ub), tv(vb)], [tu(ua), tv(vb)]]);
      }
      c.imageSmoothingEnabled = true;
      c.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
      [[-50, 'neg'], [50, 'pos']].forEach(function (g) {
        var gz = g[0] < 0 ? z0 : z1;
        var bz = gz + (g[0] < 0 ? -0.6 : 0.6);
        seg([0, GY, bz], [0, GY + 3.3, bz], '#e8b54d', 4); seg([0, GY + 3.3, bz], [0, GY + 3.3, gz], '#e8b54d', 3);
        seg([-3.1, GY + 3.3, gz], [3.1, GY + 3.3, gz], '#e8b54d', 3);
        seg([-3.1, GY + 3.3, gz], [-3.1, GY + 11, gz], '#e8b54d', 3); seg([3.1, GY + 3.3, gz], [3.1, GY + 11, gz], '#e8b54d', 3);
      });
      if (r.phase === 'NORMAL' || r.phase === 'PAT_TWO') {
        seg([fx0, GY + 0.02, r.los], [fx1, GY + 0.02, r.los], '#3f6fe6', 2.5);
        if (r.phase === 'NORMAL' && !r.goal && r.ltg !== r.los) seg([fx0, GY + 0.02, r.ltg], [fx1, GY + 0.02, r.ltg], '#e8b54d', 2.5);
      }
      R.timeEl.textContent = (R.t / 1000).toFixed(1) + 's / ' + (R.dur / 1000).toFixed(1) + 's';
      R.range.value = R.t;
      if (!T) {
        c.fillStyle = 'rgba(255,255,255,.7)'; c.font = '13px Inter, sans-serif'; c.textAlign = 'center';
        c.fillText(TRACKS === null ? 'Loading tracking data' : 'No tracking for this play', W / 2, H / 2);
        return;
      }
      var t = R.t, ids = Object.keys(T.p);
      if (R.opts.paths) ids.forEach(function (id) {
        var p = T.p[id], pts = [];
        for (var i = 0; i < p.t.length; i += 2) pts.push([p.x[i], GY + 0.03, p.z[i]]);
        path(pts, R.pc(id), 1.5, 0.35);
      });
      if (R.opts.trails) ids.forEach(function (id) {
        var p = T.p[id], i1 = idx(t, p.t), i0 = idx(Math.max(0, t - 2000), p.t), pts = [];
        for (var i = i0; i <= i1; i++) pts.push([p.x[i], GY + 0.03, p.z[i]]);
        var now = at(p, t); pts.push([now.x, GY + 0.03, now.z]);
        path(pts, R.pc(id), 2.5, 0.6);
      });
      var ballPos = null, ballTrack = null;
      T.b.forEach(function (bt) { if (bt.t.length && t >= bt.t[0] && t <= bt.t[bt.t.length - 1]) { ballPos = at(bt, t); ballTrack = bt; } });
      if (ballTrack) {
        var arc = [], shadow = [];
        for (var i = 0; i < ballTrack.t.length; i++) { arc.push([ballTrack.x[i], ballTrack.y[i], ballTrack.z[i]]); shadow.push([ballTrack.x[i], GY + 0.03, ballTrack.z[i]]); }
        path(shadow, 'rgba(0,0,0,.6)', 1.5, 0.6, [3, 4]);
        path(arc, '#c8743a', 1.5, 0.7, [5, 4]);
      }
      var carrier = R.carrierAt(t), mk = R.marks(r, t), fz = r.dir || 1;
      if (ballTrack && ballPos) { var nx = at(ballTrack, t + 60), pv = at(ballTrack, t - 60); ballPos.v = [nx.x - pv.x, nx.y - pv.y, nx.z - pv.z]; }
      if (!ballPos && carrier && T.p[carrier] && !(carrier === mk.qb && mk.loaded)) { var cq = at(T.p[carrier], t); ballPos = { x: cq.x + 0.35, y: Math.max(GY, cq.y || GY) + 1.15, z: cq.z, held: true, v: [0, 0, fz] }; }
      function arrow3(a, v, len, depth) {
        var l = Math.hypot(v[0], v[1], v[2]) || 1, u = [v[0] / l, v[1] / l, v[2] / l];
        var tail = [a[0] - u[0] * len / 2, a[1] - u[1] * len / 2, a[2] - u[2] * len / 2], tip = [a[0] + u[0] * len / 2, a[1] + u[1] * len / 2, a[2] + u[2] * len / 2];
        var lw = Math.max(1, focal * 0.045 / depth);
        seg(tail, tip, '#e9c547', lw);
        seg([tip[0] - u[0] * len * 0.15, tip[1] - u[1] * len * 0.15, tip[2] - u[2] * len * 0.15], tip, '#fff6c8', lw * 1.6);
        var sx = u[2] * len * 0.12, sz = -u[0] * len * 0.12, b0 = [tail[0] + u[0] * len * 0.2, tail[1] + u[1] * len * 0.2, tail[2] + u[2] * len * 0.2];
        seg(tail, [b0[0] + sx, b0[1] + len * 0.08, b0[2] + sz], '#f3e7b0', lw * 0.9); seg(tail, [b0[0] - sx, b0[1] - len * 0.08, b0[2] - sz], '#f3e7b0', lw * 0.9);
      }
      var PX = 1.8 / 32;
      function hand(p, fr) { return [p.x - fr[1] * 6 * PX + fr[0] * 6 * PX, Math.max(GY, p.y || GY) + 20 * PX, p.z + fr[0] * 6 * PX + fr[1] * 6 * PX]; }
      function bow3(p, fr, depth, loaded) {
        var h = hand(p, fr), A = Math.max(0, Math.min(70, (r.pass && r.pass.launch) || 35)) * Math.PI / 180, K = 1;
        var d = [fr[0] * Math.cos(A), Math.sin(A), fr[1] * Math.cos(A)], u = [-fr[0] * Math.sin(A), Math.cos(A), -fr[1] * Math.sin(A)];
        var lw = Math.max(1, focal * 0.06 / depth);
        function o(a, b2) { return [h[0] + (d[0] * a + u[0] * b2) * K, h[1] + (d[1] * a + u[1] * b2) * K, h[2] + (d[2] * a + u[2] * b2) * K]; }
        var pull = loaded ? -0.3 : 0, nock = o(pull, 0), arc = [];
        for (var i = 0; i <= 8; i++) { var a = -1 + i / 4; arc.push(o(0.28 * (1 - a * a) - 0.05, a * 0.7)); }
        seg(arc[0], nock, '#d8d2c4', Math.max(1, lw * 0.35)); seg(arc[8], nock, '#d8d2c4', Math.max(1, lw * 0.35));
        for (var j = 1; j < arc.length; j++) seg(arc[j - 1], arc[j], j === 4 || j === 5 ? '#3d2a18' : '#7a5530', lw * (j === 4 || j === 5 ? 1.4 : 1.1));
        if (loaded) arrow3(o(pull + 0.35, 0), d, 0.75, depth);
      }
      function crossbow3(p, fr, depth, loaded) {
        if (r.pass && r.pass.bow) return bow3(p, fr, depth, loaded);
        var h = hand(p, fr), fx = fr[0], fzz = fr[1], rx = -fzz, rz = fx, lw = Math.max(1, focal * 0.06 / depth);
        function o(a, b2, d) { return [h[0] + fx * a + rx * b2, h[1] + (d || 0), h[2] + fzz * a + rz * b2]; }
        var front = o(0.55, 0), back = o(-0.35, 0, -0.08), la = o(0.35, -0.5), lb = o(0.35, 0.5), nock = loaded ? o(0.05, 0) : o(0.35, 0);
        seg(la, nock, '#d8d2c4', Math.max(1, lw * 0.4)); seg(lb, nock, '#d8d2c4', Math.max(1, lw * 0.4));
        seg(back, front, '#6b4a2b', lw * 1.3);
        seg(la, front, '#8a8f98', lw); seg(lb, front, '#8a8f98', lw);
        if (loaded) arrow3(o(0.35, 0, 0.05), [fx, 0, fzz], 0.75, depth);
      }
      var UV = {
        head: [[8, 0], [16, 0], [0, 8], [8, 8], [16, 8], [24, 8], 8, 8, 8],
        hat: [[40, 0], [48, 0], [32, 8], [40, 8], [48, 8], [56, 8], 8, 8, 8],
        body: [[20, 16], [28, 16], [16, 20], [20, 20], [28, 20], [32, 20], 8, 12, 4],
        rarm: [[44, 16], [48, 16], [40, 20], [44, 20], [48, 20], [52, 20], 4, 12, 4],
        larm: [[36, 48], [40, 48], [32, 52], [36, 52], [40, 52], [44, 52], 4, 12, 4],
        rleg: [[4, 16], [8, 16], [0, 20], [4, 20], [8, 20], [12, 20], 4, 12, 4],
        lleg: [[20, 48], [24, 48], [16, 52], [20, 52], [24, 52], [28, 52], 4, 12, 4]
      };
      function steve(p, fr, img, color, swing, isQb, gear) {
        var fx = fr[0], fzz = fr[1], rx = -fzz, rz = fx;
        var legacy = img && img.naturalHeight === 32;
        var parts = [
          ['rleg', [2, 12, 0], [-2, -12, -2], swing, 'leg'],
          ['lleg', [-2, 12, 0], [-2, -12, -2], -swing, 'leg'],
          ['body', [0, 12, 0], [-4, 0, -2], 0, 'body'],
          ['rarm', [6, 22, 0], [-2, -10, -2], isQb ? -1.35 : -swing, 'arm'],
          ['larm', [-6, 22, 0], [-2, -10, -2], isQb ? -1.1 : swing, 'arm'],
          ['head', [0, 24, 0], [-4, 0, -4], 0, 'head']
        ];
        if (img) parts.push(['hat', [0, 24, 0], [-4.4, -0.4, -4.4], 0, 'hat', 1.1]);
        var shade = [1, 0.55, 0.75, 0.9, 0.75, 0.7];
        var tone = { leg: '#2c3a5a', body: color, arm: color, head: '#c99a74', hat: null };
        var drawn = [];
        parts.forEach(function (pt) {
          var key = pt[0], uv = UV[legacy ? key.replace(/^l(arm|leg)$/, 'r$1') : key], sz = [uv[6], uv[7], uv[8]], k = pt[5] || 1, a = pt[3];
          var ca = Math.cos(a), sa = Math.sin(a);
          function W(x, y, z) {
            var lx = pt[2][0] + x * k, ly = pt[2][1] + y * k, lz = pt[2][2] + z * k;
            var yy = ly * ca - lz * sa, zz = ly * sa + lz * ca;
            var X = pt[1][0] + lx, Y = pt[1][1] + yy, Z = pt[1][2] + zz;
            return cam([p.x + (rx * X + fx * Z) * PX, Math.max(GY, p.y || GY) + Y * PX, p.z + (rz * X + fzz * Z) * PX]);
          }
          var w = sz[0], h = sz[1], d = sz[2];
          var faces = [
            [0, [w, h, 0], [0, h, 0], [w, h, d], w, d],
            [1, [w, 0, d], [0, 0, d], [w, 0, 0], w, d],
            [2, [w, h, 0], [w, h, d], [w, 0, 0], d, h],
            [3, [w, h, d], [0, h, d], [w, 0, d], w, h],
            [4, [0, h, d], [0, h, 0], [0, 0, d], d, h],
            [5, [0, h, 0], [w, h, 0], [0, 0, 0], w, h]
          ];
          var cen = W(w / 2, h / 2, d / 2);
          drawn.push({ d: cen[2] + (key === 'hat' ? -0.01 : 0), f: function () {
            faces.forEach(function (fc) {
              var a0 = W.apply(null, fc[1]), a1 = W.apply(null, fc[2]), a2 = W.apply(null, fc[3]);
              if (a0[2] < NEAR || a1[2] < NEAR || a2[2] < NEAR) return;
              var s0 = scr(a0), s1 = scr(a1), s2 = scr(a2);
              var ux = s1[0] - s0[0], uy = s1[1] - s0[1], vx = s2[0] - s0[0], vy = s2[1] - s0[1];
              if (ux * vy - uy * vx <= 0) return;
              var src = uv[fc[0]], sw = fc[4], sh = fc[5];
              c.save();
              c.setTransform(R.dpr * ux / sw, R.dpr * uy / sw, R.dpr * vx / sh, R.dpr * vy / sh, R.dpr * s0[0], R.dpr * s0[1]);
              if (img) { c.drawImage(img, src[0], src[1], sw, sh, -0.03, -0.03, sw + 0.06, sh + 0.06); if (shade[fc[0]] < 1 && key !== 'hat') { c.globalAlpha = 1 - shade[fc[0]]; c.fillStyle = '#000'; c.fillRect(0, 0, sw, sh); } }
              else if (tone[pt[4]]) { c.fillStyle = tone[pt[4]]; c.fillRect(-0.03, -0.03, sw + 0.06, sh + 0.06); c.globalAlpha = 1 - shade[fc[0]]; c.fillStyle = '#000'; c.fillRect(0, 0, sw, sh); }
              c.restore();
            });
          } });
        });
        if (gear) drawn.push({ d: cam(hand(p, fr))[2] - 0.05, f: gear });
        c.imageSmoothingEnabled = false;
        drawn.sort(function (a, b2) { return b2.d - a.d; }).forEach(function (x) { x.f(); });
        c.imageSmoothingEnabled = true;
        c.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
      }
      var items = [];
      ids.forEach(function (id) {
        if (id === povP) return;
        var p = at(T.p[id], t);
        if (!p) return;
        var q = cam([p.x, GY + 1, p.z]);
        if (q[2] < NEAR) return;
        items.push({ d: q[2], kind: 'p', id: id, p: p });
      });
      if (ballPos) { var bq = cam([ballPos.x, ballPos.y, ballPos.z]); if (bq[2] >= NEAR) items.push({ d: bq[2] - (ballPos.held ? 0.6 : 0), kind: 'b', p: ballPos }); }
      items.sort(function (a, b2) { return b2.d - a.d; });
      items.forEach(function (it) {
        var p = it.p;
        if (it.kind === 'b') {
          var g0 = P(p.x, GY, p.z), bp = P(p.x, p.y, p.z);
          if (!bp) return;
          var br = Math.max(2.5, focal * 0.35 / bp[2]);
          if (g0 && !p.held) { c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.ellipse(g0[0], g0[1], br * 1.4, br * 0.4, 0, 0, Math.PI * 2); c.fill(); seg([p.x, GY, p.z], [p.x, p.y, p.z], 'rgba(255,255,255,.25)', 1, [2, 3]); }
          arrow3([p.x, p.y, p.z], p.v || [0, 0, fz], 0.9, bp[2]);
          return;
        }
        var id = it.id, foot = P(p.x, GY, p.z), head = P(p.x, Math.max(GY, p.y || GY) + 1.95, p.z);
        if (!foot || !head) return;
        var w = Math.max(1.5, focal * 0.3 / foot[2]);
        c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(foot[0], foot[1], w * 1.3, w * 0.45, 0, 0, Math.PI * 2); c.fill();
        c.strokeStyle = R.pc(id); c.lineWidth = Math.max(2, w * 0.35); c.beginPath(); c.ellipse(foot[0], foot[1], w * 1.5, w * 0.55, 0, 0, Math.PI * 2); c.stroke();
        if (id === carrier) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.ellipse(foot[0], foot[1], w * 2, w * 0.75, 0, 0, Math.PI * 2); c.stroke(); }
        var swat = mk.swat.indexOf(id) >= 0;
        if (swat) { c.strokeStyle = '#e8b54d'; c.lineWidth = 3; c.beginPath(); c.ellipse(foot[0], foot[1], w * 2.5, w * 0.95, 0, 0, Math.PI * 2); c.stroke(); }
        var isQb = id === mk.qb, fr = isQb && mk.loaded ? [0, fz] : R.facing(T, id, t, p, r);
        var gear = isQb ? function () { crossbow3(p, fr, it.d, mk.loaded && (carrier === id || !carrier)); } : (id === carrier && !isQb ? function () { arrow3(hand(p, fr), [fr[0], 0, fr[1]], 0.75, it.d); } : null);
        steve(p, fr, R.skin(id), R.pc(id), R.stride(T, id, t), isQb, gear);
        if (swat) {
          c.font = '800 13px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom';
          var sy = head[1] - (R.opts.names ? 18 : 3);
          c.fillStyle = '#e8b54d'; var tw = c.measureText('SWAT').width + 8; c.fillRect(head[0] - tw / 2, sy - 15, tw, 15);
          c.fillStyle = '#0e0f11'; c.fillText('SWAT', head[0], sy - 1);
        }
        if (R.opts.names) {
          var part = r.parts.find(function (x) { return x[0] === id; });
          var label = nm(id) + (part && part[1] ? ' ' + part[1] : '');
          c.font = '600 ' + Math.max(9, Math.min(13, focal * 0.6 / foot[2])) + 'px Inter, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom';
          c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.75)'; c.strokeText(label, head[0], head[1] - 3);
          c.fillStyle = '#fff'; c.fillText(label, head[0], head[1] - 3);
        }
      });
      r.events.forEach(function (e) {
        if (e[4] == null || t < e[0] || t > e[0] + 900) return;
        if (!/CATCH_CONFIRMED|TACKLE|TOUCHDOWN|SACK|SAFETY|SWAT|PASS_RELEASE|PRESSURE|PANCAKE|KICK_RELEASE|CATCH_REJECTED/.test(e[1])) return;
        var p = P(e[4], GY + 2.6, e[5]);
        if (!p) return;
        var label = ({ CATCH_CONFIRMED: 'Catch', TACKLE: 'Tackle', TOUCHDOWN: 'Touchdown', SACK: 'Sack', SAFETY: 'Safety', SWAT: 'Broken up', PASS_RELEASE: 'Throw', PRESSURE: 'Pressure', PANCAKE: 'Pancake', KICK_RELEASE: 'Kick', CATCH_REJECTED: 'No catch' })[e[1]];
        c.globalAlpha = 1 - (t - e[0]) / 900;
        c.font = '800 16px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'bottom';
        c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.8)'; c.strokeText(label.toUpperCase(), p[0], p[1] - 14);
        c.fillStyle = e[1] === 'TOUCHDOWN' ? '#e8b54d' : '#fff'; c.fillText(label.toUpperCase(), p[0], p[1] - 14);
        c.globalAlpha = 1;
      });
      c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(8, 8, 200, 24);
      c.fillStyle = '#fff'; c.font = '600 12px Inter, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillText(qname(r.q) + '  ' + clock(r.clk) + '   ' + ddText(r) + (r.phase === 'NORMAL' ? '  ' + r.yl : ''), 16, 20);
      c.fillStyle = 'rgba(255,255,255,.5)'; c.font = '11px Inter, sans-serif'; c.textAlign = 'right'; c.textBaseline = 'bottom';
      c.fillText(R.pov ? (povP ? nm(R.pov) + ' POV, drag to look around' : nm(R.pov) + ' is not on the field this play') : 'Drag to rotate, scroll to zoom', W - 10, H - 8);
      R.live();
    },

    X: function (z) { return (z - this.minZ) * this.scale; },
    Y: function (x) { return (this.maxX - x) * this.scale; },
    pc: function (id) { return col((this.sideMap && this.sideMap[id]) || side(id)); },
    draw: function () {
      var R = this;
      if (!R.ctx || R.cur == null) return;
      if (R.opts.view3d) return R.draw3d();
      var c = R.ctx, r = PLAYS[R.cur], s = R.scale, b = G.bounds;
      c.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
      var W = R.cv.width / R.dpr, H = R.cv.height / R.dpr;
      R.camera(TRACKS && TRACKS[R.cur], r);
      c.fillStyle = '#18291f'; c.fillRect(0, 0, W, H);
      var fx0 = b.minX - b.ox, fx1 = b.maxX - b.ox, z0 = b.minZ - b.oz, z1 = b.maxZ - b.oz;
      var top = R.Y(fx1), bot = R.Y(fx0);
      var negOwner = r.dir === 1 ? r.off : (r.off === 'home' ? 'away' : 'home');
      var posOwner = negOwner === 'home' ? 'away' : 'home';
      var tex = R.fieldTex(negOwner);
      c.imageSmoothingEnabled = false;
      c.drawImage(tex.cv, R.X(tex.u0), R.Y(tex.v0 + tex.nv), tex.nu * s, tex.nv * s);
      c.imageSmoothingEnabled = true;
      c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, 0, W, H);
      [[z0, -50, negOwner], [50, z1, posOwner]].forEach(function (ez) {
        c.save();
        c.translate((R.X(ez[0]) + R.X(ez[1])) / 2, (top + bot) / 2);
        c.rotate(ez[0] < 0 ? -Math.PI / 2 : Math.PI / 2);
        c.fillStyle = 'rgba(255,255,255,0.55)';
        c.font = '700 ' + Math.max(11, s * 3.2) + 'px "Barlow Condensed", sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(TEAM[ez[2]].name.toUpperCase(), 0, 0);
        c.restore();
      });
      if (r.phase === 'NORMAL' || r.phase === 'PAT_TWO') {
        c.lineWidth = 2.5;
        c.strokeStyle = '#3f6fe6'; c.beginPath(); c.moveTo(R.X(r.los), top); c.lineTo(R.X(r.los), bot); c.stroke();
        if (r.phase === 'NORMAL' && !r.goal && r.ltg !== r.los) { c.strokeStyle = '#e8b54d'; c.beginPath(); c.moveTo(R.X(r.ltg), top); c.lineTo(R.X(r.ltg), bot); c.stroke(); }
      }
      R.sideMap = {};
      r.parts.forEach(function (x) { R.sideMap[x[0]] = x[2] ? 'home' : 'away'; });
      var T = TRACKS && TRACKS[R.cur];
      R.timeEl.textContent = (R.t / 1000).toFixed(1) + 's / ' + (R.dur / 1000).toFixed(1) + 's';
      R.range.value = R.t;
      if (!T) {
        c.fillStyle = 'rgba(255,255,255,.7)'; c.font = '13px Inter, sans-serif'; c.textAlign = 'center';
        c.fillText(TRACKS === null ? 'Loading tracking data' : 'No tracking for this play', W / 2, H / 2);
        return;
      }
      var t = R.t;
      var ids = Object.keys(T.p);
      if (R.opts.paths) {
        ids.forEach(function (id) {
          var p = T.p[id];
          c.strokeStyle = R.pc(id); c.globalAlpha = 0.35; c.lineWidth = 1.5;
          c.beginPath();
          for (var i = 0; i < p.t.length; i++) { var X = R.X(p.z[i]), Y = R.Y(p.x[i]); if (i) c.lineTo(X, Y); else c.moveTo(X, Y); }
          c.stroke(); c.globalAlpha = 1;
        });
      }
      if (R.opts.trails) {
        ids.forEach(function (id) {
          var p = T.p[id];
          var i1 = idx(t, p.t), i0 = idx(Math.max(0, t - 2000), p.t);
          if (i1 <= i0) return;
          c.strokeStyle = R.pc(id); c.lineWidth = 2.5; c.globalAlpha = 0.6;
          c.beginPath(); c.moveTo(R.X(p.z[i0]), R.Y(p.x[i0]));
          for (var i = i0 + 1; i <= i1; i++) c.lineTo(R.X(p.z[i]), R.Y(p.x[i]));
          var now = at(p, t); c.lineTo(R.X(now.z), R.Y(now.x));
          c.stroke(); c.globalAlpha = 1;
        });
      }
      var ballPos = null, ballTrack = null;
      T.b.forEach(function (bt) {
        if (bt.t.length && t >= bt.t[0] && t <= bt.t[bt.t.length - 1]) { ballPos = at(bt, t); ballTrack = bt; }
      });
      if (ballTrack) {
        c.strokeStyle = 'rgba(200,116,58,0.5)'; c.setLineDash([4, 4]); c.lineWidth = 1.5;
        c.beginPath();
        for (var i = 0; i < ballTrack.t.length; i++) { var X = R.X(ballTrack.z[i]), Y = R.Y(ballTrack.x[i]); if (i) c.lineTo(X, Y); else c.moveTo(X, Y); }
        c.stroke(); c.setLineDash([]);
      }
      var carrier = R.carrierAt(t), mk = R.marks(r, t), fz = r.dir || 1;
      var rad = Math.max(5, s * 0.95);
      function arrow2(x, y, ang, len) {
        c.save(); c.translate(x, y); c.rotate(ang); c.lineCap = 'round';
        c.strokeStyle = 'rgba(0,0,0,.7)'; c.lineWidth = 4.5; c.beginPath(); c.moveTo(-len / 2, 0); c.lineTo(len / 2, 0); c.stroke();
        c.strokeStyle = '#e9c547'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(-len / 2, 0); c.lineTo(len / 2, 0); c.stroke();
        c.fillStyle = '#fff6c8'; c.beginPath(); c.moveTo(len / 2 + 3, 0); c.lineTo(len / 2 - 3, -3); c.lineTo(len / 2 - 3, 3); c.closePath(); c.fill();
        c.strokeStyle = '#f3e7b0'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-len / 2, 0); c.lineTo(-len / 2 + 4, -3.5); c.moveTo(-len / 2, 0); c.lineTo(-len / 2 + 4, 3.5); c.stroke();
        c.restore();
      }
      ids.forEach(function (id) {
        var p = at(T.p[id], t);
        if (!p) return;
        var X = R.X(p.z), Y = R.Y(p.x), lift = Math.max(0, (p.y || 1) - 1);
        if (lift > 0.15) { c.fillStyle = 'rgba(0,0,0,.35)'; c.beginPath(); c.ellipse(X, Y, rad * 0.9, rad * 0.55, 0, 0, Math.PI * 2); c.fill(); Y -= lift * Math.max(2, s * 0.35); }
        if (id === carrier) { c.beginPath(); c.arc(X, Y, rad + 4, 0, Math.PI * 2); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.stroke(); }
        var swat = mk.swat.indexOf(id) >= 0;
        if (swat) { c.beginPath(); c.arc(X, Y, rad + 8, 0, Math.PI * 2); c.strokeStyle = '#e8b54d'; c.lineWidth = 3; c.stroke(); }
        if (id === mk.qb && r.pass && r.pass.bow) {
          var bxx = X + fz * (rad + 6), byy = Y + rad * 0.6, ld = mk.loaded && (carrier === id || !carrier);
          c.strokeStyle = '#7a5530'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(bxx, byy - 9); c.quadraticCurveTo(bxx + fz * 8, byy, bxx, byy + 9); c.stroke();
          c.strokeStyle = '#d8d2c4'; c.lineWidth = 1; c.beginPath(); c.moveTo(bxx, byy - 9); c.lineTo(bxx - fz * (ld ? 4 : 0), byy); c.lineTo(bxx, byy + 9); c.stroke();
          if (ld) arrow2(bxx + fz * 3, byy, fz > 0 ? 0 : Math.PI, 13);
        } else if (id === mk.qb) {
          var cx = X + fz * (rad + 3), cy = Y + rad * 0.6;
          c.strokeStyle = '#6b4a2b'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx - fz * 3, cy); c.lineTo(cx + fz * 10, cy); c.stroke();
          c.strokeStyle = '#8a8f98'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(cx + fz * 6, cy - 7); c.quadraticCurveTo(cx + fz * 11, cy, cx + fz * 6, cy + 7); c.stroke();
          var loaded = mk.loaded && (carrier === id || !carrier);
          c.strokeStyle = '#d8d2c4'; c.lineWidth = 1; c.beginPath(); c.moveTo(cx + fz * 6, cy - 7); c.lineTo(cx + fz * (loaded ? 1 : 6), cy); c.lineTo(cx + fz * 6, cy + 7); c.stroke();
          if (loaded) arrow2(cx + fz * 6, cy, fz > 0 ? 0 : Math.PI, 12);
        }
        c.beginPath(); c.arc(X, Y, rad, 0, Math.PI * 2); c.fillStyle = R.pc(id); c.fill();
        c.lineWidth = 1.5; c.strokeStyle = '#0e0f11'; c.stroke();
        var part = r.parts.find(function (x) { return x[0] === id; });
        var role = part && part[1] ? part[1] : '';
        c.fillStyle = lum(R.pc(id)) > 0.6 ? '#0e0f11' : '#fff';
        c.font = '700 ' + Math.max(7, rad * 0.85) + 'px Inter, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(role.slice(0, 3), X, Y + 0.5);
        if (R.opts.names) {
          c.font = '600 11px Inter, sans-serif'; c.textBaseline = 'bottom';
          c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.75)'; c.strokeText(nm(id), X, Y - rad - 3);
          c.fillStyle = '#fff'; c.fillText(nm(id), X, Y - rad - 3);
        }
        if (swat) {
          c.font = '800 12px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
          var tw = c.measureText('SWAT').width + 8;
          c.fillStyle = '#e8b54d'; c.fillRect(X - tw / 2, Y + rad + 4, tw, 14);
          c.fillStyle = '#0e0f11'; c.fillText('SWAT', X, Y + rad + 5);
        }
      });
      var bang = fz > 0 ? 0 : Math.PI;
      if (ballPos && ballTrack) { var n2 = at(ballTrack, t + 60), p2 = at(ballTrack, t - 60); if (Math.hypot(n2.x - p2.x, n2.z - p2.z) > 0.05) bang = Math.atan2(R.Y(n2.x) - R.Y(p2.x), R.X(n2.z) - R.X(p2.z)); }
      if (!ballPos && carrier && T.p[carrier] && !(carrier === mk.qb && mk.loaded)) { var cp = at(T.p[carrier], t); ballPos = { x: cp.x, z: cp.z, y: 1 }; }
      if (ballPos) {
        var hgt = Math.max(0, (ballPos.y || 1) - 1);
        var bx = R.X(ballPos.z), by = R.Y(ballPos.x);
        if (hgt > 0.5) { c.fillStyle = 'rgba(0,0,0,0.35)'; c.beginPath(); c.ellipse(bx, by, 4, 2.5, 0, 0, Math.PI * 2); c.fill(); }
        var br = Math.min(14, 3.5 + hgt * 0.18);
        arrow2(bx, by - Math.min(hgt * 0.6, 30), bang, 12 + br * 1.4);
      }
      r.events.forEach(function (e) {
        if (e[4] == null || t < e[0] || t > e[0] + 900) return;
        if (!/CATCH_CONFIRMED|TACKLE|TOUCHDOWN|SACK|SAFETY|SWAT|PASS_RELEASE|PRESSURE|PANCAKE|KICK_RELEASE|CATCH_REJECTED/.test(e[1])) return;
        var a = 1 - (t - e[0]) / 900;
        var label = ({ CATCH_CONFIRMED: 'Catch', TACKLE: 'Tackle', TOUCHDOWN: 'Touchdown', SACK: 'Sack', SAFETY: 'Safety', SWAT: 'Broken up', PASS_RELEASE: 'Throw', PRESSURE: 'Pressure', PANCAKE: 'Pancake', KICK_RELEASE: 'Kick', CATCH_REJECTED: 'No catch' })[e[1]];
        c.globalAlpha = a;
        c.font = '800 ' + Math.max(12, s * 1.8) + 'px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
        var ex = R.X(e[5]), ey = R.Y(e[4]) + rad + 6;
        c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.8)'; c.strokeText(label.toUpperCase(), ex, ey);
        c.fillStyle = e[1] === 'TOUCHDOWN' ? '#e8b54d' : '#fff'; c.fillText(label.toUpperCase(), ex, ey);
        c.globalAlpha = 1;
      });
      c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(8, 8, 200, 24);
      c.fillStyle = '#fff'; c.font = '600 12px Inter, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle';
      c.fillText(qname(r.q) + '  ' + clock(r.clk) + '   ' + ddText(r) + (r.phase === 'NORMAL' ? '  ' + r.yl : ''), 16, 20);
      R.live();
    },
    panels: function () {
      var R = this, r = PLAYS[R.cur];
      if (!r || !R.info) return;
      var p = r.pass, k = r.kick;
      var kv = [];
      kv.push(['Offense', TEAM[r.off].name]);
      kv.push(['Score before', G.away.abbr + ' ' + r.as + ', ' + G.home.abbr + ' ' + r.hs]);
      var res = r.phase === 'NORMAL' && r.type !== 'UNKNOWN' ? (r.gain > 0 ? '+' : '') + r.gain + ' yds' + (r.fd ? ', 1st down' : '') : (r.ending || '').replace(/_/g, ' ').toLowerCase();
      kv.push(['Result', res]);
      if (p) {
        kv.push(['Throw', p.kind ? shotText(p) + (p.launch != null ? ', ' + f1(p.launch) + '° up' : '') : '-']);
        if (p.bow && p.recSpd != null) kv.push(['Receiver speed at the ball', f1(p.recSpd) + ' blocks/s']);
        kv.push(['Time to throw', f2(p.ttt / 1000) + 's']);
        kv.push(['Air yards', f1(p.air)]);
        kv.push(['Nearest rusher at throw', p.rushD == null ? '-' : f1(p.rushD) + ' yds' + (p.pressured ? ', pressured' : '')]);
        kv.push(['Throw distance', f1(p.dist) + ' yds']);
        kv.push(['Hang time', f2(p.hang / 1000) + 's']);
        kv.push(['Peak height', f1(p.apex) + ' blocks']);
        kv.push(['Target', p.target ? nm(p.target) : 'None']);
        if (p.closest) kv.push(['Closest receiver', nm(p.closest[0]) + ', ' + f1(p.closest[1]) + ' yds from the ball']);
        kv.push(['Space at throw', p.sepT == null ? '-' : f1(p.sepT) + ' yds']);
        kv.push(['Space at catch', p.sepA == null ? '-' : f1(p.sepA) + ' yds']);
        if (p.defender) kv.push(['Covered by', nm(p.defender)]);
        if (p.yac) kv.push(['Yards after catch', p.yac]);
      }
      if (k) {
        kv.push(['Kick distance', f1(k.dist) + ' yds']);
        kv.push(['Hang time', f2(k.hang / 1000) + 's']);
        kv.push(['Peak height', f1(k.apex) + ' blocks']);
      }
      if (r.sacktime != null) kv.push(['Time to sack', f2(r.sacktime / 1000) + 's']);
      if (r.presstime != null) kv.push(['Time to pressure', f2(r.presstime / 1000) + 's']);
      if (r.blitz && r.blitz.length) kv.push(['Blitz', r.blitz.map(nm).join(', ')]);
      kv.push(['Play length', f1(r.dur / 1000) + 's']);
      kv.push(['Clock after', qname(r.endQ) + ' ' + clock(r.endClk)]);
      R.info.innerHTML = '<div class="tk-dd" style="color:' + col(r.off) + '">' + esc(ddText(r)) + (r.phase === 'NORMAL' ? ' at ' + esc(r.yl) : '') + '<small>' + qname(r.q) + ' ' + clock(r.clk) + ', play ' + (r.i + 1) + ' of ' + PLAYS.length + '</small></div><div class="tk-desc">' + esc(r.desc) + '</div><div class="tk-kv">' + kv.map(function (x) { return '<div><span class="k">' + esc(x[0]) + '</span><span class="v">' + esc(x[1]) + '</span></div>'; }).join('') + '</div>';
      R.evc.innerHTML = '<div class="tk-card-head"><h2 class="tk-h">Play events</h2></div><div class="tk-events">' + r.events.map(function (e) {
        var who = e[2] ? nm(e[2]) : '';
        var other = e[3] ? ' on ' + nm(e[3]) : '';
        var label = ({ SNAP: 'Snap', PASS_RELEASE: 'Pass thrown', KICK_RELEASE: 'Kick', CATCH_CONFIRMED: 'Catch', CATCH_REJECTED: 'Catch rejected', POSSESSION: 'Has the ball', TACKLE: 'Tackle', TOUCHDOWN: 'Touchdown', SACK: 'Sack', SAFETY: 'Safety', PRESSURE: 'Pressure', QB_CONTACT: 'QB hit', SWAT: 'Pass broken up', PANCAKE: 'Pancake', BLOCK_CONTACT: 'Block', BLITZ_CROSSED_LOS: 'Blitz', BOUNDARY: 'Out of bounds', LINE_TO_GAIN_CROSSED: 'Past the sticks', BALL_CONTACT: 'Ball lands', KICK_RESULT: 'Kick result', KICKOFF_RESULT: 'Kickoff result', PUNT_RESULT: 'Punt result', PAT_RESULT: 'Conversion', WHISTLE: 'Whistle', KICK_BLOCKED: 'Kick blocked' })[e[1]] || e[1];
        var det = e[6] ? ' (' + String(e[6]).replace(/_/g, ' ').toLowerCase() + ')' : '';
        return '<button class="tk-ev" data-t="' + e[0] + '" data-et="' + e[0] + '"><time>' + (e[0] / 1000).toFixed(2) + 's</time><span>' + esc(label + (who ? ': ' + who : '') + other + det) + '</span></button>';
      }).join('') + '</div>';
      R.onf.innerHTML = '<div class="tk-card-head"><h2 class="tk-h">On the field</h2></div><div class="tk-table-wrap"><table class="tk-table tk-onfield"><thead><tr><th class="l">Player</th><th class="l">Role</th><th>Distance</th></tr></thead><tbody></tbody></table></div>';
      R.live();
    },
    live: function () {
      var R = this, r = PLAYS[R.cur];
      if (!R.onf || !r) return;
      var tb = R.onf.querySelector('tbody');
      if (!tb) return;
      var T = TRACKS && TRACKS[R.cur];
      var carrier = R.carrierAt(R.t);
      tb.innerHTML = r.parts.slice().sort(function (a, b) { return b[2] - a[2]; }).map(function (pt) {
        var id = pt[0], s = T && T.p[id];
        return '<tr' + (id === carrier ? ' style="background:rgba(255,255,255,.06)"' : '') + '><td class="l"><span class="sw" style="--c:' + R.pc(id) + '"></span>' + esc(nm(id)) + (id === carrier ? ' <span class="tk-pos">BALL</span>' : '') + '</td><td class="l"><span class="tk-pos">' + esc(pt[1] || '-') + '</span></td><td>' + (s ? f1(distUntil(s, R.t)) : '-') + ' yds</td></tr>';
      }).join('');
      R.evc.querySelectorAll('.tk-ev').forEach(function (b) { b.classList.toggle('past', +b.getAttribute('data-et') <= R.t); });
    }
  };
  function lum(h) { var c = hex(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; }
  builders.replay = function (root) { Replay.init(root); };

  function route() {
    var h = (location.hash || '').replace('#', '').split('/');
    var name = builders[h[0]] ? h[0] : 'overview';
    var play = name === 'replay' && h[1] != null && PLAYS[+h[1]] ? +h[1] : null;
    if (play != null && !built.replay) Replay.cur = play;
    show(name, play != null ? { play: play } : null);
  }
  window.addEventListener('hashchange', route);
  route();
})();
