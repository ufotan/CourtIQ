'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { seasonData, paired } = require('../scripts/backtest');
const { predictRows, evaluate } = require('../scripts/fit');
require('../dist/js/model');
require('../dist/js/backtest-results');
const results = globalThis.COURT_BACKTEST;
const model = globalThis.COURT_MODEL;
test('Extended archive covers 30 completed seasons and 490 later finals, without duplicated game IDs', () => {
  const ids = new Set();
  let both = 0,
    bubble = 0;
  for (let year = 1996; year <= 2026; year++) {
    const { games, boxes, reports } = seasonData(year);
    for (const g of games) {
      assert.ok(!ids.has(g.id));
      ids.add(g.id);
      assert.equal(g.id.slice(0, 5), '002' + String(year).slice(-2));
      assert.ok(g.hs !== g.as && g.hs > 0 && g.as > 0);
      if (year < 2018) {
        assert.equal(boxes[g.id], undefined);
        assert.equal(reports[g.id], undefined);
      }
      if (year === 2019 && g.date >= '2020-07-30') {
        assert.ok(g.neutral);
        bubble++;
      }
      if (reports[g.id]?.[g.away] && reports[g.id]?.[g.home]) both++;
    }
  }
  assert.equal(bubble, 88);
  assert.equal(ids.size, 36036);
  assert.equal(both, 9326);
  assert.ok(Object.keys(seasonData(2026).reports).every((id) => ids.has(id)));
});
test('Historical reports for the new test stop at least one hour before tipoff', () => {
  const { games, reports } = seasonData(2026);
  const format = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  assert.equal(games.length, 490);
  assert.equal(games.at(-1).date, '2026-12-29');
  for (const g of games) {
    const cutoff = format.format(new Date(Date.parse(g.time) - 3600000)).replace(' ', 'T');
    for (const report of Object.values(reports[g.id] || {})) assert.ok(report.at <= cutoff);
  }
});
test('The deployed weights and opening ratings reproduce the 490-game score', () => {
  const F = require('../dist/js/forecast');
  const season = seasonData(2026);
  const { rows } = F.replay(season.games, model.initial, null, season);
  const predictions = predictRows(rows, model.coefficients);
  const { right, brier, logLoss, games } = evaluate(predictions);
  assert.deepEqual(
    { right, brier, logLoss, games },
    { right: 321, brier: 0.22007, logLoss: 0.63133, games: 490 },
  );
  assert.deepEqual(results[0].results[2026], { right, brier, logLoss, games, trainingGames: 4920 });
});
test('Each model uses only seasons before each test and every game counts once', () => {
  assert.deepEqual(
    results.map((r) => r.start),
    [2022, 2018, 2014, 2006, 1996],
  );
  for (const { start, results: byYear, total, delta } of results) {
    for (const year of [2025, 2026]) {
      let training = 0;
      for (let y = start; y < year; y++) training += seasonData(y).games.length;
      assert.equal(byYear[year].trainingGames, training);
      assert.equal(byYear[year].games, year === 2025 ? 1230 : 490);
    }
    assert.equal(total.games, 1720);
    assert.equal(total.right, byYear[2025].right + byYear[2026].right);
    for (const key of ['brier', 'logLoss']) {
      const average = (byYear[2025][key] * 1230 + byYear[2026][key] * 490) / 1720;
      assert.ok(Math.abs(total[key] - average) < 0.00001);
    }
    if (delta) assert.equal(total.right - results[0].total.right, delta.gains - delta.losses);
  }
  assert.equal(results[0].results[2025].right, model.holdout.right);
  assert.equal(results.at(-1).total.right, 1172);
  assert.equal(results[0].total.right, 1171);
});
test('Paired comparisons reject fixture or outcome changes and sample whole weeks', () => {
  const a = [
    { id: '1', date: '2026-12-08', p: 0.55, target: 1 },
    { id: '2', date: '2026-12-12', p: 0.8, target: 0 },
  ];
  const b = a.map((r) => ({ ...r, p: 1 - r.p }));
  const result = paired(a, b, 50);
  assert.equal(result.weeks, 1);
  assert.deepEqual([result.gains, result.losses], [1, 1]);
  assert.deepEqual(result.accuracyPoints, [0, 0]);
  assert.throws(() => paired(a, b.slice(0, 1)));
  assert.throws(() => paired(a, [...b].reverse()));
  assert.throws(() => paired(a, [b[0], { ...b[1], target: 1 }]));
});
