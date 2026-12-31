/* Normalize NBA Stats data into a shared, validated schema for online and local use. */
(function (root) {
  'use strict';
  const source = 'https://raw.githubusercontent.com/sportsdataverse/hoopR-nba-stats-data/main/nba_stats/';
  const urls = {
    schedule: 'nba_stats_schedule_master.parquet',
    starts: 'player_boxscores/parquet/player_boxscores_2027.parquet',
    teamLogs: 'team_game_logs/parquet/team_game_logs_2027.parquet',
    logs: 'player_game_logs/parquet/player_game_logs_2027.parquet',
    roster: 'rosters/parquet/rosters_2027.parquet',
    injuries: 'injury_report/parquet/injury_report_2027.parquet',
  };
  const statuses = ['Out', 'Questionable', 'Doubtful', 'Probable', 'Available'];
  const knownGame = (id) => /^00226\d{5}$/.test(id);
  function parseSchedule(rows, ids) {
    const codes = new Set(Object.values(ids)),
      seen = new Set();
    const games = rows
      .filter((r) => knownGame(r.game_id))
      .map((r) => {
        const home = r.home_team_tricode,
          away = r.away_team_tricode;
        const id = r.game_id,
          date = r.game_date_est.slice(0, 10),
          time = r.game_date_time_utc;
        if (
          !codes.has(away) ||
          !codes.has(home) ||
          home === away ||
          seen.has(id) ||
          !/^202[67]-\d\d-\d\d$/.test(date) ||
          !Number.isFinite(Date.parse(time))
        )
          throw Error('Unexpected game');
        seen.add(id);
        const final = Number(r.game_status) === 3;
        const hs = Number(r.home_team_score),
          as = Number(r.away_team_score);
        if (
          final &&
          (!Number.isSafeInteger(hs) || !Number.isSafeInteger(as) || hs <= 0 || as <= 0 || as === hs)
        )
          throw Error('Incomplete final score');
        return {
          id,
          date,
          time,
          home,
          away,
          venue: r.arena_name || '',
          neutral: !!r.is_neutral,
          ...(final ? { hs, as } : {}),
          ...(/postponed|ppd/i.test(r.game_status_text) ? { postponed: true } : {}),
          ...(/tbd/i.test(r.game_status_text) ? { tbd: true } : {}),
        };
      })
      .sort((a, b) => a.time.localeCompare(b.time) || a.id.localeCompare(b.id));
    if (
      games.length !== 1230 ||
      [...codes].some((code) => games.filter((g) => g.home === code || g.away === code).length !== 82)
    )
      throw Error('Incomplete schedule');
    return games;
  }
  function parseRoster(rows, ids) {
    const roster = {};
    for (const row of rows) {
      const id = Number(row.player_id),
        team = ids[Number(row.team_id)];
      if (team && Number.isSafeInteger(id)) roster[id] = team;
    }
    if (new Set(Object.values(roster)).size !== 30 || Object.keys(roster).length < 400)
      throw Error('Incomplete roster');
    return roster;
  }
  function parseInjuries(rows, ids, from) {
    const reports = {};
    for (const r of rows) {
      const game = r.game_id,
        team = ids[Number(r.team_id)];
      if (!knownGame(game) || !team || !(r.report_datetime instanceof Date)) continue;
      const at = r.report_datetime.toISOString().slice(0, 16);
      if (at.slice(0, 10) < from) continue;
      const sides = (reports[game] ??= {});
      if (!sides[team] || sides[team].at < at) sides[team] = { at, submitted: false, entries: [] };
      const line = sides[team];
      if (at !== line.at || !r.current_status || !r.report_player_name) continue;
      const name = r.report_player_name.split(', ').reverse().join(' ');
      const status = r.current_status;
      if (!statuses.includes(status)) continue;
      const reason = (r.reason || '').replace(/^Injury\/Illness\s*-\s*/, '').trim();
      const id = Number(r.person_id) || null;
      line.submitted = true;
      if (!line.entries.some((p) => p.name === name)) line.entries.push({ id, name, status, reason });
    }
    return reports;
  }
  function mergeReports(previous, fresh) {
    const all = { ...previous };
    for (const [id, sides] of Object.entries(fresh)) {
      for (const [team, line] of Object.entries(sides)) {
        if (line.at > (all[id]?.[team]?.at || '')) all[id] = { ...all[id], [team]: line };
      }
    }
    return all;
  }
  async function download(kind) {
    const res = await fetch(source + urls[kind], {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(14000),
    });
    if (!res.ok) throw Error('Feed unavailable');
    const file = await res.arrayBuffer();
    if (file.byteLength > 12_000_000) throw Error('Oversized feed');
    return root.CourtRead(file, kind);
  }
  // Read independent feeds before committing a consistent snapshot. A failed update
  // retains the last known source and cannot erase a different source's progress.
  async function refresh(previous, codes, from, seasonPlayers, read = download) {
    const updates = await Promise.allSettled([
      read('schedule').then((rows) => {
        const fresh = parseSchedule(rows, codes);
        const finals = new Set(fresh.filter((g) => g.hs != null).map((g) => g.id));
        if (previous.games.some((g) => g.hs != null && !finals.has(g.id))) throw Error('Older results');
        return fresh;
      }),
      read('injuries').then((rows) => {
        const parsed = parseInjuries(rows, codes, from);
        if (!Object.keys(parsed).length) throw Error('No reports');
        return mergeReports(previous.reports, parsed);
      }),
      read('roster').then((rows) => {
        const next = parseRoster(rows, codes);
        if (Object.values(codes).some((t) => !seasonPlayers.some((p) => next[p.id] === t)))
          throw Error('Roster incomplete');
        return next;
      }),
    ]);
    return {
      games: updates[0].value ?? previous.games,
      reports: updates[1].value ?? previous.reports,
      roster: updates[2].value ?? previous.roster,
      checked: updates[0].status === 'fulfilled',
      count: updates.filter((r) => r.status === 'fulfilled').length,
    };
  }
  const api = {
    refresh,
    parseSchedule,
    parseRoster,
    parseInjuries,
    mergeReports,
    download,
    urls,
    source,
    statuses,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CourtFeed = api;
})(globalThis);
