/* Pregame features shared by training, backtesting and the browser. */
(function (root) {
  'use strict';
  const sigmoid = (x) => 1 / (1 + Math.exp(-x));
  const predict = (f, beta) => sigmoid(f.reduce((n, x, i) => n + x * beta[i], 0));
  const day = (date) => Date.parse(date + 'T12:00:00Z') / 86400000;
  function fresh({ rating = 1500, strength = 0 } = {}) {
    return { rating, strength, w: 0, l: 0, margin: 0, recent: [], previous: null };
  }
  function start(initial = {}) {
    return Object.fromEntries(Object.entries(initial).map(([code, rating]) => [code, fresh(rating)]));
  }
  function carry(teams) {
    return Object.fromEntries(
      Object.entries(teams).map(([code, t]) => [
        code,
        { rating: 1500 + 0.6 * (t.rating - 1500), strength: 0.6 * t.strength },
      ]),
    );
  }
  const net = (t) => t.margin / Math.max(1, t.w + t.l);
  const recent = (t) => t.recent.reduce((s, n) => s + n, 0) / Math.max(1, t.recent.length);
  const backToBack = (t, date) => !!t.previous && day(date) - day(t.previous) === 1;
  // Box production above a minutes-based allowance. Each missed appearance
  // contributes zero to average production over the last 40 team games.
  const contribution = ({ pts, fgm, fga, ftm, fta, reb, ast, stl, blk, tov, min }) =>
    Math.max(
      0,
      pts +
        0.4 * fgm -
        0.7 * fga -
        0.4 * (fta - ftm) +
        0.45 * reb +
        stl +
        0.7 * ast +
        0.7 * blk -
        tov -
        0.22 * min,
    );
  function boxIndex(history) {
    const boxes = {};
    for (const [id, rows] of Object.entries(history.players)) {
      for (const [i, home, min, fgm, fga, , , ftm, fta, reb, ast, stl, blk, tov, pts] of rows) {
        const [game, , local, visitor] = history.schedule[i];
        const team = home ? local : visitor;
        ((boxes[game] ??= {})[team] ??= {})[id] = contribution({
          pts,
          fgm,
          fga,
          ftm,
          fta,
          reb,
          ast,
          stl,
          blk,
          tov,
          min,
        });
      }
    }
    return boxes;
  }
  // Only accept complete player logs whose team points reconcile with the final score.
  function extraBoxes(games, rows, previous) {
    const unknown = new Map(games.filter((g) => g.hs != null && !previous[g.id]).map((g) => [g.id, g]));
    const staged = {};
    for (const raw of rows) {
      const g = unknown.get(raw.game_id);
      if (!g) continue;
      const code = raw.team_abbreviation,
        pid = Number(raw.player_id);
      if (![g.home, g.away].includes(code) || !Number.isSafeInteger(pid) || pid <= 0) continue;
      const stats = {};
      for (const field of ['pts', 'fgm', 'fga', 'ftm', 'fta', 'reb', 'ast', 'stl', 'blk', 'tov', 'min']) {
        const n = Number(raw[field]);
        if (raw[field] == null || !Number.isFinite(n) || n < 0 || n > 200)
          throw Error('Incomplete player log');
        stats[field] = n;
      }
      const team = ((staged[g.id] ??= {})[code] ??= { points: 0, players: {} });
      if (pid in team.players) throw Error('Duplicate player line');
      team.players[pid] = contribution(stats);
      team.points += stats.pts;
    }
    const verified = { ...previous };
    for (const g of unknown.values()) {
      const box = staged[g.id];
      if (box?.[g.home]?.points === g.hs && box?.[g.away]?.points === g.as)
        verified[g.id] = { [g.home]: box[g.home].players, [g.away]: box[g.away].players };
    }
    return verified;
  }
  const severity = { Out: 1, Doubtful: 0.8, Questionable: 0.45, Probable: 0.1, Available: 0 };
  function missing(report, history) {
    let total = 0;
    const seen = new Set();
    for (const { id, status } of report.entries) {
      if (!id || !severity[status] || seen.has(id)) continue;
      seen.add(id);
      for (const box of history) total += (box?.[id] || 0) * severity[status];
    }
    return total / Math.max(6, history.length);
  }
  const eastern = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  function availability(g, reports, history) {
    const sides = [g.away, g.home];
    if (!reports || !sides.every((t) => reports[t] && reports[t].submitted !== false)) return null;
    if (g.time) {
      const tip = eastern.format(new Date(g.time)).replace(' ', 'T');
      if (
        sides.some(
          (t) => !reports[t].at || reports[t].at >= tip || day(g.date) - day(reports[t].at.slice(0, 10)) > 2,
        )
      )
        return null;
    }
    if (sides.some((t) => !history[t].length || history[t].some((box) => !box))) return null;
    return sides.map((t) => missing(reports[t], history[t]));
  }
  function features(h, a, g, loss = null) {
    return [
      g.neutral ? 0 : 1,
      (h.rating - a.rating) / 100,
      (h.margin / (h.w + h.l + 10) - a.margin / (a.w + a.l + 10)) / 10,
      Number(backToBack(a, g.date)) - Number(backToBack(h, g.date)),
      (h.strength - a.strength) / 10,
      loss ? (loss[0] - loss[1]) / 20 : 0,
    ];
  }
  function record(t, diff, date, change, adjustment) {
    t.strength += adjustment;
    t.rating += change;
    t.previous = date;
    if (diff > 0) t.w++;
    else t.l++;
    t.margin += diff;
    t.recent.push(diff);
    if (t.recent.length > 10) t.recent.shift();
  }
  // Never update ratings from unplayed fixtures. Their dates still inform scheduled rest.
  function replay(games, initial = {}, coefficients = null, { reports = {}, boxes = {} } = {}) {
    const history = {};
    const teams = start(initial);
    const rows = [];
    for (const g of [...games].sort((x, y) => x.date.localeCompare(y.date) || x.id.localeCompare(y.id))) {
      const h = (teams[g.home] ??= fresh()),
        a = (teams[g.away] ??= fresh());
      for (const t of [g.home, g.away]) history[t] ??= [];
      const loss = availability(g, reports[g.id], history);
      const f = features(h, a, g, loss);
      const final = Number.isFinite(g.hs) && Number.isFinite(g.as) && g.hs !== g.as;
      const row = {
        game: g,
        loss,
        f,
        target: final ? Number(g.hs > g.as) : null,
        hB2b: backToBack(h, g.date),
        aB2b: backToBack(a, g.date),
      };
      if (coefficients) {
        if (final) row.before = [a, h].map((t) => ({ ...t, recent: t.recent.slice() }));
        const raw = predict(f, coefficients);
        row.home = Math.round(100 * raw);
        row.away = 100 - row.home;
        row.baseHome = Math.round(100 * predict(features(h, a, g), coefficients));
      } else {
        row.original = [...f.slice(0, 3), (recent(h) - recent(a)) / 10, f[3]];
      }
      rows.push(row);
      if (final) {
        const expected = 1 / (1 + 10 ** ((a.rating - h.rating - (g.neutral ? 0 : 52)) / 400));
        const delta = 20 * (row.target - expected);
        const residual = g.hs - g.as - (g.neutral ? 0 : 2.3) - (h.strength - a.strength);
        const adjustment = 0.05 * Math.max(-26, Math.min(26, residual));
        record(h, g.hs - g.as, g.date, delta, adjustment);
        record(a, g.as - g.hs, g.date, -delta, -adjustment);
        for (const t of [g.home, g.away]) {
          history[t].push(boxes[g.id]?.[t]);
          if (history[t].length > 40) history[t].shift();
        }
      } else if (!g.postponed) {
        h.previous = g.date;
        a.previous = g.date;
      }
    }
    return { teams, rows };
  }
  const api = {
    predict,
    features,
    start,
    carry,
    replay,
    net,
    recent,
    backToBack,
    boxIndex,
    extraBoxes,
    contribution,
    missing,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CourtForecast = api;
})(globalThis);
