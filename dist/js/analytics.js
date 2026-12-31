/* Environment-independent statistics engine. Browser and Node use the same source. */
(function (root) {
  'use strict';

  const METRICS = {
    pts: ['Points', 'PTS'],
    reb: ['Rebounds', 'REB'],
    ast: ['Assists', 'AST'],
    stl: ['Steals', 'STL'],
    blk: ['Blocks', 'BLK'],
    tov: ['Turnovers', 'TOV', 'count', -1],
    min: ['Minutes', 'MIN'],
    gp: ['Games played', 'GP', 'total'],
    fg: ['Field goal %', 'FG%', 'pct'],
    three: ['3-point %', '3P%', 'pct'],
    ft: ['Free throw %', 'FT%', 'pct'],
    fgm: ['Field goals made', 'FGM'],
    fga: ['Field goal attempts', 'FGA'],
    tpm: ['3-pointers made', '3PM'],
    tpa: ['3-point attempts', '3PA'],
    ftm: ['Free throws made', 'FTM'],
    fta: ['Free throw attempts', 'FTA'],
    ts: ['True shooting %', 'TS%', 'pct'],
    efg: ['Effective FG %', 'eFG%', 'pct'],
    usg: ['Usage rate', 'USG%', 'pct'],
    astPct: ['Assist rate', 'AST%', 'pct'],
    rebPct: ['Rebound rate', 'REB%', 'pct'],
    tovPct: ['Turnover rate', 'TOV%', 'pct', -1],
    stocks: ['Steals + blocks', 'STL+BLK'],
    ratio: ['Assist / turnover', 'AST/TO', 'rate'],
    off: ['Offensive rating', 'ORtg', 'rate'],
    def: ['Defensive rating', 'DRtg', 'rate', -1],
    net: ['Net rating', 'NET', 'rate'],
  };
  const DEFAULT_STATS = ['pts', 'reb', 'ast', 'stl', 'blk', 'fg', 'three', 'ft', 'tov', 'off', 'def', 'net'];
  const MODES = { game: 'Per game', per36: 'Per 36 min', total: 'Totals' };
  const FACTORS = [
    ['pts', 'Scoring', 'Points per game'],
    ['ast', 'Playmaking', 'Assists per game'],
    ['reb', 'Rebounding', 'Rebounds per game'],
    ['stocks', 'Defense', 'Steals and blocks per game'],
    ['ts', 'Efficiency', 'True shooting percentage'],
    ['tpm', 'Shooting', '3-pointers made per game'],
    ['usg', 'Usage', 'Share of team plays used while on court'],
    ['tovPct', 'Ball security', 'Turnover rate, lower is better'],
  ];
  const PRESETS = {
    Balanced: [25, 20, 10, 10, 15, 10, 5, 5],
    Scorer: [35, 5, 0, 5, 25, 15, 10, 5],
    Playmaker: [10, 40, 5, 5, 10, 5, 5, 20],
    Interior: [15, 5, 30, 25, 15, 0, 5, 5],
  };
  const qualified = (p) => (p.season === 2026 ? p.gp >= 10 && p.min >= 200 : p.gp >= 20 && p.min >= 500);
  const ratio = (a, b) => (b > 0 ? a / b : null);
  const percent = (a, b) => ratio(100 * a, b);
  const searchKey = (s) =>
    String(s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]/g, '');

  function metric(p, key, mode = 'game') {
    switch (key) {
      case 'fg':
        return percent(p.fgm, p.fga);
      case 'three':
        return percent(p.tpm, p.tpa);
      case 'ft':
        return percent(p.ftm, p.fta);
      case 'ts':
        return percent(p.pts, 2 * (p.fga + 0.44 * p.fta));
      case 'efg':
        return percent(p.fgm + 0.5 * p.tpm, p.fga);
      case 'ratio':
        return ratio(p.ast, p.tov);
    }
    const kind = METRICS[key][2] || 'count';
    if (kind !== 'count') return p[key];
    const count = key === 'stocks' ? p.stl + p.blk : p[key];
    if (mode === 'game') return ratio(count, p.gp);
    if (mode === 'per36') return ratio(36 * count, p.min);
    return count;
  }

  function format(value, key, mode = 'game') {
    if (!Number.isFinite(value)) return '—';
    const kind = METRICS[key][2] || 'count';
    if (kind === 'pct') return value.toFixed(1) + '%';
    if (kind === 'total' || (kind === 'count' && mode === 'total')) {
      return Math.round(value).toLocaleString('en-US');
    }
    return (key === 'net' && value > 0 ? '+' : '') + value.toFixed(key === 'ratio' ? 2 : 1);
  }

  // Rank equal values at the midpoint of the positions they occupy.
  // A player outside the comparison pool is located by linear interpolation.
  function percentile(sorted, x) {
    if (!Number.isFinite(x) || !sorted.length) return null;
    if (sorted.length === 1) return x < sorted[0] ? 0 : x > sorted[0] ? 100 : 50;
    function bound(upper) {
      let l = 0,
        r = sorted.length;
      while (l < r) {
        const m = (l + r) >>> 1;
        if (sorted[m] < x || (upper && sorted[m] === x)) l = m + 1;
        else r = m;
      }
      return l;
    }
    const lo = bound(false);
    const hi = bound(true);
    const max = sorted.length - 1;
    if (lo !== hi) return (100 * (lo + hi - 1)) / (2 * max);
    if (lo === 0 || lo === sorted.length) return lo === 0 ? 0 : 100;
    return (100 * (lo - 1 + (x - sorted[lo - 1]) / (sorted[lo] - sorted[lo - 1]))) / max;
  }

  // Each qualified player counts once. A missing denominator is excluded, a real zero is included.
  function mean(pool, key, mode = 'game') {
    const values = pool.map((p) => metric(p, key, mode)).filter(Number.isFinite);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
  }
  function prepare(rows, teams) {
    const eligible = rows.filter(qualified);
    const columns = FACTORS.map(([k]) =>
      eligible
        .map((p) => metric(p, k))
        .filter(Number.isFinite)
        .sort((a, b) => a - b),
    );
    const players = rows.map((p) => ({
      ...p,
      qualified: qualified(p),
      search: searchKey(p.name + p.team + teams[p.team]),
      profile: FACTORS.map(([k], i) => {
        const v = percentile(columns[i], metric(p, k));
        return v !== null && METRICS[k][3] === -1 ? 100 - v : v;
      }),
    }));
    return {
      averages: Object.fromEntries(
        Object.keys(MODES).map((mode) => [
          mode,
          Object.fromEntries(Object.keys(METRICS).map((k) => [k, mean(eligible, k, mode)])),
        ]),
      ),
      players,
      byId: new Map(players.map((p) => [p.id, p])),
      eligible: players.filter((p) => p.qualified),
    };
  }

  function score(profile, weights) {
    let used = 0,
      weighted = 0;
    profile.forEach((value, i) => {
      if (Number.isFinite(value) && Number.isFinite(weights[i]) && weights[i] > 0) {
        used += weights[i];
        weighted += weights[i] * value;
      }
    });
    return used > 0 ? weighted / used : null;
  }

  // Ties receive competition ranks (1, 2, 2, 4). Use the displayed precision.
  function rank(pool, weights) {
    const list = pool
      .map((p) => {
        const raw = score(p.profile, weights);
        return { p, score: raw === null ? null : +raw.toFixed(1) };
      })
      .filter((r) => r.score !== null)
      .sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name));
    for (let i = 0; i < list.length; i++) {
      list[i].rank = i && list[i].score === list[i - 1].score ? list[i - 1].rank : i + 1;
    }
    return list;
  }

  function exportCsv(pair, season, mode, keys, weights, averages) {
    const rows = [
      [
        'Season',
        'Basis',
        'Statistic',
        ...pair.map((p) => p.name),
        ...(averages ? ['Qualified player average'] : []),
      ],
    ];
    for (const k of keys) {
      rows.push([
        season,
        MODES[mode],
        METRICS[k][0],
        ...pair.map((p) => {
          const val = metric(p, k, mode);
          return val === null ? '' : +val.toFixed(4);
        }),
        ...(averages ? [averages[k] == null ? '' : +averages[k].toFixed(4)] : []),
      ]);
    }
    if (keys.some((k) => ['off', 'def'].includes(k)))
      rows.push([
        'Ratings source',
        'NBA Stats via hoopR',
        'https://github.com/sportsdataverse/hoopR-nba-stats-data',
        'CC BY 4.0',
      ]);
    rows.push([], ['Factor', 'Relative weight', 'Unit', ...pair.map((p) => p.name)]);
    FACTORS.forEach(([, label], i) =>
      rows.push([label, weights[i], 'Percentile', ...pair.map((p) => p.profile[i]?.toFixed(2) ?? '')]),
    );
    rows.push([
      'Weighted score',
      '',
      'Out of 100',
      ...pair.map((p) => score(p.profile, weights)?.toFixed(1) ?? ''),
    ]);
    rows.push(['Eligible for rankings', '', '', ...pair.map((p) => (p.qualified ? 'Yes' : 'No'))]);
    rows.push(
      [],
      [
        'Source',
        'NBA.com via BoxScore Lab, ' + (pair[0].season === 2026 ? '2026-12-30' : '2026-12-13'),
        'https://boxscorelab.com/downloads/',
        'CC BY 4.0',
      ],
    );
    return rows
      .map((row) => row.map((x) => '"' + String(x).replaceAll('"', '""') + '"').join(','))
      .join('\r\n');
  }
  const api = {
    METRICS,
    DEFAULT_STATS,
    MODES,
    FACTORS,
    PRESETS,
    metric,
    mean,
    format,
    qualified,
    percentile,
    prepare,
    score,
    rank,
    searchKey,
    exportCsv,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CourtStats = api;
})(globalThis);
