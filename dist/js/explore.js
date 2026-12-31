/* All comparison charts use the same player IDs and regular season. */
globalThis.CourtExplorer = (() => {
  'use strict';
  const G = CourtGames;
  const { metric, format, METRICS } = CourtStats;
  const { icon, esc, shortName, select, seasonLabel, portrait, positions, legend, logo } = CourtViews;
  const $ = (selector, el = document) => el.querySelector(selector);
  const one = (tag, html) => {
    const el = $(tag);
    if (el) el.innerHTML = html;
  };
  const dates = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const day = (g) => dates.format(new Date(g.date));
  const opponent = (g) => (g.home || g.neutral ? 'vs ' : '@ ') + g.opp;
  const result = (g) =>
    `<span class="${g.win ? 'won' : 'lost'}">${g.win ? 'W' : 'L'}</span> ${g.scored}–${g.allowed}`;
  const zoneNames = G.zones;
  const nav = {
    overview: ['Overview', 'pulse'],
    shots: ['Shot charts', 'court'],
    log: ['Game log', 'table'],
    map: ['League map', 'scatter'],
  };
  const periods = {
    all: 'All periods',
    q1: '1st quarter',
    q2: '2nd quarter',
    q3: '3rd quarter',
    q4: '4th quarter',
    ot: 'Overtime',
  };
  const ranges = { 5: 'Last 5', 10: 'Last 10', 20: 'Last 20', season: 'Season', h2h: 'Head-to-head' };
  const shotRanges = { 1: 'Last game', ...ranges };
  const ui = {
    view: 'overview',
    stat: 'pts',
    scope: '10',
    rolling: false,
    mix: 'share',
    shotView: 'zones',
    period: 'all',
    range: 'season',
    zone: -1,
    logSide: '0',
    opponent: 'all',
    split: 'all',
    sort: 'date',
    order: -1,
    mapX: 'usg',
    mapY: 'ts',
    position: 'all',
    selected: null,
  };
  let ctx, pair, data, logs, meetings, observer, lastPair, plot, scatter;
  const pending = new Set();
  function loadYear(year) {
    if (pending.has(year)) return;
    pending.add(year);
    const file = document.createElement('script');
    file.src = `js/history/${year}.js`;
    file.onload = () => {
      pending.delete(year);
      if (ctx.year === year && $('#explorer')) {
        mount(ctx);
        if (CourtReplay.route()) CourtReplay.jump();
      }
    };
    file.onerror = () => {
      pending.delete(year);
      file.remove();
      if (ctx.year === year)
        one(
          '#analysis',
          `<div class="panel chart-empty">Game data could not load. <button class="text-btn" data-x="retry">Retry</button></div>` +
            seasonStats(),
        );
    };
    document.head.appendChild(file);
  }
  const dropdown = (id, name, options, val = ui[id]) => select('ex-' + id, name, options, val, '', 'compact');
  const segment = (action, options, label) =>
    `<div role="group" aria-label="${label}" class="segmented">${Object.entries(options)
      .map(
        ([val, text]) =>
          `<button data-x="${action}" data-val="${val}" aria-pressed="${ui[action] === val}">${esc(text)}</button>`,
      )
      .join('')}</div>`;
  function resetView(range = 'season') {
    Object.assign(ui, {
      view: 'overview',
      scope: '10',
      range,
      period: 'all',
      zone: -1,
      logSide: '0',
      split: 'all',
      opponent: 'all',
    });
  }
  function mount(context) {
    ctx = context;
    pair = ctx.pair;
    if (lastPair !== ctx.year + ':' + pair.map((p) => p.id).join()) {
      Object.assign(ui, { opponent: 'all', selected: null, zone: -1 });
      resetCamera();
      if (+ui.games > Math.max(...ctx.league.players.map((p) => p.gp))) ui.games = '0';
      lastPair = ctx.year + ':' + pair.map((p) => p.id).join();
    }
    data = globalThis.COURT_GAMES?.[ctx.year];
    if (data) {
      logs = pair.map((p) => G.games(data, p.id));
      meetings = G.duels(logs);
    } else {
      logs = null;
      meetings = null;
      loadYear(ctx.year);
    }
    one(
      '#explorer',
      `<div class="explorer-head"><div class="views" role="group" aria-label="Analysis view">${Object.entries(
        nav,
      )
        .map(
          ([v, [label, symbol]]) =>
            `<button data-x="view" data-val="${v}">${icon(symbol, 17)}<span>${label}</span></button>`,
        )
        .join('')}</div>
 <div class="season-stamp">${ctx.year === '2026' ? 'Through Dec 29, 2026' : 'Regular season'}</div>
 ${CourtReplay.jumpButton()} <button class="share-card quiet" data-x="card" aria-label="Download matchup image" title="Download matchup image">${icon('image', 17)}<span>Export image</span></button></div><div id="analysis"></div><div id="team-compare"></div><div id="shot-replay" tabindex="-1"></div>`,
    );
    CourtTeams.mount(ctx);
    draw();
  }
  function draw(focus) {
    observer?.disconnect();
    plot = scatter = null;
    document
      .querySelectorAll('.views button')
      .forEach((b) => b.setAttribute('aria-pressed', b.dataset.val === ui.view));
    const views = { overview, shots: shotPanel, log: logPanel, map: mapPanel };
    one(
      '#analysis',
      data || ui.view === 'map'
        ? views[ui.view]()
        : `<section class="panel chart-empty" role="status">Loading game data…</section>` + seasonStats(),
    );
    if ($('#trend-plot')) observe('#trend-plot', lineChart);
    if ($('#league-plot')) observe('#league-plot', scatterChart);
    if (ui.view === 'shots') setupCourts();
    fitMenus();
    renderReplay();
    if (focus) $(focus)?.focus({ preventScroll: true });
  }
  function renderReplay() {
    CourtReplay.mount({
      pair,
      logs,
      ui,
      ranges: shotRanges,
      periods,
      modal: ctx.modal,
      key: lastPair,
      showGame: (game) => gameDetails(logs.map((log) => log.find((g) => g.index === game.index))),
      update: (changes, selector) => {
        const top = $('#shot-replay').getBoundingClientRect().top;
        Object.assign(ui, changes);
        if (ui.view === 'shots' && Object.keys(changes).length) draw();
        else renderReplay();
        $('#shot-replay ' + selector)?.focus({ preventScroll: true });
        window.scrollBy(0, $('#shot-replay').getBoundingClientRect().top - top);
      },
    });
  }
  function observe(selector, renderer) {
    const el = $(selector);
    const paint = () => {
      if (el.isConnected && el.clientWidth > 0) renderer(el, el.clientWidth, el.clientHeight);
    };
    paint();
    if (window.ResizeObserver) {
      observer = new ResizeObserver(paint);
      observer.observe(el);
    }
  }
  function seasonStats() {
    return `<div class="analysis-grid lower-grid">${ctx.statPanel()}<div class="profile-column">${ctx.scorePanel()}${meetings ? seriesPanel() : ''}${scoringMix()}</div></div>`;
  }
  function scoringMix() {
    const asShare = ui.mix === 'share';
    const rows = pair
      .map((p, i) => {
        const mix = G.scoringMix(p);
        const parts = mix
          .map((points, j) => {
            const percent = G.percent(points, p.pts) || 0;
            const name = ['Two-pointers', 'Three-pointers', 'Free throws'][j];
            const label = asShare ? Math.round(percent) + '%' : (points / p.gp).toFixed(1);
            const title = `${name} · ${percent.toFixed(1)}% · ${(points / p.gp).toFixed(1)} points per game`;
            return `<span class="mix-${j}" title="${title}" aria-label="${title}" style="width:${percent}%">${percent >= 13 ? label : ''}</span>`;
          })
          .join('');
        return `<div class="mix-row side-${i}"><span>${esc(shortName(p))}</span><div class="mix-bar">${p.pts ? parts : 'No points'}</div></div>`;
      })
      .join('');
    return `<section class="panel scoring-mix"><div class="panel-head"><h2>Scoring mix</h2>${segment('mix', { share: '%', points: 'PPG' }, 'Scoring breakdown')}</div>${rows}
 <div class="mix-legend"><span>2PT</span><span>3PT</span><span>FT</span></div></section>`;
  }
  function setupCourts() {
    document.querySelectorAll('.shot-card .court-wrap').forEach((el) => {
      el.onpointermove = (e) => {
        const target = e.target.closest('[data-hint]');
        const box = $('.hover-card', el);
        if (!target) {
          box.hidden = true;
          return;
        }
        const r = el.getBoundingClientRect();
        const { hint, head } = target.dataset;
        tooltip(
          el,
          `<div><b>${esc(head)}</b><span>${esc(hint)}</span></div>`,
          e.clientX - r.left,
          e.clientY - r.top,
        );
      };
      el.onpointerleave = () => {
        $('.hover-card', el).hidden = true;
      };
    });
  }
  // Keep descriptive menus, with short axis labels and H2H on narrow screens.
  function fitMenus() {
    const compact = !!document.querySelector('.trend-panel');
    const fields = {
      scope: ui.scope === 'h2h' ? 'H2H' : null,
      stat: compact ? G.labels[ui.stat] : null,
      range: ui.range === 'h2h' ? 'H2H' : null,
      period: ui.period.startsWith('q') ? ui.period.toUpperCase() : null,
      mapX: METRICS[ui.mapX][1],
      mapY: METRICS[ui.mapY][1],
      position: ui.position === 'all' ? 'All positions' : ui.position,
    };
    for (const [key, short] of Object.entries(fields)) {
      const select = $('#ex-' + key);
      if (!select || !short) continue;
      const label = select.parentElement;
      label.dataset.short = short;
      label.title = select.selectedOptions[0].text;
    }
  }

  function overview() {
    const series = G.trend(logs, ui.scope, ui.stat, ui.rolling);
    const count = series[0].points.length;
    const averages = series
      .map(
        (s, i) =>
          `<span class="side-${i}"><i class="dot"></i>${esc(shortName(pair[i]))}<strong>${G.value(s.avg, ui.stat)}</strong><small>${s.count} GP</small></span>`,
      )
      .join('');
    return `<div class="analysis-grid graph-grid"><section class="panel trend-panel" aria-label="Game trends">
 <div class="panel-head"><h2>Game trends</h2><div class="tools">${dropdown('stat', 'Trend statistic', G.keys)}${dropdown('scope', 'Trend range', ranges)}</div></div>
 ${
   count
     ? `<div class="trend-legend" aria-label="Averages for selected games">${averages}</div>
 <div id="trend-plot" tabindex="0" role="slider" aria-label="Inspect games. Use arrow keys and Enter for the box score." aria-valuemin="1" aria-valuemax="${count}" aria-valuenow="${count}"></div>
 <div class="chart-foot"><span title="Games aligned by appearance, latest at right.">${icon('pointer', 15)}${ui.rolling ? 'Trailing average · up to 5 games' : 'Select a point for game details'}</span><button class="roll" data-x="roll" role="switch" aria-checked="${ui.rolling}"><i></i>5-game avg</button></div>`
     : noMeetings('scope')
 }
 </section>${ctx.profilePanel()}</div>${seasonStats()}`;
  }
  function noMeetings(type) {
    return `<div class="chart-empty"><b>No head-to-head games</b><span>These players haven’t appeared on opposite sides in ${seasonLabel(ctx.year)}.</span><button class="text-btn" data-x="reset-games" data-val="${type}">Show season</button></div>`;
  }
  function seriesPanel() {
    const games = meetings[0];
    const wins = games.filter((g) => g.win).length;
    return `<section class="panel series"><div class="panel-head"><h2>Head-to-head</h2>${games.length ? `<button class="text-btn" data-x="duels">Game log ${icon('more', 15)}</button>` : ''}</div>
 ${
   games.length
     ? `<div class="record"><span class="blue">${esc(shortName(pair[0]))}</span><b><span class="blue">${wins}</span> – <span class="orange">${games.length - wins}</span></b><span class="orange">${esc(shortName(pair[1]))}</span></div>
 ${[...games]
   .reverse()
   .map(
     (g) =>
       `<button class="meeting" data-x="game" data-val="${g.index}"><small>${day(g)}</small><span>${logo(g.team)} ${g.team}</span><strong>${g.scored} – ${g.allowed}</strong><span>${logo(g.opp)} ${g.opp}</span>${icon('more', 16)}</button>`,
   )
   .join('')}
 <p class="minor">Team wins in games both players appeared in.</p>`
     : `<p class="minor">No opposing appearances in ${seasonLabel(ctx.year)}.</p>`
 }
 </section>`;
  }
  function scale(numbers, n, zero = false) {
    let min = Math.min(...numbers),
      max = Math.max(...numbers);
    if (zero) {
      min = Math.min(min, 0);
      max = Math.max(max, 0);
    }
    if (min === max) {
      if (min === 0) max = 1;
      else {
        min -= 1;
        max += 1;
      }
    }
    const rough = (max - min) / n,
      base = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 2.5, 5, 10].find((x) => x * base >= rough) * base;
    const low = Math.floor(min / step),
      high = Math.ceil(max / step);
    const ticks = Array.from({ length: high - low + 1 }, (_, i) => +((i + low) * step).toFixed(3));
    return { ticks, unit: (v) => (v - low * step) / ((high - low) * step) };
  }
  function lineChart(el, w, h) {
    const series = G.trend(logs, ui.scope, ui.stat, ui.rolling);
    const count = series[0].points.length;
    const values = series.flatMap((s) => s.points.map((p) => p?.amount)).filter(Number.isFinite);
    const axis = scale(values.length ? values : [0, 1], 5, true);
    const L = G.rates.has(ui.stat) ? 44 : 29,
      R = w - 21,
      T = 13,
      B = h - 29;
    const x = (i) => (count === 1 ? (L + R) / 2 : L + ((R - L) * i) / (count - 1));
    const y = (v) => B - axis.unit(v) * (B - T);
    const ticks = axis.ticks
      .map(
        (t) =>
          `<line class="gridline ${t === 0 ? 'baseline' : ''}" x1="${L}" x2="${R}" y1="${y(t)}" y2="${y(t)}"/><text x="${L - 9}" y="${y(t) + 4}" text-anchor="end">${t}${G.rates.has(ui.stat) ? '%' : ''}</text>`,
      )
      .join('');
    const limit = Math.min(count, Math.max(3, Math.floor((w - 5) / 48)));
    const labels = Array.from({ length: limit }, (_, idx) => {
      const i = limit === 1 ? 0 : Math.round((idx * (count - 1)) / (limit - 1));
      const name =
        ui.scope === 'h2h'
          ? day(series[0].points[i].game)
          : i === count - 1
            ? 'Latest'
            : '−' + (count - 1 - i);
      return `<text text-anchor="middle" x="${x(i)}" y="${h - 5}">${name}</text>`;
    }).join('');
    const lines = series
      .map((s, side) => {
        const chunks = [[]];
        s.points.forEach((p, i) => {
          if (p?.amount == null) {
            if (chunks.at(-1).length) chunks.push([]);
          } else chunks.at(-1).push([+x(i).toFixed(2), +y(p.amount).toFixed(2)]);
        });
        return (
          `<g class="side-${side}"><defs><linearGradient id="tint${side}" x1="0" x2="0" y1="0" y2="1"><stop stop-color="var(--side)" stop-opacity=".22"/><stop offset="1" stop-color="var(--side)" stop-opacity=".01"/></linearGradient></defs>` +
          chunks
            .filter((c) => c.length)
            .map((c) => {
              const path = 'M' + c.map((p) => p.join(',')).join(' L');
              return (
                `<path d="${path} V${B} H${c[0][0]} Z" fill="url(#tint${side})"/><path d="${path}" class="curve"/>` +
                c
                  .map(([a, b], j) =>
                    count <= 20 || j === c.length - 1 || !j
                      ? `<circle class="mark" cx="${a}" cy="${b}" r="${count <= 10 ? 4.3 : 3.3}"/>`
                      : '',
                  )
                  .join('')
              );
            })
            .join('') +
          '</g>'
        );
      })
      .join('');
    el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${ticks}${labels}${lines}<g class="cross"></g></svg><div class="hover-card" hidden></div>${values.length ? '' : '<span class="no-values">No attempts in this window</span>'}`;
    plot = { el, x, y, series, count, w, h, L, R, T, B, index: count - 1 };
    const indexAt = (e) =>
      count === 1
        ? 0
        : Math.min(
            count - 1,
            Math.max(
              0,
              Math.round(((e.clientX - el.getBoundingClientRect().left - L) / (R - L)) * (count - 1)),
            ),
          );
    el.onpointermove = (e) => scrub(indexAt(e));
    el.onpointerleave = el.onblur = () => hideHover(el);
    el.onclick = (e) => gameDetails(series.map((s) => s.points[indexAt(e)]?.game));
    el.onfocus = () => scrub(plot.index);
    el.onkeydown = (e) => {
      const actions = { ArrowLeft: plot.index - 1, ArrowRight: plot.index + 1, Home: 0, End: count - 1 };
      if (e.key === 'Escape') hideHover(el);
      if (e.key in actions) {
        e.preventDefault();
        scrub(Math.min(count - 1, Math.max(actions[e.key], 0)));
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        gameDetails(series.map((s) => s.points[plot.index]?.game));
      }
    };
  }
  function hideHover(el) {
    $('.hover-card', el).hidden = true;
    $('.cross', el).innerHTML = '';
  }
  function tooltip(el, html, x, y) {
    const box = $('.hover-card', el);
    box.innerHTML = html;
    box.hidden = false;
    const width = box.offsetWidth,
      height = box.offsetHeight;
    box.style.left =
      Math.max(
        0,
        Math.min(el.clientWidth - width, x + 12 + width < el.clientWidth ? x + 12 : x - 12 - width),
      ) + 'px';
    box.style.top = Math.max(0, Math.min(el.clientHeight - height, y - height / 2)) + 'px';
    return box.innerText.split('\n').join(', ');
  }
  function scrub(i) {
    const { el, x, y, series, T, B, count } = plot;
    plot.index = i;
    const pts = series.map((s) => s.points[i]);
    $('.cross', el).innerHTML =
      `<line x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${B}" stroke="var(--quiet)" stroke-dasharray="4 4"/>` +
      pts
        .map((p, side) =>
          p?.amount == null
            ? ''
            : `<circle class="mark side-${side}" cx="${x(i)}" cy="${y(p.amount)}" r="6.5"/>`,
        )
        .join('');
    const text = pts
      .map((p, side) =>
        !p
          ? ''
          : `<div class="side-${side}"><b>${esc(shortName(pair[side]))} <strong>${G.value(p.amount, ui.stat, ui.rolling ? 1 : 0)} ${G.labels[ui.stat]}</strong></b><span>${day(p.game)} ${opponent(p.game)} · ${result(p.game)}</span>${ui.rolling ? `<small>Average of ${p.size} games</small>` : ''}</div>`,
      )
      .join('');
    const desc = tooltip(
      el,
      `<small>${i === count - 1 ? 'Latest appearance' : count - i - 1 + ' game' + (count - i === 2 ? '' : 's') + ' back'}</small>${text}`,
      x(i),
      (B + T) / 2,
    );
    el.setAttribute('aria-valuenow', i + 1);
    el.setAttribute('aria-valuetext', desc);
  }
  // Court in tenths of feet. Rim is 5'3" from the baseline, corners are 22 ft.
  const paints = [
    'M210 417.5a40 40 0 1 0 80 0a40 40 0 1 0-80 0Z',
    'M170 470V280H330V470Z',
    'M30 470V328A237.5 237.5 0 0 1 470 328V470Z',
    'M0 328H30V470H0Z',
    'M0 0H500V328H0Z',
    'M470 328H500V470H470Z',
  ];
  const centers = [
    [250, 418],
    [250, 326],
    [115, 272],
    [14, 388],
    [250, 108],
    [486, 388],
  ];
  const lines = `<g class="court-lines"><path d="M0 0H500V470H0Z M30 470V328A237.5 237.5 0 0 1 470 328V470 M170 470V280H330V470 M190 470V280 M310 470V280 M190 280A60 60 0 0 1 310 280 M190 0A60 60 0 0 0 310 0 M210 430V417.5A40 40 0 0 1 290 417.5V430"/>
 <path stroke-dasharray="8 8" d="M190 280A60 60 0 0 0 310 280"/><path stroke-width="4" d="M220 430H280"/><circle cx="250" cy="417.5" r="7.5" stroke-width="3"/></g>`;
  const fg = (s) => G.percent(s.made, s.attempts);
  const diff = (s, v) => (v == null || !s.attempts ? null : fg(s) - v);
  const heatColor = (d) =>
    d == null
      ? 'var(--track)'
      : `color-mix(in srgb, ${d >= 0 ? '#18c9a0' : '#f26857'} ${Math.min(83, 12 + Math.abs(d) * 5)}%, var(--raised))`;
  function court(bundle, side, baseline, detail = false) {
    const map = !detail && ui.shotView === 'zones';
    const active = detail ? -1 : ui.zone;
    const { stats, points } = bundle;
    const regions = [4, 3, 5, 2, 1, 0]
      .map((z) => {
        const d = diff(stats[z], baseline?.[z]);
        const text = stats[z].attempts
          ? `${stats[z].made}/${stats[z].attempts} FG · ${G.pp(d)} vs league`
          : 'No attempts';
        const info = map ? `data-head="${zoneNames[z]}" data-hint="${text}"` : '';
        const fill = map
          ? heatColor(d)
          : active === z
            ? 'color-mix(in srgb, var(--side) 17%, var(--input))'
            : 'var(--input)';
        return `<path d="${paints[z]}" ${info} ${detail ? '' : `data-zone="${z}"`} fill="${active >= 0 && active !== z ? 'var(--input)' : fill}"/>`;
      })
      .join('');
    const labels = stats
      .map((s, z) => {
        const [cx, cy] = centers[z];
        const delta = G.pp(diff(s, baseline?.[z]));
        return `<g data-zone="${z}" data-head="${zoneNames[z]}" data-hint="${s.attempts ? s.made + '/' + s.attempts + ' FG · ' + delta + ' vs league' : 'No attempts'}" transform="translate(${cx} ${cy})" class="zone-label ${active === z ? 'picked' : ''}" opacity="${active >= 0 && active !== z ? 0.5 : 1}">
  
  <rect x="-40" y="-24" width="80" height="48" rx="9"/><text y="-3">${G.value(fg(s), 'fg')}</text><text y="15" class="attempts">${s.made}/${s.attempts}</text></g>`;
      })
      .join('');
    const subset = points.filter((p) => active < 0 || p.z === active);
    const out = subset.filter((p) => p.y > 417.5).length;
    const dots = map
      ? ''
      : subset
          .filter((p) => p.y <= 417.5)
          .sort((a, b) => a.made - b.made)
          .map((p) => {
            const title = `${day(p.game)} ${opponent(p.game)} · ${p.period > 4 ? 'OT' + (p.period - 4) : 'Q' + p.period} · ${p.made ? 'Made' : 'Missed'} ${p.v}PT · ${(Math.hypot(p.x, p.y) / 10).toFixed(1)} ft`;
            return `<circle cx="${250 + p.x}" cy="${417.5 - p.y}" class="${p.made ? 'hit' : 'miss'}" r="${detail ? 6.5 : 4.7}" ${detail ? '' : `data-x="game" data-val="${p.game.index}" data-head="${zoneNames[p.z]}" data-hint="${title}"`}>${detail ? `<title>${title}</title>` : ''}</circle>`;
          })
          .join('');
    return `<div class="court-wrap side-${side}"><svg class="half-court" viewBox="-30 -6 560 487" aria-label="${esc(pair[side].name)} shot ${map ? 'zones' : 'locations'}">
 ${regions}${lines}${map ? labels : dots}</svg>${detail ? '' : '<div class="hover-card" hidden></div>'}${!subset.length ? '<div class="court-note">No attempts</div>' : ''}</div>
 ${out ? `<div class="minor heaves">${out} attempt${out > 1 ? 's' : ''} beyond half court included in totals.</div>` : ''}`;
  }
  function deltaLabel(d) {
    return `<span class="${d == null ? '' : d >= 0 ? 'won' : 'lost'}">${G.pp(d)}</span>`;
  }
  function shotPanel() {
    const games = G.sample(logs, ui.range);
    const filter = ui.period.replace('q', '');
    const league = G.leagueZones(data, filter);
    const players = games.map((log) => G.shotData(log, filter));
    const zones = ui.shotView === 'zones';
    const cards = players
      .map((p, i) => {
        const chosen = p.points.filter((pt) => ui.zone < 0 || pt.z === ui.zone);
        const made = chosen.filter((pt) => pt.made).length;
        const match = games[i][0];
        const sample =
          ui.range === '1' && match
            ? day(match) + ' ' + opponent(match)
            : games[i].length + (games[i].length === 1 ? ' game' : ' games');
        return `<article class="panel shot-card side-${i}">
  <div class="shot-title"><span>${portrait(pair[i])}<span><b>${esc(pair[i].name)}</b><small>${esc(sample)} · ${ui.zone < 0 ? 'All shots' : zoneNames[ui.zone]}</small></span></span>
  <div><strong>${G.value(G.percent(made, chosen.length), 'fg')}</strong><small>${made} / ${chosen.length} FG</small></div></div>
  ${court(p, i, league)}
  <div class="court-key">${zones ? '<span>Below</span><i></i><span>Above league FG% by zone</span>' : '<span><i class="hit-key"></i>Made</span><span><i class="miss-key"></i>Missed</span>'}</div>
  </article>`;
      })
      .join('');
    const rows = zoneNames
      .map(
        (
          name,
          z,
        ) => `<tr data-zone="${z}" class="${ui.zone === z ? 'chosen' : ''}"><th scope="row"><button data-zone="${z}" aria-pressed="${ui.zone === z}">${name}</button></th>
 ${players
   .map((p, i) => {
     const s = p.stats[z];
     return `<td class="side-${i}"><b>${G.value(fg(s), 'fg')}</b> <small>${s.made}/${s.attempts}</small></td><td>${G.value(G.percent(s.attempts, p.points.length), 'fg')}</td><td>${deltaLabel(diff(s, league[z]))}</td>`;
   })
   .join('')}<td>${G.value(league[z], 'fg')}</td></tr>`,
      )
      .join('');
    return `<div class="explore-tools"><h2>Shot charts</h2><div class="tools shot-tools">${segment('shotView', { zones: 'Zones', dots: 'Shots' }, 'Shot chart style')}
 ${dropdown('range', 'Shot sample', shotRanges)}${dropdown('period', 'Shot period', periods)}</div></div>
 ${
   !games[0].length && ui.range === 'h2h'
     ? noMeetings('range')
     : `<div class="zone-pills" role="group" aria-label="Filter shots by zone">${['All zones', ...zoneNames].map((z, i) => `<button data-zone="${i - 1}" aria-pressed="${ui.zone === i - 1}">${z}</button>`).join('')}</div>
 <div class="shot-grid">${cards}</div>
 <section class="panel compare-zones"><h2>Zone breakdown</h2><p class="minor">Share is the percentage of attempts from each zone. Gaps use the league’s full season in the selected period.</p>
 <div class="table-pan"><table class="x-table"><thead><tr><th>Zone</th>${pair.map((p, i) => `<th colspan="3" class="${i ? 'orange' : 'blue'}">${esc(shortName(p))}</th>`).join('')}<th>League</th></tr><tr><th></th>${'<th>FG%</th><th>Share</th><th>Gap</th>'.repeat(2)}<th>FG%</th></tr></thead><tbody>${rows}</tbody></table></div>
 <p class="minor">Select a zone to highlight both courts. Switch to Shots and select a marker to see that game. Play-by-play totals can differ slightly from box scores.</p>
 </section>`
 }`;
  }
  const fields = {
    date: 'Date',
    opp: 'Matchup',
    win: 'Result',
    min: 'MIN',
    pts: 'PTS',
    reb: 'REB',
    ast: 'AST',
    stl: 'STL',
    blk: 'BLK',
    tov: 'TOV',
    fgm: 'FG',
    tpm: '3PT',
    ftm: 'FT',
    ts: 'TS%',
    pm: '+/-',
  };
  function cell(g, k) {
    if (k === 'date') return day(g);
    if (k === 'opp') return `${g.team} ${opponent(g)}`;
    if (k === 'win') return result(g);
    if (k === 'ts') return G.value(G.average([g], k), k);
    if (['fgm', 'tpm', 'ftm'].includes(k)) return `${g[k]}–${g[k.slice(0, 2) + 'a']}`;
    return G.value(g[k], k, 0);
  }
  function filteredGames() {
    const side = ui.logSide;
    const all = side === 'h2h' ? meetings[0] : logs[side];
    const filtered = all.filter(
      (g) =>
        (ui.opponent === 'all' || g.opp === ui.opponent) &&
        { all: true, wins: g.win, losses: !g.win, home: g.home && !g.neutral, road: !g.home && !g.neutral }[
          ui.split
        ],
    );
    const val = (g) => (ui.sort === 'ts' ? G.average([g], 'ts') : g[ui.sort]);
    return filtered.sort((a, b) => {
      const x = val(a),
        y = val(b);
      if (x == null || y == null) return (x == null) - (y == null);
      return (x > y ? 1 : x < y ? -1 : 0) * ui.order || b.index - a.index;
    });
  }
  function logPanel() {
    const side = ui.logSide;
    const both = side === 'h2h';
    const options = {
      all: 'All opponents',
      ...Object.fromEntries([...new Set((logs[side] || []).map((g) => g.opp))].sort().map((t) => [t, t])),
    };
    const games = filteredGames();
    const top = `<div class="explore-tools"><h2>Game log</h2><div class="tools">${segment('logSide', { 0: shortName(pair[0]), 1: shortName(pair[1]), h2h: 'Head-to-head' }, 'Game log player')}${both ? '' : dropdown('opponent', 'Opponent', options) + dropdown('split', 'Game split', { all: 'All games', home: 'Home', road: 'Away', wins: 'Wins', losses: 'Losses' })}</div></div>`;
    if (!games.length)
      return (
        top +
        (both
          ? noMeetings('log')
          : `<div class="chart-empty">No games match those filters.<button class="text-btn" data-x="reset-games" data-val="log">Reset filters</button></div>`)
      );
    const summary = (
      set,
      i,
    ) => `<div class="log-total side-${i}"><span>${portrait(pair[i])}<span><b>${esc(shortName(pair[i]))}</b><small>${set.filter((g) => g.win).length}W · ${set.filter((g) => !g.win).length}L</small></span></span>
 ${['pts', 'reb', 'ast', 'ts', 'tpm', 'pm'].map((k) => `<span><strong>${G.value(G.average(set, k), k)}</strong><small>${G.labels[k]}</small></span>`).join('')}</div>`;
    const header = Object.entries(fields)
      .map(
        ([key, name]) =>
          `<th ${ui.sort === key ? `aria-sort="${ui.order === 1 ? 'ascending' : 'descending'}"` : ''}><button data-x="sortLog" data-val="${key}">${name}${ui.sort === key ? (ui.order === 1 ? ' ↑' : ' ↓') : ''}</button></th>`,
      )
      .join('');
    const rows = games
      .map((g) => {
        const entries = both ? [g, meetings[1].find((other) => g.index === other.index)] : [g];
        return entries
          .map(
            (line, i) =>
              `<tr data-x="game" data-val="${g.index}" class="side-${both ? i : side} ${both && i ? 'duel-last' : ''}">${Object.keys(
                fields,
              )
                .map(
                  (k) =>
                    `<td>${k === 'date' ? `<button class="open-game" aria-label="Open ${esc(pair[both ? i : side].name)}, ${line.date}, ${opponent(line)}">${day(line)} ${icon('more', 14)}</button>` : k === 'opp' ? `<span class="opponent">${logo(line.team)}${cell(line, k)}</span>` : cell(line, k)}</td>`,
                )
                .join('')}</tr>`,
          )
          .join('');
      })
      .join('');
    return (
      top +
      `<section class="panel log-panel">
 ${both ? meetings.map(summary).join('') : summary(games, +side)}
 <div class="log-caption"><span>${games.length} game${games.length === 1 ? '' : 's'} · Select a row to see shot locations.</span><button class="quiet" data-x="logsCSV">${icon('download', 15)}Export CSV</button></div>
 <div class="table-pan"><table class="x-table log-table"><thead><tr>${header}</tr></thead><tbody>${rows}</tbody></table></div>
 ${both ? `<p class="minor">Games sorted by ${esc(shortName(pair[0]))}’s row.</p>` : ''}</section>`
    );
  }
  function exportLog() {
    const both = ui.logSide === 'h2h';
    const cols = [
      'date',
      'team',
      'opp',
      'scored',
      'allowed',
      'min',
      'pts',
      'reb',
      'ast',
      'stl',
      'blk',
      'tov',
      'fgm',
      'fga',
      'tpm',
      'tpa',
      'ftm',
      'fta',
      'pm',
    ];
    const csv = [
      ['Player', 'Game ID', ...cols],
      ...filteredGames().flatMap((g) => {
        const games = both ? [g, meetings[1].find((b) => b.index === g.index)] : [g];
        return games.map((line, i) => [
          pair[both ? i : ui.logSide].name,
          line.game,
          ...cols.map((k) => line[k]),
        ]);
      }),
    ]
      .map((row) => row.map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))
      .join('\r\n');
    saveFile(
      new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }),
      `CourtIQ-games-${ctx.year}.csv`,
    );
  }
  function gameDetails(games) {
    const same = games[0] && games[0].game === games[1]?.game;
    const cards = games
      .map((g, i) => {
        if (!g) return '';
        const s = G.shotData([g]);
        const mismatched =
          s.points.length !== g.fga ||
          s.points.filter((p) => p.made).length !== g.fgm ||
          s.points.filter((p) => p.v === 3).length !== g.tpa ||
          s.points.filter((p) => p.v === 3 && p.made).length !== g.tpm;
        return `<div class="detail-card side-${i}">
  <div class="shot-title"><span>${portrait(pair[i])}<span><b>${esc(pair[i].name)}</b><small>${day(g)}, ${g.date.slice(0, 4)} · ${g.team} ${opponent(g)}</small></span></span><b>${result(g)}</b></div>
  <div class="box-line">${['pts', 'reb', 'ast', 'stl', 'blk', 'tov', 'min', 'fgm', 'tpm', 'ftm', 'ts', 'pm'].map((k) => `<span><b>${cell(g, k)}</b><small>${fields[k]}</small></span>`).join('')}</div>
  ${court(s, i, null, true)}
  <div class="court-key"><span><i class="hit-key"></i>Made</span><span><i class="miss-key"></i>Missed</span></div>
  ${mismatched ? '<p class="minor">Recorded shot events differ from the box score for this game.</p>' : ''}</div>`;
      })
      .join('');
    const two = games.filter(Boolean).length > 1;
    ctx.modal(
      same ? 'Head-to-head game' : two ? 'Game comparison' : 'Game details',
      `<div class="detail-grid">${cards}</div>`,
      'game-modal' + (two ? ' double' : ''),
    );
  }
  const axes = Object.fromEntries(Object.entries(METRICS).map(([k, m]) => [k, m[0]]));
  const eastern = new Set('ATL BOS BKN CHA CHI CLE DET IND MIA MIL NYK ORL PHI TOR WAS'.split(' '));
  const defaults = {
    position: 'all',
    conference: 'all',
    club: 'all',
    pool: 'eligible',
    minutes: '0',
    games: '0',
    reference: 'average',
    pins: true,
  };
  Object.assign(ui, defaults);
  const camera = { zoom: 1, x: 0, y: 0 };
  const resetCamera = () => Object.assign(camera, { zoom: 1, x: 0, y: 0 });
  const clamp = (n, a, b) => Math.max(a, Math.min(n, b));
  function qualifies(p) {
    return (
      (ui.pool === 'all' || p.qualified) &&
      (ui.position === 'all' || p.pos === ui.position) &&
      (ui.conference === 'all' || (eastern.has(p.team) ? 'east' : 'west') === ui.conference) &&
      (ui.club === 'all' || p.team === ui.club) &&
      p.gp >= +ui.games &&
      p.min / p.gp >= +ui.minutes
    );
  }
  function mapPlayers() {
    return ctx.league.players
      .map((p) => ({
        p,
        side: pair.indexOf(p),
        inGroup: qualifies(p),
        a: metric(p, ui.mapX),
        b: metric(p, ui.mapY),
      }))
      .filter(
        (pt) => (pt.inGroup || (ui.pins && pt.side !== -1)) && Number.isFinite(pt.a) && Number.isFinite(pt.b),
      );
  }
  function reference(dots, axis) {
    const group = dots.filter((d) => d.inGroup);
    if (ui.reference === 'none' || (ui.reference === 'median' && !group.length)) return null;
    return ui.reference === 'average'
      ? ctx.league.averages.game[axis === 'a' ? ui.mapX : ui.mapY]
      : G.median(group.map((p) => p[axis]));
  }
  function mapPanel() {
    const dots = mapPlayers();
    const group = dots.filter((pt) => pt.inGroup);
    const selected =
      dots.find((pt) => pt.p.id === ui.selected) || group.find((pt) => pt.side === 0) || group[0] || dots[0];
    ui.selected = selected?.p.id ?? null;
    const axisMenu = (k) => Object.fromEntries(Object.entries(axes).filter(([key]) => key !== k));
    const clubs = Object.entries(COURT_DATA.teams)
      .filter(([t]) => ui.conference === 'all' || (eastern.has(t) ? 'east' : 'west') === ui.conference)
      .sort((a, b) => a[1].localeCompare(b[1]));
    const mins = {
      0: 'Any minutes',
      10: '10+ MPG',
      15: '15+ MPG',
      20: '20+ MPG',
      25: '25+ MPG',
      30: '30+ MPG',
      35: '35+ MPG',
    };
    const games = Object.fromEntries(
      [0, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80]
        .filter((i) => i <= Math.max(...ctx.league.players.map((p) => p.gp)))
        .map((i) => [i, i ? i + '+ games' : 'Any games']),
    );
    const tools = `<div class="explore-tools"><h2>League map</h2>
      <div class="tools map-tools"><span>X ${dropdown('mapX', 'Horizontal axis', axisMenu(ui.mapY))}</span>
      <button class="sq outline" aria-label="Swap axes" title="Swap axes" data-x="swapAxes">${icon('change', 17)}</button>
      <span>Y ${dropdown('mapY', 'Vertical axis', axisMenu(ui.mapX))}</span></div></div>
      <div class="map-controls">
      ${dropdown('pool', 'Player pool', { eligible: 'Qualified players', all: 'All players' })}
      ${dropdown('conference', 'Conference', { all: 'Both conferences', east: 'Eastern', west: 'Western' })}
      ${dropdown('club', 'League map team', { all: 'All teams', ...Object.fromEntries(clubs) })}
      ${dropdown('position', 'League map position', { all: 'All positions', ...positions })}
      ${dropdown('minutes', 'Minimum minutes per game', mins)}
      ${dropdown('games', 'Minimum games played', games)}</div>
      <div class="map-options"><button class="roll" data-x="pins" role="switch" aria-checked="${ui.pins}"><i></i>Pin comparison</button>
      <button class="quiet" data-x="clearMap">Reset filters</button></div>`;
    if (!selected)
      return (
        tools +
        '<div class="panel chart-empty"><b>No players meet these filters</b><span>Try fewer games or minutes, or switch to all players.</span></div>'
      );
    const lines =
      ui.reference === 'none'
        ? ''
        : `<span class="reference-key">${ui.reference === 'average' ? 'League avg' : 'Group median'} · ${[ui.mapX, ui.mapY].map((k, i) => METRICS[k][1] + ' ' + format(reference(dots, i ? 'b' : 'a'), k)).join(' &nbsp; ')}</span>`;
    const summary =
      group.length +
      ' player' +
      (group.length === 1 ? '' : 's') +
      (dots.length > group.length ? ' + ' + (dots.length - group.length) + ' pinned' : '');
    return (
      tools +
      `<div class="scatter-grid"><section class="panel scatter-panel">
    <div class="scatter-title"><div><h2>${METRICS[ui.mapY][1]} vs. ${METRICS[ui.mapX][1]}</h2><span class="minor">${summary}</span></div>
    <div class="map-zoom" role="group" aria-label="Chart zoom"><button data-x="smaller" aria-label="Zoom out">−</button><button data-x="resetZoom" aria-label="Reset zoom" title="Reset zoom">1×</button><button data-x="bigger" aria-label="Zoom in">+</button></div></div>
    <div class="map-reference">${dropdown('reference', 'Map reference lines', { average: 'League average', median: 'Group median', none: 'No reference' })}${lines}</div>
    <div id="league-plot" tabindex="0" role="slider" aria-label="Select player using left or right. Plus or minus zooms, 0 resets." aria-valuemin="1" aria-valuemax="${dots.length}"></div>
    <div class="map-footer">${pair.map((p, i) => (dots.some((pt) => pt.side === i) ? `<button class="side-${i}" data-x="locate" data-val="${p.id}">${portrait(p)}${esc(shortName(p))}${logo(p.team)}</button>` : '')).join('')}</div>
    <p class="minor">Select a player to inspect. Zoom with + or −, then drag to pan. Tap the zoom level to reset.</p>
    </section><aside class="panel map-details"><h2>Player spotlight</h2>
    <label class="select compact map-pick">${icon('search', 15)}<select aria-label="Inspect player" id="find-dot">${[
      ...dots,
    ]
      .sort((a, b) => a.p.name.localeCompare(b.p.name))
      .map(
        ({ p }) =>
          `<option value="${p.id}" ${ui.selected === p.id ? 'selected' : ''}>${esc(p.name)} · ${p.team}</option>`,
      )
      .join('')}</select>${icon('down', 15)}</label>
    <div id="spotlight" aria-live="polite">${spotlight(selected)}</div></aside></div>`
    );
  }
  function spotlight({ p, side }) {
    const rank = ctx.standings.find((r) => r.p.id === p.id);
    const stats = [...new Set([ui.mapX, ui.mapY, 'off', 'def', 'net', 'pts', 'ast', 'reb'])].slice(0, 6);
    return `<div class="map-bio">${portrait(p)}<div><b>${esc(p.name)}</b><small>${p.team} · ${p.pos} · ${p.gp} GP</small></div>${logo(p.team)}</div>
    <div class="map-stat map-head"><span>Stat</span><span>Player</span><span>Lg avg</span></div>
    ${stats
      .map((k, i) => {
        const v = metric(p, k),
          avg = ctx.league.averages.game[k];
        const better =
          Number.isFinite(v) &&
          Number.isFinite(avg) &&
          (METRICS[k][3] || 1) * (v - avg) > 0 &&
          format(v, k) !== format(avg, k);
        return `<div class="map-stat"><span title="${METRICS[k][0]}">${i <= 1 ? `<em>${i ? 'Y' : 'X'}</em>` : ''}${METRICS[k][1]}</span><b class="${better ? 'above' : ''}">${format(v, k)}</b><span>${format(avg, k)}</span></div>`;
      })
      .join('')}
    <div class="map-stat rank-line"><span>Weighted rank</span><b>${rank ? '#' + rank.rank : 'Unranked'}</b></div><small class="map-key">Green beats the qualified player average. Lower DRtg is better.</small>
    ${side === -1 ? `<p class="minor">Compare ${esc(shortName(p))} with</p><div class="buttons">${pair.map((a, i) => `<button data-x="compareDot" class="btn side-${i}" data-val="${i}">${esc(shortName(a))}</button>`).join('')}</div>` : `<button class="text-btn" data-act="change" data-side="${side}">Change ${esc(shortName(p))} ${icon('change', 15)}</button>`}`;
  }
  function scatterChart(el, w, h) {
    const dots = mapPlayers().sort((a, b) => a.a - b.a);
    if (!dots.length) return;
    const L = w < 420 ? 42 : 50,
      R = w - 22,
      T = 26,
      B = h - 42,
      W = R - L,
      H = B - T;
    const rx = reference(dots, 'a'),
      ry = reference(dots, 'b');
    const domain = (k, ref) => {
      const v = dots.map((pt) => pt[k]);
      if (Number.isFinite(ref)) v.push(ref);
      const lo = Math.min(...v),
        hi = Math.max(...v),
        space = (hi - lo) * 0.08 || 1;
      return [lo - space, hi + space];
    };
    const [x0, x1] = domain('a', rx),
      [y0, y1] = domain('b', ry);
    for (const pt of dots) {
      pt.u = (pt.a - x0) / (x1 - x0);
      pt.v = (y1 - pt.b) / (y1 - y0);
    }
    const bound = () => {
      for (const k of ['x', 'y']) camera[k] = clamp(camera[k], 0, 1 - 1 / camera.zoom);
    };
    const x = (u) => L + W * camera.zoom * (u - camera.x),
      y = (v) => T + H * camera.zoom * (v - camera.y);
    const axis = (t, key) => t + (METRICS[key][2] === 'pct' ? '%' : '');
    const area = (pt) => pt.x >= L && pt.x <= R && pt.y >= T && pt.y <= B;
    let visible = [],
      drag,
      raf;
    const measurer = document.createElement('canvas').getContext('2d');
    measurer.font = '600 13px Inter, sans-serif';
    function paint() {
      raf = null;
      const z = camera.zoom;
      const ticks = (lo, hi, offset, n) => {
        const a = lo + (hi - lo) * offset,
          b = a + (hi - lo) / z;
        return scale([a, b], n).ticks.filter((t) => (t - a) * (t - b) <= 0);
      };
      const lines =
        ticks(x0, x1, camera.x, w < 490 ? 4 : 8)
          .map((t) => {
            const xx = x((t - x0) / (x1 - x0));
            return `<line class="gridline" x1="${xx}" x2="${xx}" y1="${T}" y2="${B}"/><text x="${xx}" y="${B + 20}" text-anchor="middle">${axis(t, ui.mapX)}</text>`;
          })
          .join('') +
        ticks(y1, y0, camera.y, 6)
          .map((t) => {
            const yy = y((y1 - t) / (y1 - y0));
            return `<line class="gridline" x1="${L}" x2="${R}" y1="${yy}" y2="${yy}"/><text x="${L - 8}" y="${yy + 4}" text-anchor="end">${axis(t, ui.mapY)}</text>`;
          })
          .join('');
      const mx = x((rx - x0) / (x1 - x0)),
        my = y((y1 - ry) / (y1 - y0));
      const referenceLines = `<g class="median">${rx != null && mx >= L && mx <= R ? `<path d="M${mx} ${T}V${B}"/>` : ''}${ry != null && my >= T && my <= B ? `<path d="M${L} ${my}H${R}"/>` : ''}</g>`;
      for (const pt of dots) {
        pt.x = x(pt.u);
        pt.y = y(pt.v);
      }
      const priority = (pt) =>
        pt.p.id === ui.selected ? 1000000 : pt.side !== -1 ? 100000 : pt.p.pts / pt.p.gp;
      visible = dots.filter(area).sort((a, b) => priority(b) - priority(a));
      const marks = [...visible]
        .reverse()
        .map(
          (pt) =>
            `<g class="side-${pt.side}"><circle cx="${pt.x}" cy="${pt.y}" r="${pt.side === -1 ? 4.3 : 7}" class="${pt.side === -1 ? 'league-dot' : 'mark'}"/>${pt.p.id === ui.selected ? `<circle cx="${pt.x}" cy="${pt.y}" r="11" fill="none" stroke-width="1.8" stroke="var(--ink)"/>` : ''}</g>`,
        )
        .join('');
      // Only label occupied points when the whole chip fits without obscuring another label or highlighted dot.
      const zones = [],
        labels = [],
        leaders = [];
      const limit = w < 430 ? Math.min(4, Math.floor(z) + 1) : Math.min(12, 4 + Math.floor(z));
      for (const pt of visible) {
        if (labels.length >= limit) break;
        const name = shortName(pt.p),
          width = Math.min(W, Math.max(106, Math.ceil(measurer.measureText(name).width) + 75)),
          height = 32;
        const positions = [];
        for (const gap of [17, 52, 86]) {
          for (const top of [pt.y - gap - height, pt.y + gap]) {
            const left = clamp(pt.x - width / 2, L, R - width);
            if (top < T || top + height > B) continue;
            const inside = (p, m = 4) =>
              p.x >= left - m && p.x <= left + width + m && p.y >= top - m && p.y <= top + height + m;
            if (
              zones.some(
                (box) =>
                  left < box.right + 5 &&
                  left + width > box.left - 5 &&
                  top < box.bottom + 5 &&
                  top + height > box.top - 5,
              ) ||
              visible.some((q) => (q.side !== -1 || q.p.id === ui.selected) && inside(q, 10))
            )
              continue;
            const covered = visible.filter((q) => inside(q)).length;
            positions.push({ left, top, cost: covered * 20 + gap });
          }
        }
        const pos = positions.sort((a, b) => a.cost - b.cost)[0];
        if (!pos || (pos.cost > 55 && pt.side < 0 && pt.p.id !== ui.selected)) continue;
        const { left, top } = pos;
        zones.push({ left, top, right: left + width, bottom: top + height });
        const color =
          pt.side === 0
            ? 'var(--blue)'
            : pt.side === 1
              ? 'var(--orange)'
              : pt.p.id === ui.selected
                ? 'var(--ink)'
                : 'var(--quiet)';
        leaders.push(
          `<path stroke="${color}" fill="none" opacity=".8" d="M${pt.x} ${pt.y + (top < pt.y ? -9 : 9)} L${clamp(pt.x, left + 8, left + width - 8)} ${top < pt.y ? top + height : top}"/>`,
        );
        labels.push(
          `<span class="pin-name" data-dot="${pt.p.id}" style="--pin:${color};left:${left}px;top:${top}px;width:${width}px">${portrait(pt.p)}<b>${esc(name)}</b>${logo(pt.p.team)}</span>`,
        );
      }
      el.innerHTML = `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${lines}${referenceLines}<text class="axis-name" x="${L}" y="14">${METRICS[ui.mapY][1]}</text><text class="axis-name" x="${R}" y="${h - 1}" text-anchor="end">${METRICS[ui.mapX][1]}</text>${leaders.join('')}${marks}<g class="cross"></g></svg>${labels.join('')}<div class="hover-card" hidden></div>`;
      $('[data-x="resetZoom"]').textContent = +z.toFixed(1) + '×';
      $('[data-x="bigger"]').disabled = z >= 8;
      $('[data-x="smaller"]').disabled = z <= 1;
      el.classList.toggle('zoomed', z > 1);
    }
    function schedule() {
      if (!raf)
        raf = requestAnimationFrame(() => {
          if (el.isConnected && scatter?.el === el) paint();
        });
    }
    function zoom(factor, fx = 0.5, fy = 0.5) {
      const z = camera.zoom;
      if (!factor) resetCamera();
      else {
        camera.zoom = clamp(z * factor, 1, 8);
        const d = 1 / z - 1 / camera.zoom;
        camera.x += d * clamp(fx, 0, 1);
        camera.y += d * clamp(fy, 0, 1);
        bound();
      }
      schedule();
    }
    function choose(pt, focus = true) {
      if (!pt) return;
      ui.selected = pt.p.id;
      if (focus && !area(pt)) {
        camera.x = pt.u - 0.5 / camera.zoom;
        camera.y = pt.v - 0.5 / camera.zoom;
        bound();
      }
      one('#spotlight', spotlight(pt));
      $('#find-dot').value = pt.p.id;
      el.setAttribute('aria-valuenow', dots.indexOf(pt) + 1);
      el.setAttribute(
        'aria-valuetext',
        pt.p.name + ', ' + format(pt.a, ui.mapX) + ', ' + format(pt.b, ui.mapY),
      );
      paint();
    }
    scatter = { el, dots, choose, zoom };
    choose(
      dots.find((pt) => pt.p.id === ui.selected),
      false,
    );
    const nearest = (e) => {
      const id = e.target.closest?.('[data-dot]')?.dataset.dot;
      if (id) return visible.find((pt) => pt.p.id === +id);
      const r = el.getBoundingClientRect();
      let result = null,
        dist = 18;
      for (const pt of visible) {
        const d = Math.hypot(pt.x - e.clientX + r.left, pt.y - e.clientY + r.top);
        if (d < dist) {
          dist = d;
          result = pt;
        }
      }
      return result;
    };
    el.onwheel = (e) => {
      if (
        e.ctrlKey ||
        !e.deltaY ||
        (e.deltaY > 0 && camera.zoom === 1) ||
        (e.deltaY < 0 && camera.zoom === 8)
      )
        return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1.24 : 1 / 1.24, (e.clientX - r.left - L) / W, (e.clientY - r.top - T) / H);
    };
    el.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: camera.x, top: camera.y, pt: nearest(e) };
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove = (e) => {
      if (drag) {
        if (drag.id !== e.pointerId) return;
        const dx = e.clientX - drag.x,
          dy = e.clientY - drag.y;
        if (Math.hypot(dx, dy) > 4) drag.moved = true;
        if (drag.moved && camera.zoom > 1) {
          camera.x = drag.left - dx / (W * camera.zoom);
          camera.y = drag.top - dy / (H * camera.zoom);
          bound();
          schedule();
        }
        return;
      }
      if (e.pointerType === 'touch') return;
      const pt = nearest(e);
      if (!pt) return hideHover(el);
      $('.cross', el).innerHTML =
        `<circle cx="${pt.x}" cy="${pt.y}" r="6" fill="var(--ink)" stroke="var(--surface)"/>`;
      tooltip(
        el,
        `<div class="map-tip">${portrait(pt.p)}<b>${esc(pt.p.name)}</b>${logo(pt.p.team)}</div><small>${METRICS[ui.mapX][1]} ${format(pt.a, ui.mapX)} · ${METRICS[ui.mapY][1]} ${format(pt.b, ui.mapY)}</small>`,
        pt.x,
        pt.y,
      );
    };
    el.onpointerup = (e) => {
      if (e.pointerId === drag?.id) {
        if (!drag.moved) choose(drag.pt);
        drag = null;
      }
    };
    el.onpointercancel = el.onlostpointercapture = () => {
      drag = null;
    };
    el.onpointerleave = el.onblur = () => hideHover(el);
    el.onkeydown = (e) => {
      const i = dots.findIndex((pt) => pt.p.id === ui.selected);
      const actions = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: dots.length - 1 };
      if (e.key in actions) {
        e.preventDefault();
        choose(dots[clamp(actions[e.key], 0, dots.length - 1)]);
      }
      if (['+', '=', '-', '0'].includes(e.key)) {
        e.preventDefault();
        zoom(e.key === '0' ? 0 : e.key === '-' ? 1 / 1.5 : 1.5);
      }
    };
  }
  function openMap() {
    if (!$('#explorer')) return;
    ui.view = 'map';
    draw();
    $('.explorer-head').scrollIntoView({ block: 'start' });
  }
  function saveFile(blob, name) {
    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 5000);
  }
  async function exportCard() {
    const { stats, year, mode, notify, league } = ctx;
    const players = pair.slice();
    const averages = league.averages[mode];
    const portraits = Array.from(document.querySelectorAll('.matchup .portrait'));
    await Promise.allSettled([document.fonts.ready, ...portraits.map((p) => p.decode())]);
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 558 + stats.length * 66;
    const c = canvas.getContext('2d'),
      colors = ['#64b0ff', '#ff945c'];
    const text = (s, x, y, size, color, align = 'center', maxWidth = 1150, font = 'Inter', weight = 600) => {
      c.fillStyle = color;
      c.font = `${weight} ${size}px ${font}, sans-serif`;
      c.textAlign = align;
      c.fillText(s, x, y, maxWidth);
    };
    const rect = (x, y, w, h, fill) => {
      c.fillStyle = fill;
      c.fillRect(x, y, w, h);
    };
    rect(0, 0, 1200, canvas.height, '#0d1017');
    text('COURT', 50, 66, 46, '#fff', 'left', 350, 'Barlow', 800);
    text('IQ', 50 + c.measureText('COURT').width, 66, 46, colors[1], 'left', 65, 'Barlow', 800);
    text(
      `${seasonLabel(year)}  /  ${CourtStats.MODES[mode].toUpperCase()}`,
      1150,
      61,
      25,
      '#c8d0db',
      'right',
    );
    players.forEach((p, i) => {
      const x = i * 600;
      const img = portraits[i];
      if (location.protocol !== 'file:' && img?.naturalWidth && new URL(img.src).origin === location.origin) {
        const w = (232 * img.naturalWidth) / img.naturalHeight;
        c.drawImage(img, x + 300 - w / 2, 108, w, 232);
      } else {
        text(p.team, x + 300, 266, 120, colors[i], 'center', 520, 'Barlow', 800);
      }
      rect(x, 340, 600, 83, '#171d27');
      rect(x, 100, 600, 6, colors[i]);
      text(p.name.toUpperCase(), x + 300, 394, 48, 'white', 'center', 520, 'Barlow', 800);
    });
    text('VS', 600, 232, 48, '#fff', 'center', 100, 'Barlow', 800);
    stats.forEach((k, j) => {
      const values = players.map((p) => metric(p, k, mode));
      const max = Math.max(Math.abs(averages[k] ?? 0), ...values.map(Math.abs)) || 1;
      const y = 474 + j * 66;
      text(METRICS[k][1], 600, y - 10, 24, '#d2d9e3');
      text('Avg ' + format(averages[k], k, mode), 600, y + 13, 18, '#a1aabe');
      values.forEach((v, i) => {
        const size = (Math.abs(v) / max) * 332;
        rect(i ? 694 : 174, y - 16, 332, 10, '#303743');
        rect(i ? 694 : 506 - size, y - 16, size, 10, colors[i]);
        text(format(v, k, mode), i ? 1156 : 44, y, 29, colors[i], i ? 'right' : 'left', 121);
      });
    });
    text(
      'NBA Stats via hoopR + BoxScore Lab  •  CC BY 4.0',
      44,
      canvas.height - 42,
      20,
      '#a1aabe',
      'left',
      792,
    );
    if (year === '2026') text('Through Dec 29, 2026', 1155, canvas.height - 42, 20, '#a1aabe', 'right');
    canvas.toBlob((blob) => {
      if (blob) saveFile(blob, `CourtIQ-${shortName(players[0])}-vs-${shortName(players[1])}-${year}.png`);
      else notify('Unable to create an image in this browser.');
    }, 'image/png');
  }
  document.addEventListener('change', (e) => {
    const { id, value } = e.target;
    if (id === 'find-dot') return scatter.choose(scatter.dots.find((pt) => pt.p.id === +value));
    if (!id.startsWith('ex-')) return;
    const key = id.slice(3);
    if (!(key in ui)) return;
    ui[key] = value;
    if (key === 'range' || key === 'period') ui.zone = -1;
    if (key === 'conference') ui.club = 'all';
    if (key in defaults || ['mapX', 'mapY'].includes(key)) resetCamera();
    if (['mapX', 'mapY', 'position'].includes(key) && data === undefined) loadYear(ctx.year);
    draw('#' + id);
  });
  document.addEventListener('click', (e) => {
    const zone = e.target.closest('[data-zone]');
    if (zone) {
      const z = +zone.dataset.zone;
      ui.zone = z === ui.zone ? -1 : z;
      draw(`.zone-pills [data-zone="${z}"]`);
      return;
    }
    const btn = e.target.closest('[data-x]');
    if (!btn) return;
    const { x: action, val } = btn.dataset;
    let focus = `[data-x="${action}"]${val === undefined ? '' : `[data-val="${val}"]`}`;
    switch (action) {
      case 'view':
      case 'shotView':
      case 'mix':
      case 'logSide':
        ui[action] = val;
        if (action === 'logSide') Object.assign(ui, { split: 'all', opponent: 'all' });
        break;
      case 'retry':
        return mount(ctx);
      case 'replay':
        return CourtReplay.jump();
      case 'card':
        return exportCard().catch(() => ctx.notify('This browser could not export the matchup image.'));
      case 'roll':
        ui.rolling = !ui.rolling;
        break;
      case 'game':
        return gameDetails(logs.map((log) => log.find((g) => g.index === +val)));
      case 'reset-games':
        if (val === 'log') Object.assign(ui, { logSide: '0', split: 'all', opponent: 'all' });
        else ui[val] = 'season';
        break;
      case 'duels':
        Object.assign(ui, { view: 'log', split: 'all', opponent: 'all', logSide: 'h2h' });
        draw();
        $('.explorer-head').scrollIntoView({ block: 'start' });
        return;
      case 'logsCSV':
        return exportLog();
      case 'sortLog':
        ui.order = ui.sort === val ? -ui.order : -1;
        ui.sort = val;
        break;
      case 'locate':
        return scatter.choose(scatter.dots.find((pt) => pt.p.id === +val));
      case 'bigger':
        return scatter.zoom(1.5);
      case 'smaller':
        return scatter.zoom(1 / 1.5);
      case 'resetZoom':
        return scatter.zoom(0);
      case 'pins':
        ui.pins = !ui.pins;
        resetCamera();
        break;
      case 'clearMap':
        Object.assign(ui, defaults, { selected: null });
        resetCamera();
        break;
      case 'swapAxes':
        resetCamera();
        [ui.mapX, ui.mapY] = [ui.mapY, ui.mapX];
        break;
      case 'compareDot': {
        const keep = +val;
        ui.view = 'overview';
        ctx.replace(1 - keep, ui.selected);
        $('.matchup').scrollIntoView({ block: 'start' });
        return;
      }
      default:
        return;
    }
    draw(focus);
  });
  return { mount, resetView, openMap };
})();
