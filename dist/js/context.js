// Shared pregame signals. The only place that reads the current box is record(), after scoring.
(function (root) {
  'use strict';
  const cities = {
    ATL: [33.8, -84.4],
    BOS: [42.4, -71.1],
    BKN: [40.7, -74],
    CHA: [35.2, -80.8],
    CHI: [41.9, -87.7],
    CLE: [41.5, -81.7],
    DAL: [32.8, -96.8],
    DEN: [39.7, -105],
    DET: [42.3, -83],
    GSW: [37.8, -122.4],
    HOU: [29.8, -95.4],
    IND: [39.8, -86.2],
    LAL: [34, -118.3],
    LAC: [34, -118.3],
    MEM: [35.1, -90],
    MIA: [25.8, -80.2],
    MIL: [43, -87.9],
    MIN: [45, -93.3],
    NOP: [30, -90.1],
    NYK: [40.8, -74],
    OKC: [35.5, -97.5],
    ORL: [28.5, -81.4],
    PHI: [40, -75.2],
    PHX: [33.4, -112.1],
    POR: [45.5, -122.7],
    SAC: [38.6, -121.5],
    SAS: [29.4, -98.5],
    TOR: [43.6, -79.4],
    UTA: [40.8, -111.9],
    WAS: [38.9, -77],
  };
  const city = (g) =>
    g.neutral ? null : g.home === 'TOR' && g.id.startsWith('00220') ? [27.95, -82.46] : cities[g.home];
  function distance(a, b) {
    if (!a || !b) return null;
    const r = Math.PI / 180;
    return (
      12742 *
      Math.asin(
        Math.sqrt(
          Math.sin((r * (a[0] - b[0])) / 2) ** 2 +
            Math.cos(r * a[0]) * Math.cos(r * b[0]) * Math.sin((r * (a[1] - b[1])) / 2) ** 2,
        ),
      )
    );
  }
  const weight = { Out: 0, Doubtful: 0.2, Questionable: 0.55, Probable: 0.9, Available: 1 };
  const day = (date) => Date.parse(date) / 86400000;
  const sum = (arr) => arr.reduce((s, v) => s + v, 0);
  function workload(g, past) {
    const now = day(g.date),
      last = past.at(-1);
    const gap = last ? now - day(last.date) : 7;
    const rest = Math.max(0, gap - 1);
    const km = last ? distance(city(last), city(g)) : null;
    const in6 = 1 + past.filter((x) => now - day(x.date) < 6).length;
    const in4 = 1 + past.filter((x) => now - day(x.date) < 4).length;
    return { rest, km, in6, in4, travel: (km ?? 0) / 1000 / Math.max(1, gap) };
  }
  function lineup(team, history, report, roster) {
    const pool = new Map();
    const statuses = new Map(report?.entries.map((e) => [String(e.id), e.status]) || []);
    for (let i = 0; i < history.length; i++) {
      const age = history.length - 1 - i;
      for (const [pid, tenths, starter, value] of history[i].players) {
        if (roster && roster[pid] && roster[pid] !== team) continue;
        const id = String(pid),
          min = tenths / 10;
        const p = pool.get(id) || { id, role: 0, min: 0, value: 0, starts: 0, weight: 0 };
        const w = 0.84 ** age;
        p.min += min;
        p.value += value;
        p.starts += w * starter;
        p.role += w * min;
        p.weight += w;
        pool.set(id, p);
      }
    }
    // Recent absences reduce expected playing time. A prior keeps one short appearance from dominating.
    const players = Array.from(pool.values()).map((p) => {
      const status = statuses.get(p.id);
      const availability = weight[status] ?? 1;
      const mpg = p.role / Math.max(Math.min(history.length, 4) * 0.55, p.weight);
      const rate = (p.value + 120 * 0.18) / (p.min + 120);
      return {
        id: p.id,
        mpg,
        status,
        availability,
        impact: rate * mpg,
        priority: availability * (p.starts * 6 + p.role / 9),
      };
    });
    const active = players.filter((p) => p.availability > 0).sort((a, b) => b.priority - a.priority);
    const strongest = players.map((p) => p.impact * (1 - p.availability));
    const units = active.map((p) => p.impact * p.availability);
    return {
      five: active.slice(0, 5),
      starters: sum(units.slice(0, 5)),
      bench: sum(units.slice(5, 10)),
      lost: sum(strongest),
      star: Math.max(0, ...strongest),
    };
  }
  // Shrink small samples with eight league-like games. Indices follow build_context.py.
  function profile(rows, key) {
    const s = [42, 89, 13, 36, 22, 10, 33, 14, 113].map((x) => 8 * x);
    for (const r of rows) r[key].forEach((x, i) => (s[i] += x));
    const [fg, fga, th, tha, fta, orb, drb, to, pts] = s;
    const poss = fga + 0.44 * fta - orb + to;
    return [
      (100 * pts) / poss,
      (fg + 0.5 * th) / fga,
      tha / fga,
      fta / fga,
      to / poss,
      orb / (8 + rows.length),
    ];
  }
  function side(team, history, g, report, roster) {
    const { recent = [], past = [] } = history[team] || {};
    return {
      lineup: lineup(team, recent, report, roster),
      load: workload(g, past),
      attack: profile(recent, 'scored'),
      defense: profile(recent, 'allowed'),
    };
  }
  function signals(g, history, reports, roster) {
    const [a, h] = [g.away, g.home].map((t) => side(t, history, g, reports?.[t], roster));
    const extra = [
      Math.min(h.load.rest, 3) - Math.min(a.load.rest, 3),
      a.load.travel - h.load.travel,
      a.load.in4 - h.load.in4,
      a.load.in6 - h.load.in6,
      h.lineup.starters - a.lineup.starters,
      h.lineup.bench - a.lineup.bench,
      a.lineup.lost - h.lineup.lost,
      a.lineup.star - h.lineup.star,
    ];
    const centers = [113, 0.54, 0.4, 0.25, 0.13, 10];
    for (const [i, c] of centers.entries()) {
      extra.push(
        h.attack[i] - a.attack[i],
        a.defense[i] - h.defense[i],
        (h.attack[i] - c) * (a.defense[i] - c) - (a.attack[i] - c) * (h.defense[i] - c),
      );
    }
    return { extra, sides: [a, h] };
  }
  function record(history, g, box, production) {
    for (const [team, other] of [
      [g.home, g.away],
      [g.away, g.home],
    ]) {
      const t = (history[team] ??= { past: [], recent: [] });
      const raw = box[team];
      if (raw[8] !== (team === g.home ? g.hs : g.as)) throw Error('Score mismatch ' + g.id);
      t.recent.push({
        scored: raw.slice(0, 9),
        allowed: box[other].slice(0, 9),
        players: raw[9].map(([id, m, s]) => [id, m, s, production[team][id] ?? 0]),
      });
      if (t.recent.length > 24) t.recent.shift();
      t.past.push({ home: g.home, neutral: g.neutral, id: g.id, date: g.date });
      if (t.past.length > 6) t.past.shift();
    }
  }
  const sigmoid = (x) => 1 / (1 + Math.exp(-x));
  function estimate(model, f, baseline) {
    const linear = sigmoid(model.weights.reduce((s, v, i) => s + f[i] * v, model.bias));
    let z = model.initial;
    for (const tree of model.trees) {
      let node = tree;
      while (Array.isArray(node)) node = Math.fround(f[node[0]]) < Math.fround(node[1]) ? node[2] : node[3];
      z += node;
    }
    const boosted = sigmoid(z);
    return { linear, boosted, blend: 0.5 * linear + 0.25 * baseline + 0.25 * boosted };
  }
  const api = { signals, record, workload, lineup, estimate };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CourtContext = api;
})(globalThis);
