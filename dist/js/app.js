/* CourtIQ. Browser-local UI, no network calls or API key required. */
(() => {
  'use strict';
  const {
    METRICS,
    DEFAULT_STATS,
    MODES,
    FACTORS,
    PRESETS,
    metric,
    format,
    prepare,
    score,
    rank,
    searchKey,
    exportCsv,
  } = CourtStats;
  const {
    icon,
    esc,
    seasonLabel,
    shortName,
    select,
    square,
    portrait,
    positions,
    playerCard,
    legend,
    statRows,
    profileChart,
  } = CourtViews;
  const { teams, seasons } = COURT_DATA;
  const $ = (selector, el = document) => el.querySelector(selector);
  const main = $('#main'),
    dialog = $('#dialog');
  const years = Object.keys(seasons).sort().reverse();
  const cache = new Map();
  const defaults = {
    season: years[0],
    ids: [201939, 1629029],
    mode: 'game',
    stats: DEFAULT_STATS,
    weights: PRESETS.Balanced,
    view: 'bars',
    profile: 'radar',
  };
  const personal = { ...defaults };
  let state = personal,
    match = null;
  const board = CourtMatches;
  const tabs = {
    matches: ['Matches', 'calendar'],
    compare: ['Players', 'players'],
    rankings: ['Rankings', 'rank'],
    saved: ['Saved', 'save'],
  };
  const filters = { team: 'all', position: 'all', q: '', sort: 'score', direction: -1 };
  let page, league, standings, pair, timer, picker, draft, modalOpener;

  function read(key, fallback) {
    try {
      return JSON.parse(localStorage.getItem('courtiq.v1.' + key)) ?? fallback;
    } catch {
      return fallback;
    }
  }
  function write(key, data) {
    try {
      localStorage.setItem('courtiq.v1.' + key, JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }
  function seasonData(s) {
    if (!cache.has(s)) cache.set(s, prepare(seasons[s], teams));
    return cache.get(s);
  }
  function valid(a) {
    return (
      a &&
      years.includes(a.season) &&
      Array.isArray(a.ids) &&
      a.ids.length === 2 &&
      a.ids[0] !== a.ids[1] &&
      a.ids.every((id) => seasonData(a.season).byId.has(id)) &&
      Object.hasOwn(MODES, a.mode) &&
      Array.isArray(a.stats) &&
      a.stats.length > 0 &&
      a.stats.length <= Object.keys(METRICS).length &&
      a.stats.every((k) => Object.hasOwn(METRICS, k)) &&
      Array.isArray(a.weights) &&
      a.weights.length === FACTORS.length &&
      a.weights.some((n) => n > 0) &&
      a.weights.every((n) => Number.isInteger(n) && n >= 0 && n <= 100) &&
      ['bars', 'table'].includes(a.view) &&
      ['radar', 'bars'].includes(a.profile)
    );
  }
  function restore(saved) {
    for (const k of Object.keys(defaults)) state[k] = saved[k];
  }
  const stored = read('last', null);
  if (valid(stored)) {
    restore(stored);
    if (state.stats.join() === DEFAULT_STATS.slice(0, 9).join() && !read('metricsV5', false))
      state.stats = DEFAULT_STATS;
  }
  write('metricsV5', true);
  const storedSaves = read('saved', []);
  let saves = Array.isArray(storedSaves) ? storedSaves.filter(valid) : [];
  document.documentElement.dataset.theme = read('theme', 'dark') === 'light' ? 'light' : 'dark';

  function sync() {
    league = seasonData(state.season);
    pair = state.ids.map((id) => league.byId.get(id));
    standings = rank(league.eligible, state.weights);
    if (!match) write('last', state);
  }
  function notify(message) {
    clearTimeout(timer);
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('visible');
    timer = setTimeout(() => toast.classList.remove('visible'), 3700);
  }
  function header() {
    $('#nav').innerHTML = Object.entries(tabs)
      .map(
        ([href, [label, ico]]) =>
          `<a href="#${href}" ${page === href ? 'aria-current="page"' : ''}>${icon(ico, 18)}${label}</a>`,
      )
      .join('');
    const dark = document.documentElement.dataset.theme === 'dark';
    $('#head-actions').innerHTML =
      `<button class="quiet" data-act="help" aria-label="How it works">${icon('help', 18)}<span>How it works</span></button><span class="divider"></span>
      ${square('theme', dark ? 'sun' : 'moon', dark ? 'Switch to light mode' : 'Switch to dark mode', 'bare')}`;
  }
  function seasonPicker() {
    const options = years
      .map(
        (s) =>
          `<option value="${s}" ${state.season === s ? 'selected' : ''}>${seasonLabel(s)} Season</option>`,
      )
      .join('');
    return `<label class="select season">${icon('calendar', 18)}<select aria-label="Regular season" id="season">${options}</select>${icon('down', 15)}</label>`;
  }
  const presetName = (weights) =>
    Object.keys(PRESETS).find((k) => PRESETS[k].every((w, i) => w === weights[i])) || 'Custom';
  const savedIndex = () =>
    saves.findIndex((a) =>
      Object.keys(defaults).every((k) => JSON.stringify(a[k]) === JSON.stringify(state[k])),
    );
  function saveButton() {
    const saved = savedIndex() !== -1;
    return `<button data-act="save" class="btn ${saved ? 'stored' : 'primary'}" aria-pressed="${saved}">${icon(saved ? 'saved' : 'save', 17)}${saved ? 'Saved' : 'Save matchup'}</button>`;
  }
  function statPanel() {
    return `<section class="panel stats-panel" aria-label="Stat comparison">
      <div class="panel-head"><h2>Stat comparison</h2><div class="tools">
      ${select('mode', 'Stat basis', MODES, state.mode, '', 'compact')}
      ${square('stats', 'sliders', 'Customize stats', 'outline')}
      </div></div>
      <div class="stat-body">${statRows(pair, state.stats, state.mode, state.view, league.averages[state.mode])}</div>
      <p class="benchmark">Avg = mean of ${league.eligible.length} qualified players for this season, excluding missing values.${state.stats.some((k) => ['off', 'def', 'net'].includes(k)) ? ' ORtg and DRtg are team points scored and allowed per 100 possessions with the player on court. Lower DRtg is better. Net is the difference.' : ''}</p>
      <div class="panel-foot"><div class="segmented" role="group" aria-label="Comparison view">
        <button data-act="view" data-value="bars" aria-pressed="${state.view === 'bars'}">${icon('rows', 16)}Bars</button>
        <button data-act="view" data-value="table" aria-pressed="${state.view === 'table'}">${icon('table', 16)}Table</button>
      </div><button class="quiet export" data-act="csv">${icon('download', 16)}Export CSV</button></div>
    </section>`;
  }
  function profilePanel() {
    return `<section class="panel profile-panel" aria-label="Skill profile">
      <div class="panel-head"><h2>Skill profile${square('profile-help', 'info', 'About skill percentiles', 'info')}</h2>
      <div class="segmented" role="group" aria-label="Skill profile view">
        ${square('profile', 'radar', 'Radar chart', '', `data-value="radar" aria-pressed="${state.profile === 'radar'}"`)}
        ${square('profile', 'bars', 'Bar chart', '', `data-value="bars" aria-pressed="${state.profile === 'bars'}"`)}
      </div></div>
      ${profileChart(pair, state.profile)}${legend(pair)}
    </section>`;
  }
  function scorePanel() {
    return `<section class="panel score-panel" aria-label="Weighted score">
      <div class="panel-head"><h2>Weighted score${square('score-help', 'info', 'About the weighted score', 'info')}</h2>
      <button class="text-btn" data-act="weights">${icon('sliders', 16)}Edit weights</button></div>
      <div class="scores">${pair
        .map((p, i) => {
          const r = standings.find((row) => row.p.id === p.id);
          return `<div class="score side-${i}"><b>${score(p.profile, state.weights)?.toFixed(1) ?? '—'}</b>
        <div><span class="score-name">${esc(shortName(p))}</span><a href="#rankings" title="View rankings">${r ? '#' + r.rank + ' in league' : 'Unranked'}</a></div></div>`;
        })
        .join('')}</div>
    </section>`;
  }
  function comparison() {
    const title = match ? '<h2>Player comparison</h2>' : '<h1>Player Comparison</h1>';
    return `${match ? board.details(match) : ''}<div class="page-title ${match ? 'match-comparison' : ''}">${title}<div class="tools">${match ? '' : seasonPicker()}${saveButton()}</div></div>
      <div class="matchup">${pair.map((p, i) => playerCard(match ? board.profile(match, p, i) : p, i, match ? board.playerStatus(match, p, i) : '')).join('')}<div class="versus" aria-label="versus"><span>VS</span></div></div>
      <div id="explorer"></div>`;
  }

  const playerLabel = (p) =>
    `<span class="person">${portrait(p)}<span><b>${esc(p.name)}</b><small>${p.team} · ${p.pos}${p.teams.includes(',') ? ' · Combined' : ''}</small></span></span>`;
  const teamOptions = {
    all: 'All teams',
    ...Object.fromEntries(Object.entries(teams).sort((a, b) => a[1].localeCompare(b[1]))),
  };
  const posOptions = { all: 'All positions', ...positions };
  function search(id, value = '') {
    return `<label class="search">${icon('search', 18)}<input id="${id}" type="search" placeholder="Search players" aria-label="Search players" value="${esc(value)}" spellcheck="false" autocomplete="off"></label>`;
  }
  function matches(p, q, team, position = 'all') {
    return (
      (!q || p.search.includes(q) || searchKey(p.teams).includes(q)) &&
      (team === 'all' || p.teams.split(',').includes(team)) &&
      (position === 'all' || p.pos === position)
    );
  }
  const rankingCols = {
    score: 'Score',
    gp: 'GP',
    pts: 'PTS',
    reb: 'REB',
    ast: 'AST',
    ts: 'TS%',
    usg: 'USG%',
    off: 'ORtg',
    def: 'DRtg',
    net: 'NET',
  };
  function rankingResults() {
    const q = searchKey(filters.q);
    const sorted = standings.filter(({ p }) => matches(p, q, filters.team, filters.position));
    const val = (r) => (filters.sort === 'score' ? r.score : metric(r.p, filters.sort));
    sorted.sort((a, b) => filters.direction * (val(a) - val(b)) || a.rank - b.rank);
    const heading = `<tr><th scope="col">Rank</th><th scope="col">Player</th>
      ${Object.entries(rankingCols)
        .map(([k, label]) => {
          const active = k === filters.sort;
          const dir = filters.direction === 1 ? 'ascending' : 'descending';
          return `<th scope="col" aria-sort="${active ? dir : 'none'}"><button data-act="sort" data-key="${k}" class="${active ? 'sorted ' + dir : ''}" title="Sort by ${k === 'score' ? 'weighted score' : METRICS[k][0]}">${label}${icon(active ? 'down' : 'sort', 14)}</button></th>`;
        })
        .join('')}<th scope="col"><span class="sr-only">Compare</span></th></tr>`;
    const rows = sorted
      .map(
        ({ p, rank: place, score: rating }) =>
          `<tr><td>${place}</td><th scope="row">${playerLabel(p)}</th><td class="rating">${rating.toFixed(1)}</td>
      ${Object.keys(rankingCols)
        .slice(1)
        .map((k) => `<td>${format(metric(p, k), k)}</td>`)
        .join('')}
      <td><button class="btn small" data-act="pair-with" data-id="${p.id}" aria-label="Compare ${esc(p.name)} with another player">${icon('compare', 15)}Compare</button></td></tr>`,
      )
      .join('');
    return `<div class="results-context"><span>${sorted.length.toLocaleString()} of ${standings.length} ranked players</span><span>Per game · ${state.season === '2026' ? '10+ games and 200+ minutes · Dec 29' : '20+ games and 500+ minutes'}</span></div>
      ${rows ? `<div class="table-clip"><table class="rank-table"><thead>${heading}</thead><tbody>${rows}</tbody></table></div>` : emptySearch('clear-ranks')}`;
  }
  function rankingsPage() {
    return `<div class="page-title"><h1>Player Rankings</h1><div class="tools">${seasonPicker()}<button class="btn primary" data-act="weights">${icon('sliders', 17)}Edit weights</button></div></div>
      <section class="panel ranking-panel">
        <div class="ranking-tools">${search('rank-search', filters.q)}${select('rank-team', 'Team', teamOptions, filters.team)}${select('position', 'Position', posOptions, filters.position)}
        <button class="preset" data-act="weights">${presetName(state.weights)} weights ${icon('sliders', 15)}</button></div>
        <div id="ranking-results">${rankingResults()}</div>
      </section>`;
  }
  function savedPage() {
    return `<div class="page-title"><h1>Saved Matchups</h1><a class="btn primary" href="#compare">${icon('compare', 17)}Compare players</a></div>
      ${
        !saves.length
          ? `<div class="panel empty">${icon('save', 38)}<h2>No saved matchups yet</h2>
      <p>Choose two players and select <b>Save matchup</b> to keep their stats and weights in this browser.</p>
      <a href="#compare" class="btn">Choose players</a></div>`
          : `<div class="saved-list">${saves
              .map((s, i) => {
                const [a, b] = s.ids.map((id) => seasonData(s.season).byId.get(id));
                return `<article class="panel saved-item">
          <div class="saved-top"><span>${seasonLabel(s.season)} · ${MODES[s.mode]} · ${presetName(s.weights)} weights</span>
            ${square('delete', 'trash', 'Delete saved matchup', 'bare', `data-index="${i}"`)}</div>
          <div class="saved-players">${playerLabel(a)} <em>VS</em> ${playerLabel(b)}</div>
          <button class="btn" data-act="open" data-index="${i}">Open matchup</button></article>`;
              })
              .join('')}</div>`
      }`;
  }
  function render(replayRange) {
    CourtReplay.dispose();
    const leagueRoute = location.hash === '#league';
    const hash = leagueRoute || CourtReplay.route() ? 'compare' : location.hash.slice(1);
    const previous = match;
    match = hash.startsWith('match/') ? board.openGame(hash.slice(6)) : null;
    page = Object.hasOwn(tabs, hash) ? hash : 'matches';
    if (match) {
      if (match.id !== previous?.id) {
        CourtExplorer.resetView();
        state = { ...personal, season: '2026' };
      }
      state.ids = board.defaultPlayers(match);
    } else {
      if (replayRange || previous) CourtExplorer.resetView(replayRange);
      state = personal;
    }
    sync();
    header();
    document.title =
      (match
        ? match.away + ' at ' + match.home
        : {
            matches: 'Upcoming matches',
            compare: 'Player Comparison',
            rankings: 'Player Rankings',
            saved: 'Saved Matchups',
          }[page]) + ' • CourtIQ';
    main.innerHTML =
      match || page === 'compare'
        ? comparison()
        : page === 'matches'
          ? board.schedule()
          : page === 'rankings'
            ? rankingsPage()
            : savedPage();
    if (match || page === 'compare')
      CourtExplorer.mount({
        pair,
        league,
        standings,
        matchTeams: match ? [match.away, match.home] : null,
        year: state.season,
        mode: state.mode,
        stats: state.stats,
        profilePanel,
        scorePanel,
        statPanel,
        modal,
        notify,
        replace: (side, id) => {
          const ids = state.ids.map((prev, i) => (i === side ? id : prev));
          if (match && !board.canPick(match, side, { id })) {
            Object.assign(personal, { ...state, ids });
            location.hash = 'compare';
            return;
          }
          state.ids = ids;
          if (match) board.remember(match, ids);
          render();
        },
      });
    $('#foot').innerHTML =
      `<span>Regular season · Stats from <a href="https://www.nba.com/stats/" target="_blank" rel="noreferrer">NBA.com</a> via <a href="https://boxscorelab.com/downloads/" target="_blank" rel="noreferrer">BoxScore Lab</a> &amp; <a href="https://github.com/sportsdataverse/hoopR-nba-stats-data" target="_blank" rel="noreferrer">hoopR</a></span>
      <button class="quiet" data-act="help">Data & methodology</button>`;
  }
  function setSeason(s) {
    const newLeague = seasonData(s);
    const ids = [...state.ids];
    const missing = [];
    pair.forEach((p, i) => {
      if (!newLeague.byId.has(p.id)) {
        const alt = newLeague.eligible
          .filter((c) => !ids.includes(c.id))
          .sort((a, b) => metric(b, 'pts') - metric(a, 'pts'))[0];
        missing.push(p.name + ' had no games in ' + seasonLabel(s) + '. Showing ' + alt.name + ' instead.');
        ids[i] = alt.id;
      }
    });
    state.season = s;
    state.ids = ids;
    render();
    if (missing.length) notify(missing.join(' '));
  }
  function routeCompare() {
    if (page === 'compare' || match) render();
    else {
      CourtExplorer.resetView();
      location.hash = 'compare';
    }
  }
  function modal(title, content, cls = '', footer = '') {
    if (!dialog.open) modalOpener = document.activeElement;
    dialog.className = cls;
    dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${title}</h2>${square('close', 'x', 'Close', 'bare')}</div>
      <div class="dialog-body">${content}</div>${footer ? `<div class="dialog-foot">${footer}</div>` : ''}`;
    if (!dialog.open) dialog.showModal();
    document.body.classList.add('modal-open');
    $('.dialog-body', dialog).scrollTop = 0;
  }
  function closeModal() {
    if (location.hash === '#backtest') history.replaceState(null, '', '#matches');
    dialog.close();
    document.body.classList.remove('modal-open');
    if (modalOpener && document.contains(modalOpener)) modalOpener.focus({ preventScroll: true });
  }
  function emptySearch(act) {
    return `<div class="empty compact-empty">${icon('search', 26)}<h3>No matching players</h3><button class="text-btn" data-act="${act}">Clear filters</button></div>`;
  }
  function playerList() {
    const q = searchKey(picker.q);
    const list = league.players
      .filter((p) =>
        match ? board.canPick(match, picker.side, p) && matches(p, q, 'all') : matches(p, q, picker.team),
      )
      .sort(
        (a, b) =>
          Number(b.qualified) - Number(a.qualified) ||
          metric(b, 'pts') - metric(a, 'pts') ||
          a.name.localeCompare(b.name),
      );
    return list.length
      ? list
          .map((p) => {
            const taken = p.id === picker.other;
            const current = picker.current === p.id;
            return `<button class="player-option ${current ? 'selected' : ''}" data-act="pick" data-id="${p.id}" ${taken ? 'disabled' : ''}>
        ${playerLabel(match ? board.profile(match, p, picker.side) : p)}${match ? board.playerStatus(match, p, picker.side) : ''}<span class="option-note">${taken ? 'Opponent' : current ? 'Selected' : format(metric(p, 'pts'), 'pts') + ' PPG'}</span>${icon(current ? 'check' : 'more', 16)}</button>`;
          })
          .join('')
      : emptySearch('clear-picker');
  }
  function openPicker(side, base = null) {
    picker = {
      side,
      base,
      other: base ?? state.ids[1 - side],
      current: base ? null : state.ids[side],
      q: '',
      team: 'all',
    };
    modal(
      match
        ? esc(teams[board.team(match, side)])
        : base
          ? 'Compare with ' + esc(league.byId.get(base).name)
          : 'Change player',
      `<div class="picker-tools ${match ? 'team-only' : ''}">${search('player-search')}${match ? '' : select('pick-team', 'Filter by team', teamOptions, 'all')}</div>
        <div class="picker-meta">${seasonLabel(state.season)} regular season · ${match ? 'Roster with appearances · Season PPG' : 'Qualifiers first, sorted by points per game'}</div>
        <div id="player-list">${playerList()}</div>`,
      'picker',
    );
    $('#player-search').focus();
  }

  function editStats() {
    draft = [...state.stats];
    const groups = [
      ['Box score', 0, 8],
      ['Shooting', 8, 17],
      ['Advanced', 17, Object.keys(METRICS).length],
    ];
    modal(
      'Customize stats',
      `<p>Choose which rows appear in the chart, table, and CSV export.</p>
      ${groups
        .map(
          ([title, i, end]) =>
            `<fieldset class="choices"><legend>${title}</legend>${Object.keys(METRICS)
              .slice(i, end)
              .map(
                (k) =>
                  `<label><input type="checkbox" value="${k}" name="stat" ${draft.includes(k) ? 'checked' : ''}>${METRICS[k][0]}</label>`,
              )
              .join('')}</fieldset>`,
        )
        .join('')}`,
      'stat-modal',
      `<button class="quiet" data-act="reset-stats">Reset to default</button><button class="btn primary" data-act="apply-stats">Show ${draft.length} stats</button>`,
    );
  }
  function previewScores() {
    const rows = rank(league.eligible, draft);
    return `<div class="weight-preview">${pair
      .map((p, i) => {
        const r = rows.find((o) => o.p.id === p.id);
        return `<div class="side-${i}"><span>${esc(shortName(p))}</span><strong>${score(p.profile, draft)?.toFixed(1) ?? '—'}</strong><small>${r ? '#' + r.rank : 'Unranked'}</small></div>`;
      })
      .join('')}</div>`;
  }
  function refreshWeights() {
    const total = draft.reduce((a, b) => a + b, 0);
    for (const btn of dialog.querySelectorAll('[data-act="preset"]'))
      btn.setAttribute('aria-pressed', btn.dataset.key === presetName(draft));
    dialog.querySelectorAll('[data-weight]').forEach((el, i) => {
      el.value = draft[i];
      el.style.setProperty('--range', draft[i] + '%');
      $('#weight-' + i).textContent = draft[i];
      $('#share-' + i).textContent = total ? ((100 * draft[i]) / total).toFixed(1) + '%' : '—';
    });
    $('#score-preview').innerHTML = previewScores();
    $('#weight-note').textContent = total
      ? 'Percentages show each factor’s share of the score.'
      : 'Give at least one factor a positive weight.';
    $('[data-act="apply-weights"]').disabled = !total;
  }
  function editWeights() {
    draft = [...state.weights];
    modal(
      'Edit weights',
      `<p>Choose a preset or adjust each factor. Scores and league ranks update as you move the sliders.</p>
      <div class="presets">${Object.keys(PRESETS)
        .map((k) => `<button class="btn small" data-act="preset" data-key="${k}">${k}</button>`)
        .join('')}</div>
      <div id="score-preview"></div>
      <div class="weights-list">${FACTORS.map(
        ([, name, desc], i) => `<label class="weight">
        <span>${name}<small>${desc}</small></span><input type="range" min="0" max="100" step="1" data-weight="${i}" aria-label="${name} weight">
        <output id="weight-${i}"></output><small id="share-${i}"></small></label>`,
      ).join('')}</div>
      <p id="weight-note"></p>`,
      'weights-modal',
      `<button class="quiet" data-act="close">Cancel</button><button class="btn primary" data-act="apply-weights">Apply weights</button>`,
    );
    refreshWeights();
  }

  const profileHelp = `<h3>Reading a skill profile</h3><p>Each spoke shows a percentile for the selected season, from 0 at the center to 100 at the edge. A value of 90 puts a player around the top 10% of the qualifying group. Select a label or point to see both values, or switch to bars for numbers.</p>
    <dl class="definitions">${FACTORS.slice(0, 6)
      .map(([, name, desc]) => `<dt>${name}</dt><dd>${desc}</dd>`)
      .join('')}</dl>
    <p>These are box-score indicators. Steals and blocks capture only part of defense. A missing stat appears as a dash in the bar view and at the center on the radar.</p>`;
  const scoreHelp = `<h3>How the score works</h3><p>Completed seasons use a reference group of players with at least 20 games and 500 minutes. For the 2026–27 snapshot we use 10 games and 200 minutes. Tied stat values share the midpoint of their ranks. Other players can be compared against the group, but receive no league rank.</p>
    <p>The score is a weighted average of the six skill percentiles, usage rate, and ball security. Higher usage rewards offensive workload. A lower turnover rate improves ball security.</p>
    <p>Move a weight to zero to exclude that factor. We divide by the sum of available weights. For example, 80 for scoring and 60 for efficiency, weighted 3 to 1 with all other weights at zero, gives 75.</p>
    <p>Players with the same score to one decimal share a rank. Your weights reflect your priorities. This rating does not predict game outcomes.</p>`;
  function help(which) {
    if (which === 'profile-help') return modal('Skill profile', profileHelp, 'help');
    if (which === 'score-help')
      return modal(
        'Weighted score',
        scoreHelp,
        'help',
        `<button class="btn primary" data-act="weights">Edit weights</button>`,
      );
    modal(
      'How it works',
      `<h3>Explore matches</h3><p>Choose a day and a team in Matches. Open a game to compare players on its two rosters who have played this season. Use Change player to see individual status. The first pair favors scorers without an absence or uncertainty designation. These are suggestions, not confirmed starters. Players lets you compare anyone.</p>
      <p>Win probability opens the model details. Injury reports are specific to each game and can change before tip-off. Pending means the team has no submitted report in this feed. The refresh control checks the NBA Stats schedule, reports and rosters via hoopR. Player statistics remain a separate snapshot.</p>
      <h3>Compare two players</h3><p>Choose a season and use Change player on either side. Search by name or team. Use the sliders above the stats to pick metrics. Save the matchup to keep a copy of your chart, table, and weight settings in this browser.</p>
      <p>Each pair of bars is scaled to the largest magnitude in its row, including the average. A thin tick shows the qualified player mean for nonnegative metrics. Stripes mean a negative net rating. The table shows the absolute gap between displayed numbers, with percentage-point differences marked “pp”. A dash means no attempts or an undefined rate.</p>
      <p>The basis selector converts counting stats to totals, per game, or per 36 minutes. Percentages and ratios keep their season values. Profiles and scores always use the same per-game inputs and rates.</p>
      ${profileHelp}${scoreHelp}
      <h3>Game trends</h3><p>The rightmost point shows each player’s latest appearance. Points at the same horizontal position can have different dates. Select one to see both games. The 5-game switch shows the trailing five appearances through each point, using fewer at the start. Percentages use pooled attempts. The legend always summarizes the entire selected window.</p>
      <p>Head-to-head means both players appeared in the same game for opposite teams. The results are team wins, regardless of who guarded whom.</p>
      <h3>Shot charts</h3><p>Color shows field goal percentage relative to the league in the same zone and period. Check makes and attempts before drawing conclusions. The rim covers two-pointers within four feet. Other twos in the lane count as paint. Corner threes are separated from above-the-break threes. Attempts from beyond half court count in totals.</p>
      <h3>Shot distribution</h3><p>Use Shot replay to see where a player shoots most. Choose Last game for each player’s latest appearance in the selected season. Drag the court to rotate and tilt it, or use the arrow keys. Select a zone or a made shot to replay its simulated flight. Select the game label to see the box score.</p>
      <h3>League map</h3><p>Change axes to compare volume, efficiency and other metrics. The default dashed lines mark league averages among qualified players. Switch to the median of your filtered group or turn the lines off. Zoom to separate points, drag to pan and select a player to compare. A team filter uses the displayed team. Stats for traded players include all stints.</p>
      <h3>Data and credits</h3><p>The 2026–27 regular season runs through December 29, 2026 in this snapshot. Four complete seasons run from 2022–23 through 2025–26. Playoffs are excluded. Players who changed teams have combined totals and their last team played for. A + marker lists all their teams. Portraits may show a different season’s uniform.</p>
      <p>Regular-season data from <a href="https://www.nba.com/stats/" target="_blank" rel="noreferrer">NBA.com</a> via <a href="https://boxscorelab.com/downloads/" target="_blank" rel="noreferrer">BoxScore Lab</a>, downloaded December 13 and 30, 2026 (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>). CourtIQ calculates shooting percentages, per-game and per-36 stats, percentiles, and scores. True shooting uses points ÷ [2 × (FGA + 0.44 × FTA)].</p>
      <p>Team stats, on-court ratings, game logs and shot locations are from NBA Stats via <a href="https://github.com/sportsdataverse/hoopR-nba-stats-data" target="_blank" rel="noreferrer">hoopR</a> (CC BY 4.0). Season totals, individual box scores and play-by-play events can differ slightly after scoring corrections. Minutes in the game log are rounded.</p>
      <p>Roster details from <a href="https://github.com/sportsdataverse/hoopR-nba-stats-data" target="_blank" rel="noreferrer">hoopR</a>, <a href="https://github.com/swar/nba_api" target="_blank" rel="noreferrer">nba_api</a>, and <a href="https://www.basketball-reference.com/leagues/" target="_blank" rel="noreferrer">Basketball Reference</a>. Portraits from NBA.com, the NBA G League, and ESPN. Team marks from NBA.com. CourtIQ is an independent educational project.</p>`,
      'help',
    );
  }
  function radarDetails(i) {
    const tip = $('.radar-tip');
    if (!tip) return;
    const [k, , desc] = FACTORS[i];
    tip.innerHTML = `<strong>${desc}</strong>${pair.map((p, j) => `<span class="side-${j}"><i class="dot"></i>${esc(shortName(p))} · ${format(metric(p, k), k)} · ${p.profile[i] === null ? '—' : Math.round(p.profile[i]) + ' / 100'}</span>`).join('')}`;
    tip.hidden = false;
  }
  function persistSaves(next, message) {
    if (!write('saved', next))
      return notify('Browser storage is unavailable. The matchup could not be saved.');
    saves = next;
    render();
    notify(message);
  }
  function confirmRemove(i) {
    const names = saves[i].ids.map((id) => seasonData(saves[i].season).byId.get(id).name);
    modal(
      'Remove saved matchup?',
      `<p>${esc(names.join(' vs. '))} · ${seasonLabel(saves[i].season)}</p>`,
      'confirm',
      `<button class="quiet" data-act="close">Cancel</button><button class="btn primary" data-act="remove" data-index="${i}">Remove</button>`,
    );
  }
  function download() {
    const csv = exportCsv(
      pair,
      seasonLabel(state.season),
      state.mode,
      state.stats,
      state.weights,
      league.averages[state.mode],
    );
    const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.download =
      'CourtIQ-' +
      pair.map((p) => searchKey(shortName(p))).join('-vs-') +
      '-' +
      state.season +
      '-' +
      state.mode +
      '.csv';
    a.href = url;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  function refreshResults() {
    $('#ranking-results').innerHTML = rankingResults();
  }
  function refreshList() {
    $('#player-list').innerHTML = playerList();
    $('#player-list').scrollTop = 0;
  }
  function changeView(button) {
    const { act, value } = button.dataset;
    state[act] = value;
    render();
    $(`[data-act="${act}"][data-value="${value}"]`)?.focus({ preventScroll: true });
  }

  document.addEventListener('click', (e) => {
    const axis = e.target.closest('[data-axis]');
    if (axis) return radarDetails(+axis.dataset.axis);
    if ($('.radar-tip')) $('.radar-tip').hidden = true;
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const { act, id, side, key, index } = btn.dataset;
    switch (act) {
      case 'theme':
        document.documentElement.dataset.theme =
          document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        write('theme', document.documentElement.dataset.theme);
        header();
        $('[data-act="theme"]').focus({ preventScroll: true });
        break;
      case 'change':
        openPicker(+side);
        break;
      case 'pair-with':
        openPicker(1, +id);
        break;
      case 'teams': {
        const p = pair[+side];
        modal(
          'Combined season',
          `<p>${esc(p.name)} played for ${p.teams
            .split(',')
            .map((t) => teams[t])
            .join(', ')} during ${seasonLabel(state.season)}. All statistics include every team.</p>`,
          'confirm',
        );
        break;
      }
      case 'pick':
        if (+id === picker.other) return;
        state.ids = picker.base
          ? [picker.base, +id]
          : state.ids.map((old, i) => (i === picker.side ? +id : old));
        if (match) board.remember(match, state.ids);
        closeModal();
        routeCompare();
        break;
      case 'clear-picker':
        picker.q = $('#player-search').value = '';
        picker.team = 'all';
        if ($('#pick-team')) $('#pick-team').value = 'all';
        refreshList();
        $('#player-search').focus();
        break;
      case 'clear-ranks':
        Object.assign(filters, { team: 'all', position: 'all', q: '' });
        render();
        break;
      case 'view':
      case 'profile':
        changeView(btn);
        break;
      case 'save':
        if (savedIndex() !== -1) return confirmRemove(savedIndex());
        persistSaves([JSON.parse(JSON.stringify(state)), ...saves], 'Matchup saved in this browser.');
        break;
      case 'delete':
        confirmRemove(+index);
        break;
      case 'remove':
        closeModal();
        persistSaves(
          saves.filter((_, i) => i !== +index),
          'Matchup removed.',
        );
        break;
      case 'open':
        CourtExplorer.resetView();
        restore(saves[+index]);
        routeCompare();
        break;
      case 'csv':
        download();
        break;
      case 'stats':
        editStats();
        break;
      case 'reset-stats':
        draft = [...DEFAULT_STATS];
        dialog.querySelectorAll('input[name="stat"]').forEach((el) => {
          el.checked = draft.includes(el.value);
        });
        updateStatCount();
        break;
      case 'apply-stats':
        if (draft.length) {
          state.stats = draft;
          closeModal();
          render();
        }
        break;
      case 'sort':
        filters.direction = filters.sort === key ? -filters.direction : key === 'def' ? 1 : -1;
        filters.sort = key;
        refreshResults();
        $(`[data-act="sort"][data-key="${key}"]`)?.focus({ preventScroll: true });
        break;
      case 'weights':
        editWeights();
        break;
      case 'preset':
        draft = [...PRESETS[key]];
        refreshWeights();
        break;
      case 'apply-weights':
        if (!draft.some((n) => n > 0)) break;
        state.weights = draft;
        personal.weights = draft;
        closeModal();
        render();
        notify('Scores and rankings updated.');
        break;
      case 'help':
      case 'profile-help':
      case 'score-help':
        help(act);
        break;
      case 'close':
        closeModal();
        break;
    }
  });
  function updateStatCount() {
    const action = $('[data-act="apply-stats"]');
    action.textContent = draft.length
      ? `Show ${draft.length} stat${draft.length > 1 ? 's' : ''}`
      : 'Select a stat';
    action.disabled = !draft.length;
  }
  document.addEventListener('input', (e) => {
    const { id, value, dataset } = e.target;
    if (id === 'player-search') {
      picker.q = value;
      refreshList();
    }
    if (id === 'rank-search') {
      filters.q = value;
      refreshResults();
    }
    if (dataset.weight !== undefined) {
      draft[+dataset.weight] = +value;
      refreshWeights();
    }
  });
  document.addEventListener('change', (e) => {
    const { id, value, name } = e.target;
    switch (id) {
      case 'season':
        setSeason(value);
        break;
      case 'mode':
        state.mode = value;
        render();
        break;
      case 'pick-team':
        picker.team = value;
        refreshList();
        break;
      case 'rank-team':
        filters.team = value;
        refreshResults();
        break;
      case 'position':
        filters.position = value;
        refreshResults();
        break;
    }
    if (name === 'stat') {
      draft = [...dialog.querySelectorAll('input[name="stat"]:checked')].map((el) => el.value);
      updateStatCount();
    }
  });
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    closeModal();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target !== dialog) return;
    const b = dialog.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) closeModal();
  });
  document.addEventListener(
    'error',
    (e) => {
      const el = e.target;
      if (el.tagName === 'IMG' && el.dataset.team) {
        el.src = CourtViews.teamImage(el.dataset.team);
        el.classList.add('logo-fallback');
        delete el.dataset.team;
      } else if (
        el.tagName === 'IMG' &&
        (el.classList.contains('team-logo') || el.classList.contains('logo-fallback')) &&
        !el.src.endsWith('/assets/ball.svg')
      ) {
        el.src = 'assets/ball.svg';
      }
    },
    true,
  );
  document.addEventListener('keydown', (e) => {
    const axis = e.target.closest('[data-axis]');
    if (axis && ['Enter', ' '].includes(e.key)) {
      e.preventDefault();
      radarDetails(+axis.dataset.axis);
    }
    if (e.key === 'Escape' && $('.radar-tip')) $('.radar-tip').hidden = true;
    if (e.target.id === 'player-search' && e.key === 'Enter' && !e.isComposing) {
      $('#player-list button.player-option:not(:disabled)')?.click();
    }
  });
  for (const event of ['pointerover', 'focusin'])
    document.addEventListener(event, (e) => {
      const axis = e.target.closest('[data-axis]');
      if (axis) radarDetails(+axis.dataset.axis);
    });
  for (const event of ['pointerout', 'focusout'])
    document.addEventListener(event, (e) => {
      const axis = e.target.closest('[data-axis]');
      if (axis && $('.radar-tip') && !axis.contains(e.relatedTarget)) $('.radar-tip').hidden = true;
    });
  $('.skip').addEventListener('click', (e) => {
    e.preventDefault();
    main.focus();
  });
  let checkedFeeds = false;
  function checkFeeds() {
    if (!checkedFeeds && location.protocol !== 'file:' && page === 'matches') {
      checkedFeeds = true;
      board.refresh();
    }
  }
  window.addEventListener('hashchange', () => {
    if (dialog.open) closeModal();
    render(CourtReplay.route());
    checkFeeds();
    if (location.hash === '#backtest') board.showBacktest();
    if (location.hash === '#league') CourtExplorer.openMap();
    else if (CourtReplay.route()) CourtReplay.jump();
    else window.scrollTo(0, 0);
  });
  window.addEventListener('storage', (e) => {
    if (e.key === 'courtiq.v1.saved') {
      const other = read('saved', []);
      saves = Array.isArray(other) ? other.filter(valid) : [];
      if (dialog.open) closeModal();
      render();
    }
  });
  board.init({ render, seasonData, modal, notify });
  render(CourtReplay.route());
  if (location.hash === '#backtest') board.showBacktest();
  if (CourtReplay.route()) requestAnimationFrame(CourtReplay.jump);
  if (location.hash === '#league') requestAnimationFrame(CourtExplorer.openMap);
  checkFeeds();
})();
