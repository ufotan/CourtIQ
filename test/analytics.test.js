// Run with node --test from the project root. No third-party modules are needed.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, existsSync } = require('node:fs');
const { join } = require('node:path');
const A = require('../dist/js/analytics.js');
require('../dist/js/seasons.js');
const { seasons, teams } = globalThis.COURT_DATA;
const pools = Object.fromEntries(Object.entries(seasons).map(([s, rows]) => [s, A.prepare(rows, teams)]));
const all = Object.values(seasons).flat();
const curry = pools[2025].byId.get(201939);
const luka = pools[2025].byId.get(1629029);
const approx = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' != ' + expected);

test('Every player has a unique NBA ID within each season', () => {
  assert.deepEqual(
    Object.values(seasons).map((rows) => rows.length),
    [539, 572, 569, 582, 506],
  );
  assert.equal(all.length, 2768);
  assert.equal(new Set(all.map((p) => p.id)).size, 946);
  for (const pool of Object.values(pools)) assert.equal(pool.players.length, pool.byId.size);
});
test('Every player and team maps to a valid asset path for this build', () => {
  const remote = readFileSync(join(__dirname, '../dist/index.html'), 'utf8').includes('data-remote-art');
  globalThis.CourtStats = A;
  globalThis.document = { documentElement: { hasAttribute: () => remote } };
  require('../dist/js/views');
  delete globalThis.document;
  assert.equal(Object.keys(teams).length, 30);
  for (const p of all) {
    assert.ok(teams[p.team] && p.teams.split(',').every((t) => teams[t]));
    if (p.season === 2026 && [1642434, 1642615, 1631207, 203486].includes(p.id)) assert.equal(p.num, '');
    else assert.match(p.num, /^\d{1,2}$/);
    assert.match(p.pos, /^(PG|SG|SF|PF|C)$/);
    const image = CourtViews.teamImage(p.team);
    if (remote) assert.match(image, /^https:\/\/cdn\.nba\.com\/logos\/nba\/\d+\/primary\/L\/logo\.svg$/);
    else assert.ok(existsSync(join(__dirname, '../dist/', image)));
  }
  for (const id of new Set(all.map((p) => p.id))) {
    const image = CourtViews.playerImage(id);
    if (remote) {
      assert.equal(image, `https://cdn.nba.com/headshots/nba/latest/260x190/${id}.png`);
      continue;
    }
    const buf = readFileSync(join(__dirname, '../dist/', image));
    assert.equal(buf.subarray(8, 12).toString(), 'WEBP');
  }
});
test('Box scores satisfy the scoring identity and attempt bounds', () => {
  for (const p of all) {
    assert.equal(p.pts, 2 * p.fgm + p.tpm + p.ftm);
    assert.ok(p.fga >= p.fgm && p.fta >= p.ftm && p.tpa >= p.tpm && p.fgm >= p.tpm);
    assert.ok(p.gp > 0 && p.min > 0);
  }
});
test('Traded players have a single combined record, including seasons above 82 games', () => {
  assert.equal(pools[2024].byId.get(luka.id).teams, 'DAL,LAL');
  assert.equal(pools[2024].byId.get(luka.id).gp, 50);
  assert.equal(seasons[2023].find((p) => p.name === 'Buddy Hield').gp, 84);
});
test('Unicode and punctuation do not prevent player lookup', () => {
  assert.equal(A.searchKey('Luka Dončić'), A.searchKey('LUKA doncic'));
  assert.equal(A.searchKey('De’Aaron Fox'), A.searchKey("De'Aaron Fox"));
  assert.equal(A.searchKey('Nikola Jokić'), A.searchKey('Nikola Jokic'));
});
test('Game, per-36 and total bases use minutes or games only for counting stats', () => {
  assert.equal(A.metric(curry, 'pts', 'total'), 1142);
  approx(A.metric(curry, 'pts'), 1142 / 43);
  approx(A.metric(curry, 'pts', 'per36'), (1142 * 36) / 1328.7283);
  assert.equal(A.metric(curry, 'gp', 'per36'), 43);
  approx(A.metric(curry, 'min', 'per36'), 36);
  assert.equal(A.format(A.metric(luka, 'pts'), 'pts'), '33.5');
  assert.equal(A.format(A.metric(curry, 'pts', 'total'), 'pts', 'total'), '1,142');
});
test('Shooting rates come from full totals and remain stable across display modes', () => {
  for (const mode of Object.keys(A.MODES)) {
    approx(A.metric(curry, 'ts', mode), (100 * 1142) / (2 * (799 + 0.44 * 221)));
    approx(A.metric(curry, 'efg', mode), (100 * (374 + 0.5 * 190)) / 799);
    approx(A.metric(curry, 'three', mode), (190 / 484) * 100);
    approx(A.metric(luka, 'usg', mode), 36.8);
  }
});
test('A missing denominator is distinct from a real zero', () => {
  assert.equal(A.metric({ tpa: 0, tpm: 0 }, 'three'), null);
  assert.equal(A.metric({ tpa: 2, tpm: 0 }, 'three'), 0);
  assert.equal(A.metric({ ast: 1, tov: 0 }, 'ratio'), null);
  assert.equal(A.format(null, 'three'), '—');
  assert.equal(A.format(0, 'three'), '0.0%');
  assert.equal(A.format(-2.5, 'net'), '-2.5');
});
test('All 28 metrics for all player-seasons are finite or explicitly unavailable', () => {
  assert.equal(Object.keys(A.METRICS).length, 28);
  for (const row of all)
    for (const k of Object.keys(A.METRICS)) {
      for (const basis of Object.keys(A.MODES)) {
        const value = A.metric(row, k, basis);
        assert.ok(value === null || Number.isFinite(value));
      }
    }
});
test('Percentiles assign midranks for ties and interpolate between adjacent records', () => {
  const s = [0, 2, 2, 4, 6];
  assert.equal(A.percentile(s, -1), 0);
  assert.equal(A.percentile(s, 2), 37.5);
  assert.equal(A.percentile(s, 3), 62.5);
  assert.equal(A.percentile(s, 8), 100);
  assert.equal(A.percentile([1, 1, 1], 1), 50);
  assert.equal(A.percentile([], 2), null);
  assert.equal(A.percentile(s, null), null);
});
test('Both qualification thresholds are inclusive', () => {
  assert.ok(A.qualified({ gp: 20, min: 500 }));
  assert.ok(!A.qualified({ gp: 19, min: 500 }));
  assert.ok(!A.qualified({ gp: 20, min: 499.99 }));
  assert.deepEqual(
    Object.values(pools).map((p) => p.eligible.length),
    [367, 359, 373, 376, 346],
  );
});
test('Lower turnover rate is rewarded and high usage raises the usage percentile', () => {
  const { players } = A.prepare(
    [
      { ...luka, tovPct: 10, usg: 20 },
      { ...curry, tovPct: 20, usg: 30 },
    ],
    teams,
  );
  assert.deepEqual(
    players.map((p) => p.profile.slice(-2)),
    [
      [0, 100],
      [100, 0],
    ],
  );
});
test('Scores normalize nonnegative weights and skip missing inputs', () => {
  assert.equal(A.score([80, 60], [3, 1]), 75);
  assert.equal(A.score([80, 60], [30, 10]), 75);
  assert.equal(A.score([80, null], [3, 1]), 80);
  assert.equal(A.score([80, 60], [0, 0]), null);
  assert.equal(A.score([null, 60], [3, 0]), null);
});
test('Equal displayed scores share competition ranks', () => {
  const example = [80.04, 90, 80.03, 50].map((v, i) => ({ name: String(i), profile: [v] }));
  assert.deepEqual(
    A.rank(example, [1]).map((r) => r.rank),
    [1, 2, 2, 4],
  );
});
test('Presets rank the whole qualified pool on a 0 to 100 scale without mutating it', () => {
  for (const { eligible } of Object.values(pools)) {
    const original = eligible.map((p) => p.id);
    for (const weights of Object.values(A.PRESETS)) {
      const ranked = A.rank(eligible, weights);
      assert.equal(ranked.length, eligible.length);
      ranked.forEach((r, i) => {
        assert.ok(r.score >= 0 && r.score <= 100);
        if (i > 0) assert.ok(r.score <= ranked[i - 1].score);
      });
    }
    assert.deepEqual(
      eligible.map((p) => p.id),
      original,
    );
  }
});
test('The customized CSV keeps accented names, the chosen basis, axes and weight settings', () => {
  const text = A.exportCsv([curry, luka], '2025–26', 'total', ['pts', 'three'], A.PRESETS.Balanced);
  assert.match(text, /"Stephen Curry","Luka Dončić"/);
  assert.match(text, /"Totals","Points","1142","2143"/);
  assert.match(text, /"Usage","5","Percentile"/);
  assert.doesNotMatch(text, /"Totals","Assists"/);
  assert.doesNotMatch(text, /NaN|undefined|Infinity/);
});
