'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../dist/js/forecast');
const Feed = require('../dist/js/feed');
require('../dist/js/model');
require('../dist/js/match-data');
require('../dist/js/seasons');
require('../dist/js/history/2026');
const { games, roster, reports, codes } = globalThis.COURT_MATCHES;
const { initial, coefficients, holdout } = globalThis.COURT_MODEL;
const players = globalThis.COURT_DATA.seasons[2026];
const boxes = F.boxIndex(COURT_GAMES[2026]);
const { teams, rows } = F.replay(games, initial, coefficients, { reports, boxes });
const first = '2026-12-30';
const today = games.filter((g) => g.date === first);
const completed = games.filter((g) => g.hs != null);
const open = rows.filter((r) => r.target === null);
const torId = '0022600472',
  tor = reports[torId].TOR;
const sample = {
  game_id: torId,
  team_id: 1610612761n,
  person_id: 1630567n,
  report_player_name: 'Barnes, Scottie',
  current_status: 'Questionable',
  reason: 'Injury/Illness - Knee',
  report_datetime: new Date('2026-12-30T14:00Z'),
};
const previous = { games, roster, reports };

test('Regular-season schedule has 82 games per team and the same 490 final scores as game logs', () => {
  assert.equal(games.length, 1230);
  assert.equal(new Set(games.map((g) => g.id)).size, 1230);
  assert.equal(completed.length, 490);
  assert.equal(open.length, 740);
  assert.equal(today.length, 6);
  const history = new Map(COURT_GAMES[2026].schedule.map((row) => [row[0], row]));
  for (const g of completed) {
    const [, date, home, away, hs, as, neutral] = history.get(g.id);
    assert.equal(date, g.date);
    if (!neutral) assert.equal(g.home, home);
    assert.deepEqual({ [home]: hs, [away]: as }, { [g.home]: g.hs, [g.away]: g.as });
  }
  for (const t of Object.values(codes)) {
    assert.equal(games.filter((g) => [g.home, g.away].includes(t)).length, 82);
    assert.ok(players.filter((p) => roster[p.id] === t).length >= 10);
  }
});
test('All upcoming matchups have two complementary probabilities and valid codes', () => {
  for (const row of open) {
    assert.ok(row.game.date >= first);
    assert.ok(teams[row.game.home] && teams[row.game.away]);
    assert.notEqual(row.game.home, row.game.away);
    assert.ok(row.home > 0 && row.away > 0);
    assert.equal(row.home + row.away, 100);
    assert.ok(row.f.every(Number.isFinite));
  }
  const r = open.find((r) => r.game.id === torId);
  assert.deepEqual([r.game.away, r.away, r.game.home, r.home], ['WAS', 30, 'TOR', 70]);
  assert.equal(r.game.time, '2026-12-31T00:30:00Z');
  assert.deepEqual([teams.TOR.w, teams.TOR.l, teams.WAS.w, teams.WAS.l], [13, 19, 12, 21]);
});
test('Future games only affect the rest schedule, never form, wins or ratings', () => {
  const past = F.replay(completed, initial).teams;
  for (const [t, { previous, ...rest }] of Object.entries(teams)) {
    const { previous: lastDate, ...prior } = past[t];
    assert.deepEqual(rest, prior);
    assert.ok(previous > lastDate);
  }
  const match = { id: 'x', home: 'A', away: 'B', date: first };
  const next = { id: 'y', home: 'C', away: 'A', date: '2026-12-31' };
  const replay = (g) => F.replay([next, g], {}, coefficients).rows;
  assert.equal(replay(match)[1].aB2b, true);
  assert.equal(replay({ ...match, postponed: true })[1].aB2b, false);
  assert.equal(replay(match)[1].hB2b, false);
});
test('Pregame features use prior results only, and evenly matched teams are 50/50 at neutral venues', () => {
  const game = { id: '1', home: 'A', away: 'B', date: first };
  const row = (g) => F.replay([{ ...game, ...g }], {}, coefficients).rows[0];
  const won = row({ hs: 121, as: 85 }),
    lost = row({ hs: 84, as: 123 });
  assert.equal(won.home, lost.home);
  assert.deepEqual(won.f, lost.f);
  assert.deepEqual(won.before[1].recent, []);
  assert.equal(won.before[1].w, 0);
  assert.equal(row({ neutral: true }).home, 50);
  assert.ok(won.home > 50);
  assert.deepEqual([holdout.season, holdout.games, holdout.right, holdout.brier], [2025, 1230, 850, 0.19969]);
  assert.deepEqual([COURT_MODEL.baseline.right, COURT_MODEL.baseline.brier], [840, 0.2045]);
  assert.equal(
    holdout.bands.reduce((n, b) => n + b.right, 0),
    holdout.right,
  );
  assert.equal(
    holdout.bands.reduce((n, b) => n + b.games, 0),
    holdout.games,
  );
});
test('December 30 reports cover 42 entries across nine submitted teams and three pending teams', () => {
  const sides = today.flatMap((g) => Object.entries(reports[g.id]));
  assert.equal(sides.length, 12);
  assert.equal(sides.flatMap(([, s]) => s.entries).length, 42);
  assert.deepEqual(
    sides
      .filter(([, s]) => !s.submitted)
      .map(([team]) => team)
      .sort(),
    ['CHI', 'HOU', 'PHI'],
  );
  assert.equal(tor.at, '2026-12-30T11:15');
  assert.equal(tor.entries.find((e) => e.id === 1630567).status, 'Out');
  assert.equal(tor.entries.find((e) => e.id === 1630193).status, 'Questionable');
  assert.equal(reports['0022600476'].GSW.entries.find((e) => e.id === 201939).status, 'Out');
  for (const g of today) {
    for (const [team, line] of Object.entries(reports[g.id])) {
      assert.ok([g.home, g.away].includes(team));
      for (const entry of line.entries) assert.ok(Feed.statuses.includes(entry.status));
    }
  }
});
test('Updates are game and team specific, deduplicate players and preserve newer reports', () => {
  const earlier = { ...sample, current_status: 'Out', report_datetime: new Date('2026-12-30T10:00Z') };
  const old = Feed.parseInjuries([earlier], codes, first);
  assert.deepEqual(Feed.mergeReports(reports, old), reports);
  const fresh = Feed.parseInjuries(
    [
      sample,
      sample,
      earlier,
      { ...sample, game_id: '0022600808', current_status: null, report_player_name: null },
    ],
    codes,
    first,
  );
  const merged = Feed.mergeReports(reports, fresh);
  assert.equal(merged[torId].TOR.at, '2026-12-30T14:00');
  assert.deepEqual(merged[torId].TOR.entries, [
    { id: 1630567, name: 'Scottie Barnes', status: 'Questionable', reason: 'Knee' },
  ]);
  assert.equal(merged[torId].WAS, reports[torId].WAS);
  assert.equal(merged['0022600808'].TOR.submitted, false);
  assert.equal(tor.at, '2026-12-30T11:15');
});
test('Offline fallback preserves every source and a partial failure still updates injuries', async () => {
  const offline = await Feed.refresh(previous, codes, first, players, async () => {
    throw Error('offline');
  });
  assert.deepEqual(offline, { ...previous, count: 0, checked: false });
  const partial = await Feed.refresh(previous, codes, first, players, async (kind) =>
    kind === 'injuries' ? [sample] : [],
  );
  assert.equal(partial.games, games);
  assert.equal(partial.roster, roster);
  assert.equal(partial.count, 1);
  assert.equal(partial.checked, false);
  assert.equal(partial.reports[torId].TOR.at, '2026-12-30T14:00');
});
test('Only consume a full schedule that retains all prior final scores', async () => {
  const raw = games.map((g) => ({
    game_id: g.id,
    home_team_tricode: g.home,
    away_team_tricode: g.away,
    game_date_est: g.date,
    game_date_time_utc: g.time,
    game_status: g.hs != null ? 3 : 1,
    home_team_score: g.hs,
    away_team_score: g.as,
    arena_name: g.venue,
    is_neutral: g.neutral,
  }));
  const refresh = () =>
    Feed.refresh(previous, codes, first, players, async (kind) => (kind === 'schedule' ? raw : []));
  assert.equal((await refresh()).checked, true);
  raw[0].game_status = 1;
  assert.equal((await refresh()).checked, false);
  raw[0].game_status = 3;
  raw[1].game_id = raw[0].game_id;
  assert.throws(() => Feed.parseSchedule(raw, codes), /Unexpected game/);
});
test('Pregame absences change forecasts only with both reports and prior production', () => {
  const g = today[0],
    r = rows.find((r) => r.game.id === g.id);
  assert.deepEqual([r.game.home, r.home, r.baseHome], ['DET', 77, 82]);
  const def = reports[g.id];
  function forecast(away, home, playerLogs = boxes) {
    return F.replay([...completed, g], initial, coefficients, {
      reports: { [g.id]: { [g.away]: away, [g.home]: home } },
      boxes: playerLogs,
    }).rows.at(-1);
  }
  const valid = def[g.away];
  for (const invalid of [
    undefined,
    { submitted: false },
    { ...def[g.home], at: '2026-12-30T19:00' },
    { ...def[g.home], at: '2026-12-30T22:00' },
  ]) {
    const row = forecast(valid, invalid);
    assert.equal(row.home, r.baseHome);
    assert.equal(row.loss, null);
  }
  assert.equal(forecast(valid, def[g.home], {}).home, r.baseHome);
  const withFuture = forecast(valid, def[g.home], { ...boxes, [g.id]: { DET: { 1: 50000 } } });
  assert.equal(withFuture.home, r.home);
});
test('Long absences, missing IDs and repeated player rows do not inflate penalties', () => {
  const history = [{ 1: 10 }, { 1: 20 }, {}, {}, {}, {}];
  const entry = { id: 1, status: 'Out' };
  assert.equal(F.missing({ entries: [entry, entry, { id: 2, status: 'Out' }] }, history), 5);
  assert.equal(F.missing({ entries: [{ ...entry, status: 'Available' }] }, history), 0);
  assert.equal(F.missing({ entries: [{ ...entry, status: 'Questionable' }] }, history), 2.25);
});
test('The injury training set identifies both teams before tip-off in 4845 games', () => {
  const archive = require('../data/pregame-reports.json');
  const fitted = Object.keys(archive).filter((id) => /^0022[2-5]/.test(id));
  assert.equal(fitted.filter((id) => Object.keys(archive[id]).length === 2).length, 4845);
});
