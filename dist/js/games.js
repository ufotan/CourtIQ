/* Numeric layer for the interactive charts. No DOM or dependencies. */
(function (root) {
  'use strict';
  const zones = [
    'At rim',
    'Paint (non-rim)',
    'Mid-range',
    'Left corner 3',
    'Above break 3',
    'Right corner 3',
  ];
  const keys = {
    pts: 'Points',
    reb: 'Rebounds',
    ast: 'Assists',
    tpm: '3PM',
    pra: 'PTS + REB + AST',
    fg: 'FG%',
    three: '3P%',
    ts: 'TS%',
    stl: 'Steals',
    blk: 'Blocks',
    tov: 'Turnovers',
    min: 'Minutes',
    pm: 'Plus/minus',
  };
  const rates = new Set(['fg', 'three', 'ts']);
  const labels = {
    pts: 'PTS',
    reb: 'REB',
    ast: 'AST',
    tpm: '3PM',
    pra: 'PRA',
    fg: 'FG%',
    three: '3P%',
    ts: 'TS%',
    stl: 'STL',
    blk: 'BLK',
    tov: 'TOV',
    min: 'MIN',
    pm: '+/−',
  };
  const divide = (n, d) => (d > 0 ? n / d : null);
  const percent = (n, d) => divide(n * 100, d);
  const pp = (v) => (v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + ' pp');
  const value = (v, k, precision = 1) =>
    v == null
      ? '—'
      : (v > 0 && k === 'pm' ? '+' : '') +
        v.toFixed(rates.has(k) ? 1 : precision) +
        (rates.has(k) ? '%' : '');
  function games(data, id) {
    return (data.players[id] || []).map(
      ([index, home, min, fgm, fga, tpm, tpa, ftm, fta, reb, ast, stl, blk, tov, pts, pm, shots]) => {
        const [game, date, local, visitor, localPts, visitorPts, neutral] = data.schedule[index];
        const [team, opp, scored, allowed] = home
          ? [local, visitor, localPts, visitorPts]
          : [visitor, local, visitorPts, localPts];
        return {
          game,
          index,
          date,
          home,
          neutral,
          team,
          opp,
          scored,
          allowed,
          win: scored > allowed,
          min,
          fgm,
          fga,
          tpm,
          tpa,
          ftm,
          fta,
          reb,
          ast,
          stl,
          blk,
          tov,
          pts,
          pm,
          shots,
          pra: pts + reb + ast,
        };
      },
    );
  }
  // A team meeting is a duel only when both players appeared on opposing sides.
  function duels([a, b]) {
    const opponents = new Map(b.map((g) => [g.game, g]));
    const first = a.filter((g) => opponents.get(g.game)?.team === g.opp);
    return [first, first.map((g) => opponents.get(g.game))];
  }
  function sample(logs, scope) {
    if (scope === 'h2h') return duels(logs);
    if (scope === 'season') return logs;
    return logs.map((g) => g.slice(-Number(scope)));
  }
  function average(rows, k) {
    const sum = (field) => rows.reduce((n, r) => n + r[field], 0);
    if (k === 'fg') return percent(sum('fgm'), sum('fga'));
    if (k === 'three') return percent(sum('tpm'), sum('tpa'));
    if (k === 'ts') return percent(sum('pts'), 2 * (sum('fga') + 0.44 * sum('fta')));
    return divide(sum(k), rows.length);
  }
  // Right-align both series. In a 10-game view, the first rolling point can
  // include 4 earlier games. At the start of the season use available games.
  function trend(logs, scope, key, rolling) {
    const part = sample(logs, scope);
    const length = Math.max(...part.map((log) => log.length));
    return part.map((log, i) => {
      const source = scope === 'h2h' ? log : logs[i];
      const items = log.map((game, j) => {
        const end = source.length - log.length + j + 1;
        const window = source.slice(Math.max(0, end - (rolling ? 5 : 1)), end);
        return { game, number: end, amount: average(window, key), size: window.length };
      });
      return {
        points: [...Array(length - log.length).fill(null), ...items],
        avg: average(log, key),
        count: log.length,
      };
    });
  }
  function zone(x, y, v) {
    if (v === 3) return y <= 89 && Math.abs(x) >= 217 ? (x < 0 ? 3 : 5) : 4;
    if (x * x + y * y <= 1600) return 0;
    return Math.abs(x) <= 80 && y <= 137.5 ? 1 : 2;
  }
  // See scripts/build_games.py. The encoded triplets have no base64 padding.
  function decode(encoded, visit) {
    const data = atob(encoded);
    for (let i = 0; i < data.length; i += 3) {
      const n = data.charCodeAt(i) | (data.charCodeAt(i + 1) << 8) | (data.charCodeAt(i + 2) << 16);
      const x = (n & 511) - 250,
        y = ((n >> 9) & 1023) - 52,
        v = 2 + ((n >> 22) & 1);
      visit(x, y, ((n >> 19) & 7) + 1, v, n >> 23, zone(x, y, v));
    }
  }
  function byPeriod(period, filter) {
    return filter === 'all' || (filter === 'ot' ? period >= 5 : period === Number(filter));
  }
  const emptyZones = () => zones.map(() => ({ made: 0, attempts: 0 }));
  function shotData(log, filter = 'all') {
    const points = [],
      stats = emptyZones();
    for (const game of log)
      decode(game.shots, (x, y, period, v, made, z) => {
        if (!byPeriod(period, filter)) return;
        stats[z].made += made;
        stats[z].attempts++;
        points.push({ x, y, period, v, made, z, game });
      });
    return { points, stats };
  }
  const cache = new WeakMap();
  function leagueZones(data, filter = 'all') {
    if (!cache.has(data)) {
      const all = Array.from({ length: 9 }, emptyZones);
      for (const log of Object.values(data.players))
        for (const row of log) {
          decode(row.at(-1), (_x, _y, period, _v, made, z) => {
            const s = all[period][z];
            s.attempts++;
            s.made += made;
          });
        }
      cache.set(data, all);
    }
    return zones.map((_, z) => {
      let makes = 0,
        total = 0;
      cache.get(data).forEach((period, i) => {
        if (byPeriod(i, filter)) {
          makes += period[z].made;
          total += period[z].attempts;
        }
      });
      return percent(makes, total);
    });
  }
  function median(numbers) {
    const a = [...numbers].sort((a, b) => a - b);
    return a.length ? (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2 : null;
  }
  function scoringMix(p) {
    return [(p.fgm - p.tpm) * 2, p.tpm * 3, p.ftm];
  }
  const api = {
    scoringMix,
    keys,
    labels,
    rates,
    percent,
    pp,
    value,
    games,
    duels,
    sample,
    average,
    trend,
    zones,
    zone,
    decode,
    byPeriod,
    shotData,
    leagueZones,
    median,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CourtGames = api;
})(globalThis);
