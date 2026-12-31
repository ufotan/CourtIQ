'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../dist/js/games');
const A = require('../dist/js/analytics');
require('../dist/js/seasons');
const { seasons } = globalThis.COURT_DATA;
for (const year of Object.keys(seasons)) require('../dist/js/history/' + year);
const history = globalThis.COURT_GAMES;
const pair = [201939, 1629029].map((id) => G.games(history[2026], id));
const close = (x, y) => assert.ok(Math.abs(x - y) < 1e-7, `${x} vs ${y}`);
test('All 5,410 games have reciprocal scores, unique appearances and matching player IDs', () => {
  let games = 0,
    appearances = 0;
  for (const [year, players] of Object.entries(seasons)) {
    const data = history[year];
    const scores = data.schedule.map(() => [0, 0]);
    assert.equal(players.length, Object.keys(data.players).length);
    games += data.schedule.length;
    assert.equal(new Set(data.schedule.map(([id]) => id)).size, data.schedule.length);
    for (const p of players) {
      const log = G.games(data, p.id);
      assert.ok(log.length > 0);
      assert.equal(new Set(log.map((g) => g.game)).size, log.length);
      appearances += log.length;
      for (const [i, g] of log.entries()) {
        assert.match(g.game, /^002\d{7}$/);
        assert.ok(!i || log[i - 1].date <= g.date);
        assert.ok(p.teams.split(',').includes(g.team));
        assert.notEqual(g.team, g.opp);
        assert.equal(g.pts, g.fgm * 2 + g.tpm + g.ftm);
        assert.equal(g.win, g.scored > g.allowed);
        assert.equal(g.pra, g.pts + g.reb + g.ast);
        scores[g.index][g.home ? 0 : 1] += g.pts;
      }
    }
    assert.deepEqual(
      scores,
      data.schedule.map((row) => row.slice(4, 6)),
    );
  }
  assert.equal(games, 5410);
  assert.equal(appearances, 116054);
  assert.equal(history[2026].schedule.at(-1)[1], '2026-12-29');
});
test('Every event decodes and all shot vs. box-score discrepancies are accounted for', () => {
  let total = 0;
  for (const [year, data] of Object.entries(history)) {
    let differences = 0;
    for (const id in data.players)
      for (const g of G.games(data, id)) {
        let fga = 0,
          fgm = 0,
          tpa = 0,
          tpm = 0;
        G.decode(g.shots, (x, y, period, value, made, z) => {
          assert.ok(x >= -250 && x <= 250 && y >= -52 && y <= 900);
          assert.ok(period >= 1 && period <= 8 && (value === 2 || value === 3));
          assert.ok((made === 1 || made === 0) && G.zones[z]);
          total++;
          fga++;
          fgm += made;
          if (value === 3) {
            tpa++;
            tpm += made;
          }
        });
        if (g.fgm !== fgm || g.fga !== fga || g.tpm !== tpm || g.tpa !== tpa) differences++;
      }
    assert.equal(differences, year === '2026' ? 22 : 0);
  }
  assert.equal(total, 960206);
});
test('Head-to-head joins game IDs and excludes players on the same team', () => {
  const [a, b] = G.duels(pair);
  assert.deepEqual(
    a.map((g) => [g.date, g.pts, g.win]),
    [
      ['2026-10-21', 23, false],
      ['2026-10-30', 31, true],
    ],
  );
  assert.deepEqual(
    b.map((g) => g.pts),
    [28, 37],
  );
  assert.deepEqual(
    a.map((g) => g.game),
    b.map((g) => g.game),
  );
  assert.deepEqual(G.sample([a, a], 'h2h'), [[], []]);
  assert.deepEqual(G.duels([[], b]), [[], []]);
});
test('The rolling view uses earlier appearances and right-aligns short seasons', () => {
  const [first, second] = G.trend([pair[0], pair[1].slice(-3)], '10', 'pts', true);
  assert.equal(first.count, 10);
  assert.equal(first.avg, 26.5);
  assert.equal(second.points[0], null);
  assert.equal(second.points[7].size, 1);
  assert.equal(second.points[9].size, 3);
  assert.equal(first.points[0].amount, G.average(pair[0].slice(-14, -9), 'pts'));
  const recent = G.trend(pair, '10', 'pts', false);
  assert.equal(recent[1].avg, 35.4);
  assert.equal(recent[0].points[9].amount, 23);
  assert.equal(recent[1].points[9].amount, 40);
});
test('Rates are pooled by attempt and empty samples stay undefined', () => {
  const games = [
    { fgm: 1, fga: 1, tpm: 1, tpa: 1, pts: 3, fta: 0 },
    { fgm: 2, fga: 9, tpm: 0, tpa: 4, pts: 6, fta: 2 },
  ];
  close(G.average(games, 'fg'), 30);
  close(G.average(games, 'three'), 20);
  close(G.average(games, 'ts'), 900 / (2 * (10 + 0.44 * 2)));
  assert.equal(G.average([], 'pts'), null);
  assert.equal(G.average([{ tpm: 0, tpa: 0 }], 'three'), null);
  assert.equal(G.value(null, 'pts'), '—');
  assert.equal(G.average([{ pm: -7 }, { pm: 3 }], 'pm'), -2);
});
test('Quarter filters partition the shots with overtime separate', () => {
  const all = G.shotData(pair[0]);
  const periods = ['1', '2', '3', '4', 'ot'].map((filter) => G.shotData(pair[0], filter));
  assert.equal(all.points.length, 319);
  assert.equal(all.points.filter((p) => p.made).length, 158);
  assert.equal(
    periods.reduce((n, p) => n + p.points.length, 0),
    319,
  );
  assert.deepEqual(all.stats[4], { made: 79, attempts: 174 });
  assert.equal(G.byPeriod(6, 'ot'), true);
  assert.equal(G.byPeriod(4, 'ot'), false);
  close(G.leagueZones(history[2026])[4], 35.026747970521114);
});
test('Zone boundaries use shot value and location', () => {
  assert.equal(G.zone(0, 40, 2), 0);
  assert.equal(G.zone(0, 41, 2), 1);
  assert.equal(G.zone(79, 138, 2), 2);
  assert.equal(G.zone(-225, 20, 3), 3);
  assert.equal(G.zone(-225, 90, 3), 4);
  assert.equal(G.zone(225, 89, 3), 5);
});
test('Scoring components add to every season point total', () => {
  for (const p of Object.values(seasons).flat()) {
    const parts = G.scoringMix(p);
    assert.ok(parts.every((v) => v >= 0));
    assert.equal(
      parts.reduce((a, b) => a + b),
      p.pts,
    );
  }
});
test('League medians handle odd and even populations without mutating coordinates', () => {
  const values = [11, 22, 1, 2];
  assert.equal(G.median(values), 6.5);
  assert.deepEqual(values, [11, 22, 1, 2]);
  assert.equal(G.median([8, 0, 8]), 8);
  assert.equal(G.median([]), null);
});
test('Partial-season qualification uses 10 games and 200 minutes only for 2026–27', () => {
  assert.equal(A.qualified({ season: 2026, gp: 10, min: 200 }), true);
  assert.equal(A.qualified({ season: 2026, gp: 9, min: 500 }), false);
  assert.equal(A.qualified({ season: 2026, gp: 10, min: 199.999 }), false);
  assert.equal(A.qualified({ season: 2025, gp: 10, min: 200 }), false);
});
