// Keep the production optimizer and probability scoring identical across training windows.
'use strict';
const F = require('../dist/js/forecast');
function train(rows) {
  const b = Array(rows[0].f.length).fill(0);
  // Full-batch gradient ascent on the L2-regularized logistic likelihood.
  for (let i = 0; i < 1000; i++) {
    const grad = b.map((v) => -4 * v);
    for (const { target, f } of rows) {
      const residual = target - F.predict(f, b);
      for (let j = 0; j < grad.length; j++) grad[j] += residual * f[j];
    }
    for (let j = 0; j < b.length; j++) b[j] += (0.8 * grad[j]) / rows.length;
  }
  return b.map((v) => +v.toFixed(8));
}
function predictRows(rows, coefficients) {
  return rows.map(({ game, target, f, year }) => ({
    id: game?.id,
    date: game?.date,
    year,
    target,
    p: F.predict(f, coefficients),
  }));
}
function evaluate(predictions) {
  let right = 0,
    home = 0,
    brier = 0,
    logLoss = 0;
  const bands = Array.from({ length: 5 }, () => ({ games: 0, right: 0, p: 0 }));
  for (const { p, target } of predictions) {
    if (!(p > 0 && p < 1) || (target !== 0 && target !== 1))
      throw Error('Invalid forecast or missing outcome');
    const hit = p >= 0.5 === Boolean(target);
    if (hit) right++;
    const confidence = Math.max(p, 1 - p);
    const band = bands[Math.min(4, Math.floor(confidence * 10) - 5)];
    band.games++;
    band.p += confidence;
    band.right += Number(hit);
    logLoss -= Math.log(target ? p : 1 - p);
    home += target;
    brier += (p - target) ** 2;
  }
  const games = predictions.length;
  return {
    games,
    right,
    home,
    brier: +(brier / games).toFixed(5),
    logLoss: +(logLoss / games).toFixed(5),
    bands: bands.map((b) => ({ ...b, p: b.games ? +(b.p / b.games).toFixed(5) : null })),
  };
}
module.exports = { train, predictRows, evaluate };
