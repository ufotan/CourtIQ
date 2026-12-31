'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const C = require('../dist/js/context');
const { seasonData, historyFrom, runWindow } = require('./backtest');
function generate() {
  const games = JSON.parse(gunzipSync(fs.readFileSync(path.join(__dirname, '../data/rotations.json.gz'))));
  const rows = [];
  let snapshot;
  const { seasons } = historyFrom(2018, 2026);
  for (const [year, s] of seasons) {
    const history = {};
    const { reports, boxes } = seasonData(year);
    for (const { game: g, loss, f, target } of s.rows) {
      const { extra } = C.signals(g, history, loss ? reports[g.id] : null);
      rows.push({ year, id: g.id, date: g.date, target, f: [...f, ...extra] });
      C.record(history, g, games[g.id], boxes[g.id]);
    }
    snapshot = history;
  }
  const { predictions } = runWindow(2022);
  const odds = new Map(predictions.map((r) => [r.id, r.p]));
  for (const row of rows) if (row.year >= 2025) row.baseline = odds.get(row.id);
  return { rows, snapshot, initial: seasons.get(2026).initial };
}
if (require.main === module) process.stdout.write(JSON.stringify(generate()));
module.exports = generate;
