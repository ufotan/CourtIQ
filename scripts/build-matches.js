// Generate the bundled local snapshot from the three source Parquet files.
const fs = require('node:fs'),
  path = require('node:path');
const Feed = require('../dist/js/feed.js');
require('../dist/js/read-feed.js');
const teams = require('../data/teams.json');
const codes = Object.fromEntries(Object.entries(teams).map(([code, { id }]) => [id, code]));
async function load(file, kind) {
  const b = fs.readFileSync(path.join(process.argv[2], file + '.parquet'));
  return CourtRead(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), kind);
}
(async () => {
  const games = Feed.parseSchedule(await load('schedule_master', 'schedule'), codes);
  const roster = Feed.parseRoster(await load('rosters', 'roster'), codes);
  const reports = Feed.parseInjuries(await load('inj', 'injuries'), codes, '2026-12-30');
  // Optional text from the NBA's 11:15 ET report of Dec 30, 2026.
  if (process.argv[3]) {
    const pdf = fs.readFileSync(process.argv[3], 'utf8').replace(/\s+/g, ' ');
    if (!pdf.includes('12/30/26 11:15 AM')) throw Error('Wrong report edition');
    const sides = games.filter((g) => g.date === '2026-12-30').flatMap((g) => Object.entries(reports[g.id]));
    if (sides.length !== 12 || sides.flatMap(([, s]) => s.entries).length !== 42)
      throw Error('Unexpected coverage');
    for (const [team, report] of sides) {
      if (!report.submitted && !pdf.includes(teams[team].name + ' NOT YET SUBMITTED')) throw Error(team);
      for (const { name, status } of report.entries) {
        if (!pdf.includes(name.split(' ').slice(1).join(' ') + ', ' + name.split(' ')[0] + ' ' + status))
          throw Error(name);
      }
      report.at = '2026-12-30T11:15';
    }
  }
  const result = { codes, games, roster, reports };
  console.log(
    games.length,
    games.filter((g) => g.hs).length,
    Object.keys(roster).length,
    Object.keys(reports).length,
  );
  fs.writeFileSync(
    path.resolve(__dirname, '../dist/js/match-data.js'),
    `// Generated from hoopR NBA Stats, CC BY 4.0\nglobalThis.COURT_MATCHES=${JSON.stringify(result)};\n`,
  );
})().catch((e) => {
  console.error(e.message, e.stack?.slice(0, 400));
  process.exitCode = 1;
});
