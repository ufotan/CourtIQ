'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../dist/js/games');
const F = require('../dist/js/flight');
require('../dist/js/history/2026');
const logs = [201939, 1629029].map((id) => G.games(COURT_GAMES[2026], id));
test('Heatmap preserves recorded attempts and the cycle only shows on-court makes', () => {
  for (const year of [2022, 2023, 2024, 2025, 2026]) {
    require('../dist/js/history/' + year);
    const history = COURT_GAMES[year];
    for (const id of Object.keys(history.players)) {
      const { points } = G.shotData(G.games(history, id));
      const { attempts, made, makes, omitted, bins } = F.distribution(points);
      assert.equal(attempts, points.length);
      assert.equal(bins.reduce((n, b) => n + b.count, 0) + omitted, attempts);
      assert.equal(made, points.filter((p) => p.made).length);
      const expected = points.filter((p) => p.made && F.onFloor(p));
      assert.equal(makes.length, expected.length);
      const identities = new Set(makes);
      assert.ok(expected.every((p) => identities.has(p)));
      assert.equal(
        bins.reduce((n, b) => n + b.shots.length, 0),
        makes.length,
      );
    }
  }
});
test('Last game uses each player’s most recent appearance, including zero-shot games', () => {
  const last = G.sample(logs, '1');
  for (const [i, log] of last.entries()) {
    const match = logs[i].at(-1);
    assert.deepEqual(log, [match]);
    const dist = F.distribution(G.shotData(log).points);
    assert.equal(dist.made, match.fgm);
    assert.equal(dist.attempts, match.fga);
    assert.ok(dist.makes.every((p) => p.game === match));
  }
  assert.deepEqual(
    last.map(([g]) => g.date),
    ['2026-12-27', '2026-12-29'],
  );
  const zero = { shots: '', fga: 0, fgm: 0 };
  const [empty, none] = G.sample([[...logs[0], zero], []], '1');
  assert.deepEqual(empty, [zero]);
  assert.equal(G.shotData(empty).points.length, 0);
  assert.deepEqual(none, []);
});
test('Each zone agrees with Shot charts across every sample and period', () => {
  for (const sample of ['1', '5', '10', '20', 'season', 'h2h'])
    for (const log of G.sample(logs, sample)) {
      for (const quarter of ['all', '1', '2', '3', '4', 'ot']) {
        const { points, stats } = G.shotData(log, quarter);
        for (const [z, stat] of stats.entries()) {
          const filtered = F.distribution(points, z);
          assert.equal(filtered.attempts, stat.attempts);
          assert.equal(filtered.made, stat.made);
          assert.ok(filtered.makes.every((p) => p.z === z && p.made === 1));
        }
      }
    }
  const curry = F.distribution(G.shotData(logs[0]).points, 4);
  assert.equal(curry.attempts, 174);
  assert.equal(curry.made, 79);
});
test('Empty, miss-only and long heave samples cannot create phantom makes', () => {
  const missed = { x: 99, y: 90, z: 2, made: 0 },
    heave = { x: -150, y: 625, z: 4, made: 1 };
  for (const sample of [[], [missed], [heave], [missed, heave]])
    assert.equal(F.distribution(sample).makes.length, 0);
  const dist = F.distribution([missed, heave]);
  assert.equal(dist.attempts, 2);
  assert.equal(dist.made, 1);
  assert.equal(dist.omitted, 1);
});
test('Ball starts above its actual spot, descends through the ten-foot rim and stays above the floor', () => {
  for (const p of G.shotData(logs[1]).points.filter((p) => p.made && F.onFloor(p))) {
    const shot = F.path(p);
    assert.deepEqual(F.position(shot, 0), [p.x / 10, p.y / 10, shot.release]);
    const [x, y, z] = F.position(shot, 1);
    assert.ok(Math.abs(x) + Math.abs(y) < 1e-6 && Math.abs(z - 10) < 1e-6);
    assert.ok(F.position(shot, 0.98)[2] > 10 && F.position(shot, 1.02)[2] < 10);
    for (let i = 1; i <= 40; i++) assert.ok(F.position(shot, i * 0.075)[2] >= 0.4499);
  }
});
test('All four camera angles keep court corners and rim in the frame', () => {
  for (const [w, h] of [
    [320, 220],
    [720, 419],
    [560, 455],
  ]) {
    for (let v = 0; v < 4; v++) {
      const camera = F.camera(w, h, v);
      for (const [x, y, z] of [
        [-25, -5.25, 0],
        [25, -5.25, 0],
        [-25, 41.75, 0],
        [25, 41.75, 0],
        [0, 0, 10],
      ]) {
        const [u, b, k] = camera.project(x, y, z);
        assert.ok(u > 0 && u < w && b > 0 && b < h && k > 0);
      }
    }
  }
});
test('Free orbit continues from each preset, wraps at 360 degrees and never flips the court', () => {
  for (let i = 0; i < 4; i++) {
    const initial = F.orbit(i);
    assert.deepEqual(F.orbit(i, -720, 0), initial);
    assert.deepEqual(F.orbit(F.orbit(i, 177, -3), -177, 3), initial);
    assert.deepEqual(
      F.camera(560, 330, i).project(10, 12, 7),
      F.camera(560, 330, initial).project(10, 12, 7),
    );
  }
  assert.deepEqual(F.orbit(0, -15, 200), { yaw: 345, pitch: 84 });
  assert.deepEqual(F.orbit(0, 765, -200), { yaw: 45, pitch: 12 });
  const before = F.camera(720, 420, 0);
  const right = F.camera(720, 420, F.orbit(0, -30));
  assert.ok(right.project(0, 41)[0] > before.project(0, 41)[0]);
  assert.ok(right.project(0, 0, 10)[0] < before.project(0, 0, 10)[0]);
});
test('The whole court, basket and shot arcs stay in frame through a complete orbit', () => {
  const geometry = [
    [0, 0, 10],
    [0, -5.45, 0],
    [-3, -1.25, 12.5],
    [3, -1.25, 12.5],
  ];
  for (const x of [-250, 0, 250])
    for (const y of [-52.5, 0, 200, 417.5]) {
      geometry.push([x / 10, y / 10, 0]);
      const shot = F.path({ x, y });
      for (let i = 0; i <= 20; i++) geometry.push(F.position(shot, i / 20));
    }
  for (const [w, h] of [
    [300, 207],
    [719, 418],
    [464, 423],
  ])
    for (const pitch of [12, 22, 31, 45, 72, 84])
      for (let yaw = 0; yaw < 360; yaw += 5) {
        const camera = F.camera(w, h, { yaw, pitch });
        for (const pt of geometry) {
          const [x, y, k] = camera.project(...pt);
          assert.ok(x > 0 && x < w && y > 0 && y < h && k > 0);
        }
      }
});
