// Historical fixtures are kept out of the browser. Use the same pregame feature
// generation and rating updates during training and in the deployed app.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const F = require('../dist/js/forecast');
const reports = require('../data/pregame-reports.json');
const early = JSON.parse(gunzipSync(fs.readFileSync(path.join(__dirname, '../data/earlier-games.json.gz'))));
const cache = new Map();
function seasonData(year) {
  if (cache.has(year)) return cache.get(year);
  if (year >= 2022) require(`../dist/js/history/${year}.js`);
  const history = year < 2022 ? early[year] : globalThis.COURT_GAMES[year];
  const games = history.schedule.map(([id, date, home, away, hs, as, neutral]) => ({
    id,
    date,
    home,
    away,
    hs,
    as,
    neutral,
  }));
  if (year === 2026) {
    // Match the exact home/away order and venue flags in the deployed fixture feed.
    require('../dist/js/match-data');
    const live = new Map(globalThis.COURT_MATCHES.games.map((g) => [g.id, g]));
    for (const [i, g] of games.entries()) {
      const fixture = live.get(g.id);
      const scores = { [g.home]: g.hs, [g.away]: g.as };
      if (
        fixture?.date !== g.date ||
        scores[fixture.home] !== fixture.hs ||
        scores[fixture.away] !== fixture.as
      )
        throw Error('Archive and live schedule disagree: ' + g.id);
      games[i] = fixture;
    }
  }
  const boxes = F.boxIndex(history);
  const seen = new Set();
  for (const g of games) {
    if (!Number.isFinite(g.hs) || !Number.isFinite(g.as) || g.hs === g.as) throw Error('No winner: ' + g.id);
    for (const team of [g.home, g.away]) {
      const key = team + g.date;
      if (seen.has(key)) throw Error('Duplicate team date: ' + key);
      seen.add(key);
      if (year >= 2018 && !boxes[g.id]?.[team]) throw Error('Incomplete logs: ' + g.id);
    }
  }
  const entry = { games, boxes, reports };
  cache.set(year, entry);
  return entry;
}
function historyFrom(first, last) {
  let initial = {};
  const seasons = new Map();
  for (let year = first; year <= last; year++) {
    const data = seasonData(year);
    const { teams, rows } = F.replay(data.games, initial, null, data);
    for (const r of rows) r.year = year;
    seasons.set(year, { rows, initial });
    initial = F.carry(teams);
  }
  return { seasons, initial };
}
const { train, predictRows, evaluate } = require('./fit');
// Score disagreements and uncertainty on the exact same fixtures. Draw whole
// Monday–Sunday blocks, paired across models, to preserve within-week variation.
function paired(reference, alternative, repetitions = 10000) {
  if (!reference.length || reference.length !== alternative.length) throw Error('Mismatched predictions');
  const blocks = new Map();
  let gains = 0,
    losses = 0;
  for (let i = 0; i < reference.length; i++) {
    const a = reference[i],
      b = alternative[i];
    if (a.id !== b.id || a.date !== b.date || a.target !== b.target) throw Error('Unpaired fixture');
    const week = Math.floor((Date.parse(a.date) / 86400000 + 3) / 7);
    const block = blocks.get(week) ?? { games: 0, hits: 0, square: 0 };
    const hit = (r) => Number(r.p >= 0.5 === Boolean(r.target));
    const delta = hit(b) - hit(a);
    if (delta === 1) gains++;
    if (delta === -1) losses++;
    block.games++;
    block.hits += delta;
    block.square += (b.p - b.target) ** 2 - (a.p - a.target) ** 2;
    blocks.set(week, block);
  }
  const weeks = [...blocks.values()];
  const hits = [],
    briers = [];
  let seed = 731;
  for (let i = 0; i < repetitions; i++) {
    let n = 0,
      h = 0,
      s = 0;
    for (let j = 0; j < weeks.length; j++) {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      const w = weeks[Math.floor((seed / 4294967296) * weeks.length)];
      n += w.games;
      h += w.hits;
      s += w.square;
    }
    hits.push((h * 100) / n);
    briers.push(s / n);
  }
  function interval(vals, precision) {
    vals.sort((a, b) => a - b);
    return [0.025, 0.975].map((q) => +vals[Math.floor(q * vals.length)].toFixed(precision));
  }
  return {
    gains,
    losses,
    weeks: weeks.length,
    accuracyPoints: interval(hits, 3),
    brier: interval(briers, 6),
  };
}
function score(predictions) {
  const { games, right, brier, logLoss } = evaluate(predictions);
  return { games, right, brier, logLoss };
}
// The year in the game log is the starting year of the NBA season. Refit on
// completed seasons only, then freeze coefficients for the next season.
function runWindow(start, tests = [2025, 2026]) {
  const { seasons } = historyFrom(start, tests.at(-1));
  const training = [],
    predictions = [],
    results = {};
  for (const [year, season] of seasons) {
    if (tests.includes(year)) {
      if (!training.length || training.at(-1).year >= year) throw Error('Training cutoff');
      const coefficients = train(training);
      if (start === 2022 && year === 2026) {
        require('../dist/js/model.js');
        const model = globalThis.COURT_MODEL;
        const assert = require('node:assert/strict');
        assert.deepEqual(coefficients, model.coefficients);
        assert.deepEqual(season.initial, model.initial);
      }
      const current = predictRows(season.rows, coefficients);
      predictions.push(...current);
      results[year] = { trainingGames: training.length, ...score(current) };
    }
    training.push(...season.rows);
  }
  return { start, results, total: score(predictions), predictions };
}
function compare() {
  const table = [];
  let reference;
  for (const first of [2022, 2018, 2014, 2006, 1996]) {
    const { predictions, ...record } = runWindow(first);
    if (reference) record.delta = paired(reference, predictions);
    else reference = predictions;
    table.push(record);
    console.log(first, JSON.stringify(record));
  }
  const file = path.join(__dirname, '../dist/js/backtest-results.js');
  fs.writeFileSync(
    file,
    '// Generated by scripts/backtest.js. Historical evaluation only.\n' +
      'globalThis.COURT_BACKTEST = ' +
      JSON.stringify(table) +
      ';\n',
  );
}
if (require.main === module) compare();
module.exports = { seasonData, historyFrom, paired, runWindow };
