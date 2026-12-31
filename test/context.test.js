'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../dist/js/analytics');
const C = require('../dist/js/context');
const F = require('../dist/js/forecast');
require('../dist/js/seasons');
require('../dist/js/history/2026');
require('../dist/js/match-data');
require('../dist/js/model');
require('../dist/js/lab-data');
require('../dist/js/backtest-results');
globalThis.CourtViews = {};
globalThis.CourtContext = C;
globalThis.CourtForecast = F;
require('../dist/js/lab');
const { games, reports, roster } = COURT_MATCHES;
const boxes = F.boxIndex(COURT_GAMES[2026]);

test('Every on-court rating reconciles with published NET to within rounding, regardless of basis', () => {
  for (const p of Object.values(COURT_DATA.seasons).flat()) {
    assert.ok(Math.abs(p.off - p.def - p.net) < 0.11);
    for (const mode of Object.keys(A.MODES))
      for (const k of ['off', 'def']) assert.equal(A.metric(p, k, mode), p[k]);
  }
  assert.equal(A.METRICS.def[3], -1);
});
test('Team season totals match the independent schedules, scores and win records', () => {
  for (const [year, teams] of Object.entries(COURT_DATA.teamStats)) {
    require('../dist/js/history/' + year);
    const games = COURT_GAMES[year].schedule;
    assert.equal(Object.keys(teams).length, 30);
    for (const [team, t] of Object.entries(teams)) {
      const pairs = games
        .filter((g) => g[2] === team || g[3] === team)
        .map((g) => (g[2] === team ? [g[4], g[5]] : [g[5], g[4]]));
      assert.equal(pairs.length, t.gp);
      assert.equal(pairs.filter(([a, b]) => a > b).length, t.w);
      assert.equal(
        pairs.reduce((s, g) => s + g[0], 0),
        t.pts,
      );
      assert.equal(
        pairs.reduce((s, g) => s + g[1], 0),
        t.allowed,
      );
      assert.ok(Math.abs(t.off - t.def - t.net) < 0.11);
    }
  }
});
test('Averages include zeroes, skip undefined rates and are computed separately by basis', () => {
  assert.equal(
    A.mean(
      [
        { tpm: 0, tpa: 2 },
        { tpm: 0, tpa: 0 },
        { tpm: 2, tpa: 2 },
      ],
      'three',
    ),
    50,
  );
  const { eligible, averages } = A.prepare(COURT_DATA.seasons[2026], COURT_DATA.teams);
  assert.equal(averages.game.off, averages.per36.off);
  assert.equal(averages.game.def, averages.total.def);
  assert.ok(averages.total.pts > averages.game.pts);
  assert.equal(averages.game.pts, eligible.reduce((sum, p) => sum + p.pts / p.gp, 0) / eligible.length);
  const csv = A.exportCsv(
    eligible.slice(0, 2),
    '2026–27',
    'game',
    ['off', 'def'],
    A.PRESETS.Balanced,
    averages.game,
  );
  assert.ok(csv.includes('Qualified player average') && csv.includes(averages.game.off.toFixed(4)));
});
test('Out players leave the projected five and reduce available production', () => {
  const recent = Array.from({ length: 8 }, () => ({
    players: Array.from({ length: 7 }, (_, i) => [i + 1, 320 - i * 10, +(i < 5), 10 - i]),
  }));
  const active = C.lineup('BOS', recent);
  const limited = C.lineup('BOS', recent, { entries: [{ id: 1, status: 'Out' }] });
  assert.equal(active.five[0].id, '1');
  assert.equal(limited.five.length, 5);
  assert.ok(limited.five.every((p) => p.id !== '1'));
  assert.ok(limited.lost > 0 && limited.starters < active.starters);
  assert.deepEqual(C.lineup('BOS', []).five, []);
});
test('Travel, rest and schedule density come from preceding dates and city pairs', () => {
  const past = [
    { date: '2026-12-26', home: 'NYK' },
    { date: '2026-12-28', home: 'TOR' },
    { date: '2026-12-29', home: 'LAL' },
  ];
  const m = C.workload({ date: '2026-12-30', home: 'LAC' }, past);
  assert.equal(m.km, 0);
  assert.equal(m.rest, 0);
  assert.equal(m.in6, 4);
  assert.equal(m.in4, 3);
  assert.ok(C.workload({ date: '2026-12-30', home: 'BOS' }, past).km > 4000);
  assert.equal(C.workload({ date: '2026-12-30', home: 'BOS', neutral: true }, past).km, null);
});
test('Comparison report pairs all 1,720 predictions and reports uncertainty', () => {
  const { baseline, ...others } = COURT_LAB.results;
  assert.deepEqual(baseline.all, COURT_BACKTEST[0].total);
  for (const r of Object.values(others)) {
    assert.equal(r.all.games, 1720);
    assert.equal(r.all.right, r[2025].right + r[2026].right);
    assert.equal(r.all.right - baseline.all.right, r.delta.gains - r.delta.losses);
    assert.ok(r.delta.accuracyPoints[0] < 0 && r.delta.accuracyPoints[1] > 0);
  }
});
test('Live challenger projections cover upcoming fixtures and leave final scores out of view', () => {
  const app = F.replay(games, COURT_MODEL.initial, COURT_MODEL.coefficients, { reports, boxes });
  const build = CourtLab.prepare(games, boxes, reports, roster);
  let checked = 0;
  for (const r of app.rows) {
    const p = build(r.game, r, true);
    if (r.target !== null) {
      assert.equal(p, null);
      continue;
    }
    for (const value of Object.values(p.values)) assert.ok(value > 0 && value < 1);
    assert.equal(p.home, r.home);
    assert.equal(build(r.game, r, false).home, r.baseHome);
    for (const side of p.sides) assert.equal(side.lineup.five.length, 5);
    checked++;
  }
  assert.equal(checked, 740);
});
test('Newly scored games without matching rotations suppress affected forecasts', () => {
  const fixture = games.find((g) => g.hs == null);
  const schedule = games.map((g) => (g === fixture ? { ...g, hs: 100, as: 90 } : g));
  const build = CourtLab.prepare(schedule, boxes, reports, roster);
  const next = schedule.find((g) => g.hs == null && [g.home, g.away].includes(fixture.home));
  assert.equal(build(next, {}, false), null);
});
