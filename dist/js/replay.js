/* Use only one playback loop, even if a matchup or season is replaced. */
globalThis.CourtReplay = (() => {
  'use strict';
  const { icon, esc, portrait, shortName, select } = CourtViews;
  const G = CourtGames,
    F = CourtFlight;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let playing = !motion.matches,
    speed = 1,
    view = 0,
    side = 0,
    previousPair,
    active;
  const memory = new Map();
  const route = () => ({ '#replay': 'season', '#replay/last': '1' })[location.hash];
  const glyphs = {
    play: '<path d="M6 3v18l15-9Z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
    prev: '<path d="M5 5v14M19 5 9 12l10 7Z" fill="currentColor"/>',
    next: '<path d="M19 5v14M5 5l10 7-10 7Z" fill="currentColor"/>',
    camera: '<path d="M3 8 12 3l9 5v9l-9 5-9-5Zm0 0 9 5 9-5m-9 5v9"/>',
    rotate:
      '<path d="M15 3.5C19.7 4 22 5.8 22 8s-4.5 4-10 4S2 10.2 2 8s2.3-4 7-4.5M6 1l3 2.5L6 6.5M8 15c.4 4 2 7 4 7s3.6-3 4-7"/>',
    resetView: '<path d="M3 4v6h6M3 10a9 9 0 1 1 2 8"/>',
    jump: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5 15 12l-5 3.5Z" fill="currentColor" stroke-width="1"/>',
  };
  const glyph = (name, size = 18) =>
    `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8">${glyphs[name]}</svg>`;
  const label = (name) => `title="${name}" aria-label="${name}"`;
  const pct = (m, a) => (a ? `${((m * 100) / a).toFixed(1)}%` : '—');
  const button = (action, text, contents = '') =>
    `<button data-r="${action}" ${label(text)}>${contents || glyph(action)}</button>`;
  const customView = () => typeof view === 'object';
  const cameraButton = () =>
    customView()
      ? glyph('resetView', 16) + '<span>Reset view</span>'
      : glyph('camera', 16) + `<span>${['Angle', 'Side 1', 'Side 2', 'High'][view]}</span>`;
  const cameraLabel = () => (customView() ? 'Reset view' : 'Change court angle');
  const dates = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const zoneLabels = [
    'At rim',
    'Paint (non-rim)',
    'Mid-range',
    'Left corner 3',
    'Above the break 3',
    'Right corner 3',
  ];
  const jumpButton = () =>
    `<button class="quiet replay-link" data-x="replay" ${label('Jump to shot replay')}>${glyph('jump')}<span>Shot replay</span></button>`;
  function jump() {
    const panel = document.getElementById('shot-replay');
    if (!panel?.firstElementChild) return;
    panel.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'start', behavior: motion.matches ? 'instant' : 'smooth' });
  }
  function dispose() {
    active?.dispose();
    active = null;
  }
  function mount({ pair, logs, ui, ranges, periods, update, modal, showGame, key }) {
    dispose();
    const root = document.getElementById('shot-replay');
    if (!root || !logs) return;
    if (previousPair !== key) {
      previousPair = key;
      side = 0;
    }
    const games = G.sample(logs, ui.range)[side];
    const lastGame = ui.range === '1' ? games[0] : null;
    const matchLabel = (game) =>
      `${dates.format(new Date(game.date))} · ${game.team} ${game.home || game.neutral ? 'vs' : '@'} ${game.opp}`;
    const { stats, points } = G.shotData(games, ui.period.replace('q', ''));
    const dist = F.distribution(points, ui.zone);
    const { makes, attempts, made, omitted } = dist;
    const player = pair[side];
    const ranked = stats.map((r, z) => ({ ...r, z })).sort((a, b) => b.attempts - a.attempts);
    const find = (selector) => root.querySelector(selector);
    const amount = ui.zone < 0 ? 'All zones' : zoneLabels[ui.zone];
    const clearFilter = ui.zone >= 0 ? 'All zones' : ui.period !== 'all' ? 'All periods' : 'Show season';
    const buttons = pair
      .map(
        (p, i) =>
          `<button data-r-side="${i}" aria-label="Show ${esc(p.name)} shots" aria-pressed="${side === i}" class="side-${i}">${portrait(p)}<span>${esc(shortName(p))}</span></button>`,
      )
      .join('');
    const zoneRows = ranked
      .map(
        ({
          attempts: n,
          made: m,
          z,
        }) => `<button class="freq-row" data-region="${z}" aria-pressed="${ui.zone === z}" title="${m} of ${n} made · ${pct(m, n)} FG" ${n ? '' : 'disabled'}>
    <span>${zoneLabels[z]}</span><small>${n}</small><b>${pct(n, points.length)}</b>
    <span class="freq-track"><i style="width:${points.length ? (100 * n) / points.length : 0}%"></i></span></button>`,
      )
      .join('');
    const play = () => (playing ? 'pause' : 'play');
    const current = key + '|' + [side, ui.range, ui.period, ui.zone].join('|');
    const saved = memory.get(current);
    let index = Math.min(saved?.index || 0, Math.max(0, makes.length - 1));
    let progress = saved?.progress ?? (playing ? 0 : 0.34),
      scene,
      hover = null,
      frameId,
      cameraFrame,
      drag,
      last,
      visible = false,
      closed = false;
    root.innerHTML = `<section class="panel replay-panel side-${side}" aria-labelledby="replay-title">
  <div class="replay-head"><h2><span id="replay-title">Shot distribution</span><button class="sq info" data-r="info" ${label('About the shot animation')}>${icon('info', 17)}</button></h2>
    <div class="replay-pair" role="group" aria-label="Shot replay player">${buttons}</div>
    <div class="tools">${select('replay-range', 'Replay sample', ranges, ui.range, '', 'compact')}${select('replay-period', 'Replay period', periods, ui.period, '', 'compact')}</div>
  </div>
  <div class="replay-body">
   <div class="theater">
     <div class="stage">
       <div class="replay-meta"><button data-r="box" title="Open this game's box score"></button>${button('camera', cameraLabel(), cameraButton())}</div>
       <canvas role="img" tabindex="0" aria-describedby="court-instructions" aria-label="${esc(player.name)}. ${lastGame ? esc(matchLabel(lastGame)) + '. ' : ''}${amount}. ${made} makes in ${attempts} attempts. Brighter, larger hexagons indicate more attempts."></canvas>
       <span id="court-instructions" class="sr-only">Drag horizontally to rotate the court and vertically to tilt it. You can also use the arrow keys. Press Home to reset the view.</span>
       <div class="spot-readout" hidden></div>
       <div class="court-key-row">
        <div class="density-key"><span>Fewer</span><div>${[1, 2, 3, 4, 5].map((i) => `<i style="opacity:${0.2 + 0.16 * i}"></i>`).join('')}</div><span>More attempts</span></div>
        <span class="drag-hint">${glyph('rotate', 16)}Drag to rotate</span>
       </div>
     </div>
     ${!makes.length ? `<div class="empty-film"><span>${attempts ? 'No makes on this half court' : 'No attempts in this sample'}</span><button class="text-btn" data-r="reset">${clearFilter}</button></div>` : ''}
     <div class="transport" ${makes.length ? '' : 'hidden'}>
      ${button('toggle', playing ? 'Pause animation' : 'Play animation', glyph(play()))}
      ${button('prev', 'Previous made shot')}${button('next', 'Next made shot')}
      <input class="seek" type="range" aria-label="Select made shot" min="1" max="${Math.max(1, makes.length)}" value="${index + 1}" ${makes.length < 2 ? 'disabled' : ''}>
      <span class="make-index"></span>
      ${button('speed', 'Change playback speed', speed + '×')}
     </div>
   </div>
   <div class="replay-details">
    <div class="freq-heading"><h3>Share of attempts</h3><button class="text-btn" data-region="-1" aria-pressed="${ui.zone < 0}">All zones</button></div>
    <div class="freq-rows" role="group" aria-label="Filter replay by shot location">${zoneRows}</div>
    <div class="replay-summary"><div><small>${amount}</small><b>${made} / ${attempts} <span>FG</span></b></div><div><small>Accuracy</small><b>${pct(made, attempts)}</b></div></div>
   </div>
  </div>
  <p class="minor">The court shows recorded attempts. Only makes are animated, with simulated flight paths.${omitted ? ` ${omitted} beyond half court included in totals.` : ''}</p>
  </section>`;
    const canvas = find('canvas'),
      seek = find('.seek'),
      readout = find('.spot-readout');
    const ctrl = (a) => find(`[data-r="${a}"]`);
    if (!makes.length) root.querySelectorAll('.transport button').forEach((el) => (el.disabled = true));
    if (makes.length < 2) ctrl('next').disabled = ctrl('prev').disabled = true;
    function caption() {
      const p = makes[index];
      ctrl('box').hidden = !p && !lastGame;
      find('.make-index').textContent = (p ? index + 1 : 0) + ' / ' + makes.length;
      if (!p) {
        if (lastGame)
          ctrl('box').innerHTML = `<span><b>Last game</b></span><span>${esc(matchLabel(lastGame))}</span>`;
        return;
      }
      const { period, game } = p;
      const location = `${(Math.hypot(p.x, p.y) / 10).toFixed(1)} ft`;
      const line = `${matchLabel(game)} · ${period > 4 ? 'OT' + (period - 4) : 'Q' + period}`;
      ctrl('box').innerHTML = `<span><b>${p.v}PT</b> ${location}</span><span>${esc(line)}</span>`;
      seek.value = index + 1;
      seek.setAttribute('aria-valuetext', `Make ${index + 1} of ${makes.length}. ${line}. ${location}.`);
      seek.style.setProperty('--complete', `${(100 * (index + 1)) / makes.length}%`);
    }
    function draw() {
      scene?.frame(index, progress, hover?.cell);
    }
    function resize() {
      cancelAnimationFrame(cameraFrame);
      cameraFrame = null;
      if (closed) return;
      scene = CourtScene.renderer(canvas, dist, side, view);
      clearSpot();
      draw();
    }
    function setView(next) {
      const wasCustom = customView();
      view = next;
      if (!wasCustom || !customView()) {
        const btn = ctrl('camera');
        btn.title = cameraLabel();
        btn.setAttribute('aria-label', cameraLabel());
        btn.innerHTML = cameraButton();
      }
      // Multiple pointer moves can arrive before a single frame. Only project
      // the final pose and leave the playback index and clock untouched.
      if (cameraFrame == null) cameraFrame = requestAnimationFrame(resize);
    }
    function setIndex(i, at = playing ? 0 : 0.34) {
      if (!makes.length) return;
      index = (i + makes.length) % makes.length;
      progress = at;
      caption();
      draw();
    }
    function tick(now) {
      if (closed || !root.isConnected || !visible || !playing || !makes.length) return;
      if (!document.hidden && !document.querySelector('dialog[open]') && last != null) {
        const duration = (F.path(makes[index]).flight + 0.92) * 1170;
        progress += (Math.min(250, now - last) * speed) / duration;
        if (progress >= 1) setIndex(index + 1, 0);
        else if (cameraFrame == null) draw();
      }
      last = now;
      frameId = requestAnimationFrame(tick);
    }
    function sync() {
      if (closed) return;
      cancelAnimationFrame(frameId);
      last = null;
      const name = (playing ? 'Pause' : 'Play') + ' animation';
      const toggle = ctrl('toggle');
      toggle.setAttribute('aria-label', name);
      toggle.title = name;
      toggle.innerHTML = glyph(play());
      if (visible && playing && makes.length && !document.hidden) frameId = requestAnimationFrame(tick);
    }
    function clearSpot() {
      hover = null;
      readout.hidden = true;
      canvas.classList.remove('can-replay');
    }
    function inspect(e) {
      if (!scene) return null;
      const r = canvas.getBoundingClientRect();
      const target = scene.nearest(e.clientX - r.left, e.clientY - r.top);
      if (target === hover) return target;
      hover = target;
      readout.hidden = !target;
      canvas.classList.toggle('can-replay', !!target?.cell.made);
      if (target) {
        const { cell, center } = target;
        readout.textContent = `${cell.made} / ${cell.count} FG · ${pct(cell.made, cell.count)}`;
        readout.style.left = `${Math.max(76, Math.min(r.width - 76, center[0]))}px`;
        readout.style.top = canvas.offsetTop + (center[1] < 46 ? center[1] + 12 : center[1] - 42) + 'px';
      }
      draw();
      return target;
    }
    canvas.onpointerdown = (e) => {
      if (!e.isPrimary || e.button !== 0 || drag) return;
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    };
    canvas.onpointermove = (e) => {
      if (!drag) return inspect(e);
      if (drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.x,
        dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 7 : 4)) return;
        drag.moved = true;
        clearSpot();
        canvas.classList.add('rotating');
      }
      drag.x = e.clientX;
      drag.y = e.clientY;
      setView(F.orbit(view, (-300 * dx) / canvas.clientWidth, (100 * dy) / canvas.clientHeight));
    };
    canvas.onpointerup =
      canvas.onpointercancel =
      canvas.onlostpointercapture =
        (e) => {
          if (e.pointerId !== drag?.id) return;
          const tap = e.type === 'pointerup' && !drag.moved;
          drag = null;
          canvas.classList.remove('rotating');
          if (tap) {
            const target = inspect(e);
            if (target?.cell.made) setIndex(makes.indexOf(target.cell.shots.at(-1)));
          }
        };
    canvas.onpointerleave = () => {
      if (drag || !hover) return;
      clearSpot();
      draw();
    };
    canvas.onkeydown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || drag) return;
      const turns = { ArrowLeft: [10, 0], ArrowRight: [-10, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] };
      if (e.key === 'Home') setView(0);
      else if (turns[e.key]) setView(F.orbit(view, ...turns[e.key]));
      else return;
      e.preventDefault();
    };
    seek.oninput = () => {
      playing = false;
      sync();
      setIndex(+seek.value - 1, 0.34);
    };
    ctrl('toggle').onclick = () => {
      playing = !playing;
      sync();
    };
    ctrl('next').onclick = () => setIndex(index + 1);
    ctrl('prev').onclick = () => setIndex(index - 1);
    ctrl('speed').onclick = () => {
      speed = speed === 1 ? 2 : speed === 2 ? 0.5 : 1;
      ctrl('speed').textContent = speed + '×';
    };
    ctrl('camera').onclick = () => setView(customView() ? 0 : (view + 1) % 4);
    ctrl('box').onclick = () => showGame(makes[index]?.game || lastGame);
    ctrl('info').onclick = () =>
      modal(
        'Shot distribution',
        `<p>Choose a player, then select a zone to isolate it. Each bar shows that zone’s share of the player’s attempts in this sample. The court groups nearby shots into hexagons. Size and brightness increase with attempt count on a logarithmic scale relative to the busiest spot in view.</p>
   <p>Last game uses each player’s latest recorded appearance in the selected season. The two dates may differ. Select the game label to open the box score.</p>
   <p>Drag left or right to rotate and up or down to tilt. Use Reset view to return to the starting angle. With the court focused, the arrow keys change the view and Home resets it.</p>
   <p>Hover over a spot for makes and attempts. Select a spot with a make to replay it. Drag the timeline to pause on a make.</p>
   <p>The replay cycles through recorded makes on this half court. The feed gives the location, period and result. Height, speed, spin, flight and net motion are simulated. Attempts beyond half court count in totals only.</p>`,
        'help',
      );
    root.querySelectorAll('[data-r-side]').forEach(
      (btn) =>
        (btn.onclick = () => {
          side = +btn.dataset.rSide;
          update({}, `[data-r-side="${side}"]`);
        }),
    );
    root.querySelectorAll('[data-region]').forEach(
      (btn) =>
        (btn.onclick = () => {
          const z = +btn.dataset.region;
          update({ zone: ui.zone === z ? -1 : z }, `[data-region="${z}"]`);
        }),
    );
    if (ctrl('reset'))
      ctrl('reset').onclick = () => {
        if (ui.zone >= 0) update({ zone: -1 }, '[data-region="-1"]');
        else if (ui.period !== 'all') update({ period: 'all' }, '#replay-period');
        else update({ range: 'season' }, '#replay-range');
      };
    for (const field of ['range', 'period']) {
      const id = '#replay-' + field;
      find(id).onchange = (e) => update({ [field]: e.target.value, zone: -1 }, id);
    }
    caption();
    let io, ro;
    if (window.IntersectionObserver) {
      io = new IntersectionObserver((entries) => {
        visible = entries.at(-1).isIntersecting;
        if (visible && !scene) resize();
        sync();
      });
      io.observe(canvas);
    } else {
      visible = true;
      resize();
      sync();
    }
    if (window.ResizeObserver) {
      ro = new ResizeObserver(() => {
        if (visible) resize();
        else scene = null;
      });
      ro.observe(canvas);
    }
    document.addEventListener('visibilitychange', sync);
    active = {
      sync,
      dispose: () => {
        closed = true;
        memory.set(current, { index, progress });
        if (memory.size > 50) memory.delete(memory.keys().next().value);
        cancelAnimationFrame(frameId);
        cancelAnimationFrame(cameraFrame);
        ro?.disconnect();
        io?.disconnect();
        document.removeEventListener('visibilitychange', sync);
      },
    };
  }
  motion.addEventListener('change', () => {
    if (motion.matches) {
      playing = false;
      active?.sync();
    }
  });
  return { mount, dispose, jump, jumpButton, route };
})();
