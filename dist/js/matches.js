/* Schedule, match previews and game-specific roster filters. */
globalThis.CourtMatches = (() => {
  'use strict';
  const F = CourtForecast,
    Feed = CourtFeed,
    model = COURT_MODEL;
  const { teams } = COURT_DATA;
  const { esc, select, portrait, logo, icon } = CourtViews;
  const { metric } = CourtStats;
  const codes = COURT_MATCHES.codes;
  let { games, roster, reports } = COURT_MATCHES;
  const tz = 'America/Toronto';
  const dateKey = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const today = () => {
    const { year, month, day } = Object.fromEntries(
      dateKey.formatToParts(new Date()).map((p) => [p.type, p.value]),
    );
    return [year, month, day].join('-');
  };
  const stamp = (d, options) =>
    new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
  const dayText = (d) => stamp(d, { weekday: 'long', month: 'long', day: 'numeric' });
  const brief = (d) => stamp(d, { month: 'short', day: 'numeric' });
  const plus = (d, n) => new Date(Date.parse(d + 'T12:00Z') + 86400000 * n).toISOString().slice(0, 10);
  const time = (g) =>
    g.postponed
      ? 'Postponed'
      : g.tbd
        ? 'TBD'
        : new Date(g.time).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
  const reportTime = (at) =>
    `${brief(at.slice(0, 10))} · ${new Date(at + 'Z').toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' })} ET`;
  const name = (t) =>
    teams[t]
      .split(' ')
      .at(-1)
      .replace(/^Blazers$/, 'Trail Blazers');
  const allOptions = {
    all: 'All teams',
    ...Object.fromEntries(Object.entries(teams).sort((a, b) => a[1].localeCompare(b[1]))),
  };
  const accents = {
    ATL: '#f35d62',
    BOS: '#38bb87',
    BKN: '#aeafbc',
    CHA: '#39b9c7',
    CHI: '#fb5571',
    CLE: '#d56278',
    DAL: '#549fea',
    DEN: '#fac744',
    DET: '#6ca0ff',
    GSW: '#f8c44a',
    HOU: '#f04e68',
    IND: '#ffc24d',
    LAC: '#ed666e',
    LAL: '#ba8fff',
    MEM: '#91abdb',
    MIA: '#e6567f',
    MIL: '#62b18b',
    MIN: '#82baef',
    NOP: '#e2bd82',
    NYK: '#ff9147',
    OKC: '#60c4f0',
    ORL: '#5aaff2',
    PHI: '#629dec',
    PHX: '#fc965f',
    POR: '#f46a69',
    SAC: '#b38bee',
    SAS: '#b8c4ce',
    TOR: '#f55a69',
    UTA: '#b69feb',
    WAS: '#69aafc',
  };
  const lookup = new Map(),
    choices = new Map();
  const first = '2026-12-30';
  let boxes = F.boxIndex(COURT_GAMES[2026]);
  const teamOnly = new Set();
  let api,
    league,
    records,
    lastDate,
    end,
    day,
    filter = 'all',
    working = false,
    checked = false;
  let experiment;
  function update() {
    experiment = CourtLab.prepare(games, boxes, reports, roster);
    const season = F.replay(games, model.initial, model.coefficients, { reports, boxes });
    records = season.teams;
    lastDate = games.filter((g) => g.hs != null).at(-1).date;
    end = games.at(-1).date;
    lookup.clear();
    for (const row of season.rows) lookup.set(row.game.id, row);
  }
  function init(context) {
    api = context;
    league = api.seasonData('2026');
    update();
    const now = today();
    day = now < first ? first : now > end ? end : now;
    if (now >= first && now <= end && !slate(day).some((g) => pending(g))) {
      day = games.find((g) => g.date >= now && pending(g))?.date || day;
    }
  }
  const pending = (g) => g.hs == null && (g.tbd || g.postponed || Date.parse(g.time) > Date.now());
  const include = (g) => filter === 'all' || g.home === filter || g.away === filter;
  const slate = (date) => games.filter((g) => g.date === date && include(g));
  const team = (g, side) => (side ? g.home : g.away);
  const report = (g, t) => reports[g.id]?.[t];
  const status = (g, p, t) => report(g, t)?.entries.find((e) => e.id === p.id);
  const players = (t) => league.players.filter((p) => roster[p.id] === t);
  const canPick = (g, side, p) => roster[p.id] === team(g, side);
  const get = (id) => lookup.get(id)?.game;
  function defaultPlayers(g) {
    const saved = choices.get(g.id);
    return [g.away, g.home].map((t, i) => {
      if (saved && roster[saved[i]] === t) return saved[i];
      const score = (p) => {
        const s = status(g, p, t)?.status;
        return (
          (['Out', 'Doubtful'].includes(s) ? -1000 : s === 'Questionable' ? -100 : 0) +
          metric(p, 'pts') * Math.min(1, p.gp / 6)
        );
      };
      return players(t).sort((a, b) => score(b) - score(a))[0]?.id;
    });
  }
  function badge(s) {
    const cls =
      s === 'Out'
        ? 'out'
        : s === 'Probable' || s === 'Available'
          ? 'probable'
          : s === 'Questionable' || s === 'Doubtful'
            ? 'uncertain'
            : 'unknown';
    return `<span class="status ${cls}">${esc(s)}</span>`;
  }
  function playerStatus(g, p, side) {
    const t = team(g, side),
      row = status(g, p, t);
    return badge(row?.status || (report(g, t)?.submitted ? 'Not listed' : 'Report pending'));
  }
  function profile(g, p, side) {
    const t = team(g, side);
    return {
      ...p,
      team: t,
      teams: p.teams.split(',').includes(t) ? p.teams : p.teams + ',' + t,
      num: p.team === t ? p.num : '',
    };
  }
  function week() {
    const size = matchMedia('(max-width: 600px)').matches ? 5 : 7;
    const now = today(),
      anchor = now >= first && now <= end ? now : first;
    let start = plus(anchor, Math.floor((Date.parse(day) - Date.parse(anchor)) / 86400000 / size) * size);
    if (start < first) start = first;
    if (plus(start, size - 1) > end) start = plus(end, 1 - size);
    const buttons = Array.from({ length: size }, (_, i) => {
      const d = plus(start, i),
        n = slate(d).length;
      const label = d === now ? 'Today' : stamp(d, { weekday: 'short' });
      return `<button class="date-option" data-board="date" data-date="${d}" aria-pressed="${day === d}" aria-label="${dayText(d)}, ${n} game${n === 1 ? '' : 's'}">
    <span>${label}</span><strong>${brief(d)}</strong><small>${n} game${n === 1 ? '' : 's'}</small></button>`;
    }).join('');
    const back = plus(start, -size),
      forward = plus(start, size);
    return `<div class="week panel" role="group" aria-label="Match dates">
 <button class="week-step prev" data-board="date" data-date="${back < first ? first : back}" aria-label="Previous dates" ${start <= first ? 'disabled' : ''}>${icon('more', 19)}</button>${buttons}
 <button class="week-step" data-board="date" data-date="${forward > end ? end : forward}" aria-label="Next dates" ${plus(start, size - 1) >= end ? 'disabled' : ''}>${icon('more', 19)}</button></div>`;
  }
  function fixture(g) {
    const row = lookup.get(g.id),
      amounts = [row.away, row.home];
    const final = g.hs != null;
    const display = final ? [g.as, g.hs] : amounts;
    const favorite = display[0] === display[1] ? -1 : display[0] > display[1] ? 0 : 1;
    const lines = [g.away, g.home]
      .map((t, i) => {
        const rec = records[t];
        return `<span class="fixture-line ${favorite === i ? 'favored' : ''}" style="--club:${accents[t]}">
   ${logo(t)}<span class="club-name"><span>${esc(teams[t])}</span><span>${name(t)}</span></span>
   <span class="season-record">${rec.w}–${rec.l}</span>
   <span class="chance-track">${final || g.postponed ? '' : `<i style="width:${display[i]}%"></i>`}</span><b>${g.postponed ? '—' : display[i] + (final ? '' : '%')}</b></span>`;
      })
      .join('');
    const when = final ? 'Final' : g.postponed ? 'Postponed' : pending(g) ? time(g) : 'Tip-off passed';
    const aria = final
      ? `${g.as} to ${g.hs}`
      : g.postponed
        ? 'Postponed'
        : `pregame chances ${row.away}% and ${row.home}%`;
    return `<a class="fixture panel" href="#match/${g.id}" aria-label="${esc(teams[g.away])} at ${esc(teams[g.home])}, ${when}, ${aria}. Match preview">
 <span class="start"><strong>${when}</strong><span>${g.neutral ? 'Neutral site' : !final && pending(g) && !g.postponed ? 'ET' : final ? 'Result' : g.postponed ? '' : 'Pregame'}</span></span>
 <span class="fixture-teams">${lines}</span><span class="open-match">${icon('compare', 16)}<span>Preview</span></span>
 </a>`;
  }
  const reportLink =
    '<a class="report-source" href="https://www.nba.com/players/injury-report" target="_blank" rel="noreferrer">NBA injury reports</a>';
  function byImportance(a, b) {
    const significance = (e) => {
      const p = league.byId.get(e.id);
      return p ? metric(p, 'pts') + metric(p, 'ast') + metric(p, 'reb') * 0.5 : 0;
    };
    return significance(b) - significance(a) || a.name.localeCompare(b.name);
  }
  function injuryRow(e, t, g, link) {
    const p = e.id && league.byId.get(e.id);
    const label = p?.name || e.name;
    const html = `<span class="report-avatar">${p ? portrait(p) : logo(t)}</span>
 <span class="report-bio"><b>${esc(label)}</b><small>${t} · ${esc(e.reason || 'Status update')}</small></span>${badge(e.status)}`;
    return link
      ? `<a class="injury-row" href="#match/${g.id}" ${p && roster[p.id] === t ? `data-report-player="${p.id}" data-fixture="${g.id}"` : ''} title="${esc(label)} · ${esc(e.reason)}">${html}</a>`
      : `<div class="injury-row">${html}</div>`;
  }
  function injuries(list) {
    const entries = [],
      missing = [],
      times = [];
    for (const g of list)
      for (const t of [g.away, g.home]) {
        const r = report(g, t);
        if (r?.submitted) {
          times.push(r.at);
          for (const e of r.entries) entries.push({ e, t, g });
        } else missing.push(t);
      }
    const featured = entries
      .filter(({ e }) => e.status !== 'Available')
      .sort((a, b) => byImportance(a.e, b.e))
      .slice(0, 6);
    const latest = times.sort().at(-1);
    const body = featured.length
      ? featured.map(({ e, t, g }) => injuryRow(e, t, g, true)).join('')
      : `<p class="pending-note">${entries.length ? 'No absences are listed in the submitted reports.' : 'Team reports for these games are pending. Availability is usually published closer to tip-off.'}</p>`;
    return `<aside class="report-panel panel"><div class="panel-head"><h2>${icon('medical', 20)}Injury report</h2>
 ${entries.length ? `<button class="text-btn" data-board="reports">View all (${entries.length})</button>` : ''}</div>
 <div class="report-date">${latest ? 'Latest report · ' + reportTime(latest) : dayText(day)}</div>
 ${body}${missing.length && entries.length ? `<p class="pending-note">Pending reports · ${missing.join(', ')}</p>` : ''}
 <div class="report-foot">${reportLink}</div></aside>`;
  }
  function reportSection(g, t) {
    const r = report(g, t);
    return `<section class="report-team"><div class="report-team-head">${logo(t)}<b>${esc(teams[t])}</b>${r?.submitted ? `<span>${reportTime(r.at)}</span>` : ''}</div>
 ${
   r?.submitted
     ? [...r.entries]
         .sort(byImportance)
         .map((e) => injuryRow(e, t, g, false))
         .join('')
     : '<p class="pending-note">Report pending for this game.</p>'
 }</section>`;
  }
  function showReports(list) {
    api.modal(
      'Injury report',
      `<p class="minor">${dayText(list[0].date)} · Report times are Eastern. A player who isn’t listed has no designation in that report. ${reportLink}</p>` +
        list.map((g) => [g.away, g.home].map((t) => reportSection(g, t)).join('')).join(''),
      'report-modal',
    );
  }
  // The displayed scores come from an offline, time-ordered evaluation. They
  // never feed into today's predictions, even when the schedule refreshes.
  const periods = {
    all: 'Both periods',
    2025: '2025–26',
    2026: '2026–27',
  };
  function backtestTable(period) {
    const rows = COURT_BACKTEST.map(({ start, results, total }) => ({
      start,
      ...(period === 'all' ? total : results[period]),
    }));
    const count = (n) => n.toLocaleString('en-US');
    const [current] = rows;
    const longest = rows.at(-1);
    const lead = longest.right - current.right;
    const label =
      period === 'all'
        ? 'Oct 2025 – Dec 2026'
        : period === '2025'
          ? 'Full regular season'
          : 'Through Dec 29, 2026';
    const rowsHtml = rows
      .map(
        (r, index) => `<tr${index === 0 ? ' class="deployed"' : ''}>
      <th scope="row">${CourtViews.seasonLabel(String(r.start))}${index === 0 ? '<small>Current</small>' : ''}</th>
      <td>${count(r.right)}</td><td>${((100 * r.right) / r.games).toFixed(2)}%</td>
      <td>${r.brier.toFixed(5)}</td><td>${r.logLoss.toFixed(5)}</td></tr>`,
      )
      .join('');
    return (
      CourtLab.scores(period) +
      `<div class="test-scope"><b>${count(current.games)} games</b><span>${label}</span></div>
     <table class="window-results"><caption class="sr-only">Training start and prediction performance for ${periods[period]}</caption>
     <thead><tr><th scope="col">Trained from</th><th scope="col">Correct</th><th scope="col">Accuracy</th><th scope="col">Brier</th><th scope="col">Log loss</th></tr></thead>
     <tbody>${rowsHtml}</tbody></table>
     <p class="test-takeaway">Training from 1996–97 got ${lead === 0 ? 'the same number of picks right as' : Math.abs(lead) + ' ' + (lead > 0 ? 'more' : 'fewer') + ' pick' + (Math.abs(lead) === 1 ? '' : 's') + ' right than'} the current model. Its probability error was ${longest.brier > current.brier ? 'higher' : 'lower'}.</p>`
    );
  }
  function showBacktest() {
    const longest = COURT_BACKTEST.at(-1);
    const recent = COURT_BACKTEST[1];
    const ci = longest.delta.accuracyPoints;
    const buttons = ['all', '2025', '2026']
      .map((key) => `<button data-window="${key}" aria-pressed="${key === 'all'}">${periods[key]}</button>`)
      .join('');
    api.modal(
      'Forecast tests',
      `<p>Compare pregame forecasts for the same games. We refit each model before every test season using only previous seasons.</p>
       <div class="segmented window-filter" role="group" aria-label="Test period">${buttons}</div>
       <div id="window-scores" aria-live="polite">${backtestTable('all')}</div>
       <p class="test-note">Higher accuracy means more winners picked correctly. Lower Brier scores and log loss mean better probability estimates.</p>
       <details class="test-notes"><summary>Why keep Standard as the default?</summary>
       <p>Over both periods, the longest history changed ${longest.delta.gains + longest.delta.losses} picks. It corrected ${longest.delta.gains} errors and introduced ${longest.delta.losses} new ones. The estimated 95% interval for the accuracy difference ran from ${ci[0].toFixed(2)} to +${ci[1].toFixed(2)} percentage points. That includes no difference.</p>
       <p>Training from 2018–19 had a slightly lower combined Brier score but missed ${recent.delta.losses - recent.delta.gains} more winners. It also had slightly higher probability error than the current model in 2026–27. Adding seasons did not consistently improve both measures.</p>
       <p>We trained through 2024–25 for the first test and refit through 2025–26 for the second. Ratings updated after each game. Reports had to be available an hour before tip-off. Seasons before 2018–19 use team data alone. The interval comes from resampling the same weeks for both models 10,000 times.</p>
       </details>`,
      'help training-report',
    );
    const report = document.querySelector('.training-report');
    const choices = report.querySelectorAll('[data-window]');
    for (const option of choices)
      option.onclick = () => {
        for (const other of choices) other.setAttribute('aria-pressed', String(option === other));
        report.querySelector('#window-scores').innerHTML = backtestTable(option.dataset.window);
      };
  }
  function forecastHelp() {
    const record = model.holdout,
      previous = model.baseline;
    const pct = (x) => ((100 * x) / record.games).toFixed(1) + '%';
    api.modal(
      'Win probability',
      `<h3>How to read the numbers</h3>
 <p>Each percentage estimates a team’s chance of winning before tip-off. The two sides sum to 100%. The estimates use regular-season results through ${dayText(lastDate)}, ${lastDate.slice(0, 4)}.</p>
 <button class="text-btn compare-windows" data-board="backtest">Compare models & training histories ${icon('trend', 16)}</button>
 <h3>Preview models</h3><p>The schedule always uses Standard. In an upcoming game, Full context adds projected starters, bench depth, absence impact, travel, schedule pressure and offense against the opposing defense. XGBoost uses the same signals and a set of decision trees. Ensemble combines the three models. The selector applies to match previews in this session where the required game logs are available.</p>
 <h3>What changes the standard estimate</h3><p>We combine Elo ratings, season scoring margins, home court and back-to-backs. Recent results count more when a team beats expectations against a strong opponent. Neutral venues receive no home advantage. Later dates use the results available now.</p>
 <p>When both teams submit reports before tip-off, we estimate the impact of absences from each player’s production over the team’s last 40 games, or fewer early in the season. A player who rarely played in that window has less impact. The impact weights are 100% for Out, 80% for Doubtful, 45% for Questionable and 10% for Probable. These are modeling assumptions. If a report or game log is missing, we use team form alone.</p>
 <h3>Historical check</h3><p>We trained on the three seasons from 2022–23 through 2024–25 and then tested on 2025–26 in chronological order. For each game we used only earlier results and reports available an hour before tip-off.</p>
 <div class="model-test"><span>2025–26</span><b>Old model</b><b>Current</b>
 <span>Correct picks</span><b>${pct(previous.right)}</b><b>${pct(record.right)}</b>
 <span>Brier score</span><b>${previous.brier.toFixed(4)}</b><b>${record.brier.toFixed(4)}</b></div>
 <p>The model picked ${record.right} of ${record.games.toLocaleString('en-US')} winners. The Brier score measures how far probabilities were from outcomes. Lower is better. Favorites given a 70–80% chance won ${record.bands[2].right} of ${record.bands[2].games} games. Results may differ in future seasons or with earlier reports.</p>
 <p>The standard model was refit on all four completed seasons. Current team results and game availability come from <a href="https://github.com/sportsdataverse/hoopR-nba-stats-data" target="_blank" rel="noreferrer">NBA Stats via hoopR</a>. Updates can lag. Check the ${reportLink} for late changes.</p>`,
      'help',
    );
  }
  const refreshButton = () =>
    `<button class="sq outline board-refresh" data-board="refresh" aria-label="Refresh schedule and injury reports" title="Refresh schedule and injury reports" ${working ? 'disabled' : ''}>${icon('refresh', 17)}</button>`;
  function schedule() {
    const list = slate(day);
    const next = games.find((g) => include(g) && g.date > day);
    const endNote = today() > end;
    const controls = `<div class="tools match-tools">
 ${select('match-team', 'Filter matches by team', allOptions, filter, 'filter')}
 <button class="btn today-btn" data-board="today" ${today() < first || today() > end ? 'disabled' : ''}>Today</button>
 <label class="pick-date" title="Pick a date">${icon('calendar', 18)}<input id="match-date" type="date" min="${first}" max="${end}" value="${day}" aria-label="Pick a date"></label>
 ${refreshButton()}</div>`;
    const empty = `<div class="panel no-games">${icon('calendar', 28)}<h2>No games ${filter === 'all' ? 'scheduled' : 'for ' + esc(teams[filter])}</h2><p>${dayText(day)}</p>${next ? `<button class="btn primary" data-board="date" data-date="${next.date}">Next game · ${brief(next.date)}</button>` : filter !== 'all' ? '<button class="btn" data-board="all">Show all teams</button>' : '<a class="btn" href="#compare">Compare players</a>'}</div>`;
    const browsingPast = day < today() || (list.length > 0 && !list.some(pending));
    return `<div class="page-title board-title"><h1>${endNote ? '2026–27 schedule' : browsingPast ? 'Match schedule' : 'Upcoming matches'}</h1>${controls}</div>
 <div class="dates">${week()}</div>
 ${endNote ? '<div class="season-over">The 2026–27 regular season has ended. These are the last scheduled games.</div>' : ''}
 <div class="board-grid"><section class="schedule-list" aria-label="Games">
 <div class="list-title"><h2>${dayText(day)}</h2><button class="quiet" data-board="model">Win probability ${icon('info', 16)}</button></div>
 ${list.length ? list.map(fixture).join('') : empty}
 <div class="board-note">Times in Eastern Time · Team records through ${brief(lastDate)}, ${lastDate.slice(0, 4)} · ${checked ? 'Schedule checked this session' : 'Bundled schedule'}</div></section>
 <div class="board-side">${list.length ? injuries(list) : ''}
 <section class="model-panel panel"><h2>${icon('trend', 19)}How the model works</h2><p>Win estimates account for opponent strength, scoring margins, home court and rest. Player availability counts once both teams report and recent game logs are available.</p><button class="text-btn" data-board="model">Model details</button> · <button class="text-btn" data-board="backtest">Test results</button></section></div></div>`;
  }
  function details(g) {
    const row = lookup.get(g.id);
    const final = g.hs != null;
    const sides = [g.away, g.home];
    const withReports = !!row.loss && !teamOnly.has(g.id);
    const prediction = experiment?.(g, row, withReports);
    const home = prediction?.home ?? (withReports ? row.home : row.baseHome);
    const numbers = [100 - home, home];
    const change =
      prediction && row.loss
        ? experiment(g, row, true).home - experiment(g, row, false).home
        : row.home - row.baseHome;
    const impact =
      change === 0
        ? 'No change after rounding'
        : (change > 0 ? g.home : g.away) +
          ' +' +
          Math.abs(change) +
          ' percentage point' +
          (Math.abs(change) === 1 ? '' : 's');
    const availability = row.loss
      ? `<div class="forecast-adjustment">
    <button type="button" class="roll" role="switch" aria-checked="${withReports}" data-board="impact" data-game="${g.id}"><i></i>Include injury reports</button>
    <span>${withReports ? impact : 'Injuries excluded'}</span></div>`
      : '';
    const stats = row.before ?? sides.map((t) => records[t]);
    const labels = sides.map(
      (t, i) =>
        `<div class="match-club ${i ? 'right' : ''}">${logo(t)}<div><h2>${esc(teams[t])}</h2><span>${g.neutral ? 'Neutral' : i ? 'Home' : 'Away'} · ${stats[i].w}–${stats[i].l}</span></div></div>`,
    );
    const indicators = sides.map((t, i) => {
      const r = report(g, t),
        absent = r?.entries.filter((e) => e.status === 'Out').length;
      const uncertain = r?.entries.filter((e) => ['Questionable', 'Doubtful'].includes(e.status)).length;
      return `<span><b>${t}</b> ${r?.submitted ? `${absent} out${uncertain ? ' · ' + uncertain + ' uncertain' : ''}` : 'Report pending'}</span>`;
    });
    const form = stats.map(
      (s) =>
        `<span class="form-dots" title="Last five results, newest at right">${s.recent
          .slice(-5)
          .map((n) => `<i class="${n > 0 ? 'won' : 'lost'}">${n > 0 ? 'W' : 'L'}</i>`)
          .join('')}</span>`,
    );
    const margin = stats.map((t) => (F.net(t) > 0 ? '+' : '') + F.net(t).toFixed(1));
    const gameTitle = [g.away, g.home].map((t) => name(t)).join(' at ');
    const kickoff = final ? `Final · ${g.as}–${g.hs}` : g.postponed ? 'Postponed' : time(g) + ' ET';
    return `<div class="match-heading"><a href="#matches" class="quiet">${icon('calendar', 17)} All matches</a><span>${dayText(g.date)} · ${kickoff} · ${esc(g.venue)}</span>${refreshButton()}</div>
 <section class="game-preview panel"><h1 class="sr-only">${esc(gameTitle)}</h1><div class="game-pair">${labels[0]}<div class="center-prediction">
 <button class="quiet" data-board="model">Pregame win probability${prediction && CourtLab.name() !== 'Standard' ? ' · ' + CourtLab.name() : ''} ${icon('info', 16)}</button>
 <div class="prob-values"><b class="blue">${numbers[0]}%</b><b class="orange">${numbers[1]}%</b></div>
 <div class="prob-bar"><i style="width:${numbers[0]}%"></i></div></div>${labels[1]}</div>
 <div class="match-facts"><div>${form[0]}<small>Last 5</small>${form[1]}</div>
 <div><b>${margin[0]}</b><small>Avg. margin</small><b>${margin[1]}</b></div>
 <div><b>${row.aB2b ? 'Yes' : 'No'}</b><small>Back-to-back</small><b>${row.hB2b ? 'Yes' : 'No'}</b></div></div>
 ${availability}<div class="injury-strip">${icon('medical', 17)}${indicators.join('')}<button class="text-btn" data-board="injuries" data-game="${g.id}">Injury report</button></div></section>
 <p class="board-note detail-note">${final ? 'Team form before tip-off' : 'Team results through ' + brief(lastDate)} · ${row.loss ? '' : 'Injuries excluded until both reports and recent logs are available. '}Player stats through Dec 29, 2026.</p>${CourtLab.panel(g, prediction, league)}`;
  }
  function openGame(id) {
    const g = get(id);
    if (g) day = g.date;
    return g;
  }
  function rerender(selector) {
    api.render();
    if (selector) document.querySelector(selector)?.focus({ preventScroll: true });
  }
  function jump(d) {
    if (d < first || d > end) return;
    day = d;
    rerender('.date-option[aria-pressed=true]');
  }
  function changeTeam(value) {
    filter = value;
    if (!slate(day).length) {
      day =
        (
          games.find((g) => include(g) && g.date > day) ||
          games.findLast((g) => include(g) && g.date >= first)
        )?.date || day;
    }
    rerender('#match-team');
  }
  // Independent data feeds can fail separately. Never erase newer verified reports with older entries.
  async function refresh(manual = false) {
    if (working) return;
    working = true;
    const button = document.querySelector('.board-refresh');
    if (button) button.disabled = true;
    const next = await Feed.refresh({ games, roster, reports }, codes, first, league.players);
    if (next.games.some((g) => g.hs != null && g.date >= first)) {
      try {
        boxes = F.extraBoxes(next.games, await Feed.download('logs'), boxes);
        CourtLab.extend(...(await Promise.all([Feed.download('starts'), Feed.download('teamLogs')])));
      } catch {
        /* Use the team model if logs are unavailable. */
      }
    }
    ({ games, roster, reports } = next);
    const { count } = next;
    checked ||= next.checked;
    working = false;
    update();
    function refreshView() {
      if (!document.querySelector('.board-refresh')) return;
      // Do not remove a focused control or disturb an open dialog during a background check.
      const active = document.activeElement;
      const selected = active?.id
        ? '#' + active.id
        : active?.dataset?.date
          ? '.date-option[aria-pressed=true]'
          : '';
      rerender(selected);
    }
    const opened = document.querySelector('dialog[open]');
    if (opened) opened.addEventListener('close', refreshView, { once: true });
    else refreshView();
    if (manual)
      api.notify(
        count === 3
          ? 'Schedule, rosters and reports checked.'
          : count === 0
            ? 'Updates unavailable. Showing the saved data.'
            : 'Some sources could not refresh. Their last data is still shown.',
      );
  }
  document.addEventListener('change', (e) => {
    if (e.target.id !== 'lab-model') return;
    const expanded = document.querySelector('.lab details')?.open;
    CourtLab.choose(e.target.value);
    rerender('#lab-model');
    if (expanded) document.querySelector('.lab details').open = true;
  });
  document.addEventListener('click', (e) => {
    const reportLink = e.target.closest('[data-report-player]')?.dataset;
    if (reportLink && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      const g = get(reportLink.fixture);
      const id = Number(reportLink.reportPlayer);
      if (g && [g.away, g.home].includes(roster[id])) {
        const ids = defaultPlayers(g);
        ids[roster[id] === g.home ? 1 : 0] = id;
        choices.set(g.id, ids);
      }
    }
    const key = e.target.closest('[data-board]')?.dataset;
    if (!key) return;
    switch (key.board) {
      case 'date':
        return jump(key.date);
      case 'today':
        filter = 'all';
        return jump(today());
      case 'all':
        return changeTeam('all');
      case 'impact':
        const showLineup = document.querySelector('.lab details')?.open;
        if (teamOnly.has(key.game)) teamOnly.delete(key.game);
        else teamOnly.add(key.game);
        rerender('[data-board="impact"]');
        if (showLineup && document.querySelector('.lab details'))
          document.querySelector('.lab details').open = true;
        return;
      case 'injuries':
        return showReports([get(key.game)]);
      case 'reports':
        return showReports(slate(day));
      case 'backtest':
        return showBacktest();
      case 'model':
        return forecastHelp();
      case 'refresh':
        return refresh(true);
    }
  });
  document.addEventListener('change', (e) => {
    if (e.target.id === 'match-team') changeTeam(e.target.value);
    if (e.target.id === 'match-date' && e.target.value) jump(e.target.value);
  });
  matchMedia('(max-width: 600px)').addEventListener('change', () => {
    const el = document.querySelector('.dates');
    if (el) el.innerHTML = week();
  });
  return {
    init,
    showBacktest,
    openGame,
    schedule,
    details,
    defaultPlayers,
    canPick,
    playerStatus,
    profile,
    team,
    refresh,
    remember: (g, ids) => choices.set(g.id, [...ids]),
  };
})();
