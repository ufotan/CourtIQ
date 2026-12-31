// Update the frozen state with verified post-snapshot starts. Never use a final box
// to forecast that game. Hide experimental estimates if either side has gaps.
globalThis.CourtLab = (() => {
  'use strict';
  const C = CourtContext,
    F = CourtForecast,
    lab = COURT_LAB;
  const { esc, portrait, select } = CourtViews;
  const names = { baseline: 'Standard', linear: 'Full context', boosted: 'XGBoost', blend: 'Ensemble' };
  const archive = new Map(COURT_MATCHES.games.filter((g) => g.hs != null).map((g) => [g.id, g]));
  let updates = {},
    chosen = 'baseline';
  function extend(starts, logs) {
    const next = {};
    const cols = ['fgm', 'fga', 'fg3m', 'fg3a', 'fta', 'oreb', 'dreb', 'tov', 'pts'];
    for (const r of logs) {
      if (
        archive.has(r.game_id) ||
        !/^00226\d{5}$/.test(r.game_id) ||
        !Object.hasOwn(COURT_DATA.teams, r.team_abbreviation)
      )
        continue;
      const values = cols.map((k) => Number(r[k]));
      if (values.every((v) => Number.isFinite(v) && v >= 0))
        (next[r.game_id] ??= {})[r.team_abbreviation] = [...values, []];
    }
    for (const r of starts) {
      const rows = next[r.game_id]?.[r.team_tricode]?.[9];
      if (!rows || !r.minutes) continue;
      const [m, s] = r.minutes.split(':').map(Number);
      if (!Number.isFinite(m + s) || m + s / 60 > 100) continue;
      rows.push([
        Number(r.person_id),
        Math.round(10 * (m + s / 60)),
        Number(['F', 'G', 'C'].includes(r.position)),
      ]);
    }
    updates = { ...updates, ...next };
  }
  function prepare(games, boxes, reports, roster) {
    const unavailable = new Set();
    const state = structuredClone(lab.snapshot);
    const byId = new Map(games.map((g) => [g.id, g]));
    for (const [id, old] of archive) {
      const g = byId.get(id);
      if (!g || ['hs', 'as', 'date', 'home', 'away', 'neutral'].some((k) => old[k] !== g[k])) return null;
    }
    const rows = F.replay(games, lab.initial, null, { boxes, reports }).rows;
    const inputs = new Map();
    for (const { game: g, f, loss, target } of rows) {
      if (archive.has(g.id) || g.postponed) continue;
      const teams = [g.away, g.home];
      if (target !== null) {
        const source = updates[g.id];
        if (
          teams.every(
            (t) =>
              boxes[g.id]?.[t] &&
              source?.[t]?.[8] === (t === g.home ? g.hs : g.as) &&
              source[t][9].filter((r) => r[2]).length === 5,
          )
        ) {
          C.record(state, g, source, boxes[g.id]);
        } else teams.forEach((t) => unavailable.add(t));
      } else {
        if (teams.every((t) => !unavailable.has(t))) {
          const history = Object.fromEntries(
            teams.map((t) => [t, { recent: state[t].recent.slice(), past: state[t].past.slice() }]),
          );
          inputs.set(g.id, { history, f, report: loss ? reports[g.id] : null });
        }
        for (const t of teams) {
          state[t].past.push(g);
          if (state[t].past.length > 6) state[t].past.shift();
        }
      }
    }
    return (g, row, injuries) => {
      const input = inputs.get(g.id);
      if (!input) return null;
      const { history, report } = input;
      const { extra, sides } = C.signals(g, history, injuries ? report : null, roster);
      const f = input.f.slice(),
        standard = row.f.slice();
      if (!injuries) f[5] = standard[5] = 0;
      const baseline = F.predict(standard, COURT_MODEL.coefficients);
      const values = { baseline, ...C.estimate(lab.model, [...f, ...extra], baseline) };
      return { sides, usedReports: !!(injuries && report), values, home: Math.round(100 * values[chosen]) };
    };
  }
  function panel(g, prediction, league) {
    if (g.hs != null || g.postponed) return '';
    if (!prediction)
      return '<p class="board-note">Other models need complete recent team logs and starting lineups. Showing the standard estimate.</p>';
    const { sides, values } = prediction;
    const teams = [g.away, g.home];
    const choices = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, name]));
    const columns = sides
      .map(({ lineup, load }, i) => {
        const team = teams[i];
        const people = lineup.five
          .map(({ id, status }) => {
            const p = league.byId.get(+id);
            return p
              ? `<li>${portrait(p)}${esc(p.name)} ${status && status !== 'Available' ? '<small>' + esc(status) + '</small>' : ''}</li>`
              : '<li>Player unavailable</li>';
          })
          .join('');
        return `<section><h3>${team} · Projected five</h3><span>${load.rest} rest day${load.rest === 1 ? '' : 's'} · ${load.in6} games in 6 days · ${load.km == null ? 'Travel unknown' : Math.round(load.km).toLocaleString('en-US') + ' km'}</span><ul>${people}</ul></section>`;
      })
      .join('');
    return `<section class="panel lab"><div class="lab-line"><label for="lab-model">Preview model</label>${select('lab-model', 'Preview model', choices, chosen, '', 'compact')}<button class="text-btn" data-board="backtest">Test results</button></div>
    <details><summary>Projected lineups &amp; model comparison</summary>
    <div class="lab-odds">${Object.entries(names)
      .map(([k, n]) => {
        const home = Math.round(100 * values[k]);
        return `<div class="${k === chosen ? 'active' : ''}">${n}<strong><span class="blue">${g.away} ${100 - home}%</span> <span class="orange">${g.home} ${home}%</span></strong></div>`;
      })
      .join('')}</div>
    <div class="lab-sides">${columns}</div>
    <p>Estimates use recent starts and minutes. ${prediction.usedReports ? 'The projections include reported availability.' : 'These projections exclude injury reports. Check the latest injury list for absences.'} The five can change before tip-off. Distances approximate travel from the previous scheduled city. Only the standard model appears on the schedule.</p>
    <p>Full context and XGBoost add rotation strength, schedule load and offense against opposing defense. The ensemble averages 50% full context, 25% standard and 25% XGBoost.</p></details></section>`;
  }
  function scores(period) {
    return `<h3>Model comparison</h3><table class="window-results"><thead><tr><th>Model</th><th>Correct</th><th>Accuracy</th><th>Brier</th><th>Log loss</th></tr></thead><tbody>${Object.entries(
      names,
    )
      .map(([key, name]) => {
        const r = lab.results[key][period];
        return `<tr class="${key === 'linear' ? 'deployed' : ''}"><th>${name}</th><td>${r.right.toLocaleString('en-US')}</td><td>${((r.right * 100) / r.games).toFixed(2)}%</td><td>${r.brier.toFixed(5)}</td><td>${r.logLoss.toFixed(5)}</td></tr>`;
      })
      .join(
        '',
      )}</tbody></table><p class="test-takeaway">Across both periods, full context got three more winners right. Its probability error fell in both periods. The estimated 95% interval for the change in accuracy spans −1.18 to +1.53 percentage points. The gain is uncertain.</p>
    <p class="test-note">The three alternatives use more seasons of player data, starting in 2018–19, and add rotation strength, projected starters, travel and matchup statistics. Try them in a match preview.</p><h3>Standard model by training history</h3>`;
  }
  return {
    prepare,
    extend,
    panel,
    scores,
    choose(key) {
      if (Object.hasOwn(names, key)) chosen = key;
    },
    name: () => names[chosen],
  };
})();
