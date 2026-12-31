globalThis.CourtTeams = (() => {
  const { teams, teamStats } = COURT_DATA;
  const { metric, format, METRICS } = CourtStats;
  const { esc, select, logo, seasonLabel } = CourtViews;
  const groups = {
    Overview: ['off', 'def', 'net', 'pts', 'allowed', 'pace'],
    Shooting: ['efg', 'three', 'ft', 'ts', 'tpm', 'tpa'],
    Possession: ['reb', 'oreb', 'ast', 'tov', 'stl', 'blk'],
  };
  const more = { allowed: ['Points allowed', -1], pace: ['Pace', 1], oreb: ['Offensive rebounds', 1] };
  const value = (team, k) => (k === 'pace' ? team.pace : more[k] ? team[k] / team.gp : metric(team, k));
  const print = (n, k) => (more[k] ? n.toFixed(1) : format(Math.abs(n) < 0.05 ? 0 : n, k));
  const options = Object.entries(teams).sort((a, b) => a[1].localeCompare(b[1]));
  let key,
    selected,
    group = 'Overview';
  function row(stats, k) {
    const label = more[k]?.[0] || METRICS[k][0];
    const direction = more[k]?.[1] || METRICS[k][3] || 1;
    const all = Object.values(stats).map((t) => value(t, k));
    const avg = all.reduce((a, b) => a + b, 0) / all.length;
    const amounts = selected.map((t) => value(stats[t], k));
    const side = (i) => {
      const n = amounts[i],
        number = print(n, k);
      const ranking =
        1 + all.filter((v) => Math.round(v * 10) * direction > Math.round(n * 10) * direction).length;
      return `<div class="team-result side-${i}"><b>${number}</b><span title="Rank among 30 teams">#${ranking}</span><div class="track"><div class="fill" style="width:${(100 * (31 - ranking)) / 30}%"></div></div></div>`;
    };
    return `<div class="team-row">${side(0)}<span>${esc(label)}<small>Avg ${print(avg, k)}</small></span>${side(1)}</div>`;
  }
  function mount({ year, matchTeams, pair }) {
    const initial = matchTeams || pair.map((p) => p.team);
    const identity = [year, ...(matchTeams || pair.map((p) => p.id))].join('/');
    if (key !== identity) {
      selected = initial.slice();
      key = identity;
    }
    const same = selected[0] === selected[1];
    const stats = teamStats[year];
    const el = document.querySelector('#team-compare');
    const card = (t, i) => {
      const rec = stats[t];
      const form = [...rec.form].map((c) => `<i class="${c === 'W' ? 'won' : 'lost'}">${c}</i>`).join('');
      const picker = select(
        'club-' + i,
        i ? 'Second team' : 'First team',
        Object.fromEntries(options),
        t,
        '',
        'compact',
      ).replace('<label class=', '<label data-club="' + esc(teams[t].split(' ').at(-1)) + '" class=');
      return `<div class="team-card side-${i}">${logo(t)}<div>${matchTeams ? `<h3>${esc(teams[t])}</h3>` : picker}
      <div><b>${rec.w}–${rec.l}</b><span class="form-dots" title="Last five, newest on the right">${form}</span></div></div></div>`;
    };
    el.innerHTML = `<section class="panel team-panel"><div class="team-header"><div><h2>Team comparison</h2><span>${seasonLabel(year)} · ${year === '2026' ? 'Through Dec 29, 2026' : 'Regular season'}</span></div>
    <div role="group" aria-label="Team stats" class="segmented">${Object.keys(groups)
      .map((g) => `<button data-team-group="${g}" aria-pressed="${group === g}">${g}</button>`)
      .join('')}</div></div>
    <div class="team-cards">${selected.map(card).join('')}</div>
    ${same ? '<p class="same-team">Both players represent the same team. Choose a different team above to compare.</p>' : groups[group].map((k) => row(stats, k)).join('')}
    <div class="team-note"><span>Bars show rank among 30 teams. Avg is the mean across teams. Lower is better for defensive rating, points allowed and turnovers. Pace ranks fastest first.</span>
    ${!matchTeams && selected.some((t, i) => t !== initial[i]) ? '<button class="text-btn" data-team-reset>Use players’ teams</button>' : ''}</div></section>`;
    const refresh = (selector) => {
      mount({ year, matchTeams, pair });
      el.querySelector(selector)?.focus({ preventScroll: true });
    };
    el.onchange = (e) => {
      if (!/^club-[01]$/.test(e.target.id)) return;
      selected[+e.target.id.at(-1)] = e.target.value;
      refresh('#' + e.target.id);
    };
    el.onclick = (e) => {
      const btn = e.target.closest('[data-team-group]');
      if (btn) {
        group = btn.dataset.teamGroup;
        refresh('[aria-pressed="true"]');
      }
      if (e.target.closest('[data-team-reset]')) {
        selected = initial.slice();
        refresh('#club-0');
      }
    };
  }
  return { mount };
})();
