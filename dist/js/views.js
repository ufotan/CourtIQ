/* SVG drawing helpers, controls, and player cards. */
globalThis.CourtViews = (() => {
  'use strict';
  const { FACTORS, METRICS, MODES, format, metric } = CourtStats;
  const { teams } = COURT_DATA;
  const icons = {
    medical: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z"/>',
    players:
      '<circle cx="9" cy="8" r="3.5"/><path d="M2 20v-1a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v1M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a5 5 0 0 1 4 5V20"/>',
    filter: '<path d="M3 6h18M6 12h12M9 18h6"/>',
    trend: '<path d="M3 3v18h18M7 15l4-5 4 3 6-8"/>',
    pulse: '<path d="M2 13h5L11 3l4 18 3-10h4"/>',
    court: '<path d="M3 20V4h18v16H3Zm0-5a9 9 0 0 1 18 0M9 20v-7h6v7M10 17h4"/>',
    scatter:
      '<path d="M3 3v18h18"/><g fill="currentColor" stroke="none"><circle cx="8" cy="12" r="2"/><circle cx="11" cy="16" r="2"/><circle cx="14" cy="8" r="2"/><circle cx="18" cy="12" r="2"/><circle cx="20" cy="4" r="2"/></g>',
    image:
      '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M4 18l5-5 3 3 5-6 4 5"/><circle cx="8.5" cy="9" r="1.5"/>',
    pointer: '<path d="m5 3 15 10-7 1 3 6-3 1-3-6-5 5z"/>',
    compare:
      '<rect x="3" y="5" width="7" height="14" rx="1.7"/><rect x="14" y="5" width="7" height="14" rx="1.7"/>',
    trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0ZM7 6H3v1a5 5 0 0 0 5 5m9-6h4v1a5 5 0 0 1-5 5m-4 2v5M8 21h8"/>',
    rank: '<path d="M4 20v-9h5v9m0 0V4h6v16m0 0V8h5v12M2 20h20"/>',
    save: '<path d="M6 4.7A1.7 1.7 0 0 1 7.7 3h8.6A1.7 1.7 0 0 1 18 4.7V21l-6-4-6 4Z"/>',
    saved: '<path fill="currentColor" d="M6 4.7A1.7 1.7 0 0 1 7.7 3h8.6A1.7 1.7 0 0 1 18 4.7V21l-6-4-6 4Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    moon: '<path d="M20.8 13.5A9 9 0 1 1 10.5 3.2a7.5 7.5 0 0 0 10.3 10.3Z"/>',
    help: '<circle cx="12" cy="12" r="9.5"/><path d="M9.4 9a2.65 2.65 0 1 1 4.5 2c-.9.8-1.9 1-1.9 2.4M12 16.8h.01"/>',
    info: '<circle cx="12" cy="12" r="9.3"/><path d="M12 11v5M12 7.6h.01"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7.5 3v4m9-4v4M3 10h18"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    change: '<path d="M3 8h17l-4-4m5 12H4l4 4"/>',
    switch: '<path d="M21 7H7a4 4 0 0 0-4 4M17 3l4 4-4 4M3 17h14a4 4 0 0 0 4-4M7 13l-4 4 4 4"/>',
    sliders:
      '<path d="M3 7h3m4 0h11M3 17h11m4 0h3"/><circle cx="8" cy="7" r="2.4"/><circle cx="16" cy="17" r="2.4"/>',
    bars: '<path d="M4 4v16h17M9 15v-4m5 4V5m5 10V8" stroke-width="2"/>',
    rows: '<path d="M4 5v14m4-2h10M8 7h12M8 12h6" stroke-width="2.2"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M10 9v11"/>',
    radar:
      '<path d="m12 2 10 7-4 12H6L2 9zM12 7l5 4-2 6H9l-2-6zM12 2v5M7 11 2 9m20 0-5 2m-2 6 3 4M6 21l3-4"/>',
    download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4"/>',
    search: '<circle cx="10.5" cy="10.5" r="7.4"/><path d="m16 16 5 5"/>',
    x: '<path d="m6 6 12 12M6 18 18 6"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    more: '<path d="m9 6 6 6-6 6"/>',
    plus: '<path d="M4 12h16M12 4v16"/>',
    trash: '<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',
    sort: '<path d="m7 9 5-5 5 5M7 15l5 5 5-5"/>',
    refresh: '<path d="M3.5 10A8.5 8.5 0 1 1 5 17m-2-13v6h6"/>',
    code: '<path d="m7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16"/>',
  };
  const icon = (s, size = 18) =>
    `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[s]}</svg>`;
  const esc = (x) =>
    String(x).replace(
      /[&<>"']/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
  const seasonLabel = (s) => s + '–' + String(+s + 1).slice(2);
  const shortName = (p) =>
    p.name
      .split(' ')
      .filter((word, i) => i && !['II', 'III', 'Jr.', 'Jr', 'Sr.', 'IV'].includes(word))
      .join(' ') || p.name;
  function select(id, label, options, val, leading = '', style = '') {
    return `<label class="select ${style}">${leading ? icon(leading, 17) : ''}<select aria-label="${esc(label)}" id="${id}">${Object.entries(
      options,
    )
      .map(([k, v]) => `<option value="${esc(k)}"${String(val) === k ? ' selected' : ''}>${esc(v)}</option>`)
      .join('')}</select>${icon('down', 15)}</label>`;
  }
  function square(act, ico, label, cls = '', attrs = '') {
    return `<button class="sq ${cls}" type="button" aria-label="${esc(label)}" title="${esc(label)}" data-act="${act}" ${attrs}>${icon(ico)}</button>`;
  }
  // The portfolio build references NBA-hosted art. The offline package has local WebP assets.
  const remoteArt = globalThis.document?.documentElement.hasAttribute('data-remote-art') ?? false;
  const teamImage = (team) =>
    remoteArt
      ? `https://cdn.nba.com/logos/nba/${COURT_DATA.teamIds[team]}/primary/L/logo.svg`
      : `assets/teams/${team}.svg`;
  const playerImage = (id) =>
    remoteArt ? `https://cdn.nba.com/headshots/nba/latest/260x190/${id}.png` : `assets/players/${id}.webp`;
  const logo = (team) =>
    `<img referrerpolicy="no-referrer" src="${teamImage(team)}" alt="" class="team-logo">`;
  function portrait(p, hero = false) {
    return `<img alt="" referrerpolicy="no-referrer" class="${hero ? 'portrait' : 'avatar'}" src="${playerImage(p.id)}" ${hero ? 'fetchpriority="high"' : 'loading="lazy"'} data-team="${p.team}">`;
  }
  const positions = {
    PG: 'Point Guard',
    SG: 'Shooting Guard',
    SF: 'Small Forward',
    PF: 'Power Forward',
    C: 'Center',
  };
  function playerCard(p, i, availability = '') {
    const size = p.name.length <= 14 ? '' : p.name.length < 19 ? 'medium-name' : 'long-name';
    const stints = p.teams.split(',');
    return `<article class="player-card side-${i} ${size}" aria-label="${esc(p.name)}">
      ${portrait(p, true)}
      <div class="bio">
        <div class="team-line">${logo(p.team)}<span>${teams[p.team]}${stints.length > 1 ? `<button class="stints" data-act="teams" data-side="${i}" title="Combined season for ${stints.join(', ')}">+${stints.length - 1}</button>` : ''}</span></div>
        <h2>${esc(p.name)}</h2>
        <div class="position">${p.num ? `#${esc(p.num)}<span></span>` : ''}${positions[p.pos] || p.pos}${availability}</div>
        <button class="change" data-act="change" data-side="${i}" aria-label="Change player, ${esc(p.name)}">${icon('change', 16)}Change player</button>
      </div>
    </article>`;
  }

  function legend(pair, short = false) {
    return `<div class="legend">${pair.map((p, i) => `<div class="legend-entry side-${i}"><span class="dot"></span><span>${esc(short ? shortName(p) : p.name)}</span></div>`).join('')}</div>`;
  }

  // Bars use one common scale for each pair. Signed net ratings are compared by magnitude.
  function statRows(pair, stats, mode, view, averages = {}) {
    const table = view === 'table';
    const head = table
      ? `<tr><th>Stat</th><th class="blue">${esc(shortName(pair[0]))}</th><th class="orange">${esc(shortName(pair[1]))}</th><th title="Mean of qualified players">Lg avg</th><th title="Absolute difference">Gap</th></tr>`
      : '';
    const rows = stats
      .map((k) => {
        const [label, short, type, order = 1] = METRICS[k];
        const raw = pair.map((p) => metric(p, k, mode));
        const average = format(averages[k], k, mode);
        const values = raw.map((x) => format(x, k, mode));
        // Derive the visible gap from the same precision shown in the two cells.
        const shown = values.map((v) => Number(v.replace(/[,%]/g, '')));
        const diff = raw.includes(null) ? null : shown[0] - shown[1];
        const winner = diff === null || values[0] === values[1] ? -1 : diff * order > 0 ? 0 : 1;
        if (table) {
          const gap =
            diff === null
              ? '—'
              : type === 'pct'
                ? Math.abs(diff).toFixed(1) + ' pp'
                : format(Math.abs(diff), k, mode).replace(/^\+/, '');
          return `<tr><th scope="row" title="${label}">${short}</th>${values.map((v, i) => `<td class="${winner === i ? (i ? 'orange' : 'blue') : ''}">${v}</td>`).join('')}<td class="lg-avg">${average}</td><td>${gap}</td></tr>`;
        }
        const max = Math.max(Math.abs(averages[k] ?? 0), ...raw.map((x) => Math.abs(x))) || 1;
        const bar = (i) =>
          `<span class="track side-${i}" aria-hidden="true"><span class="fill ${raw[i] < 0 ? 'negative' : ''}" style="width:${(100 * Math.abs(raw[i])) / max}%"></span>${k !== 'net' && Number.isFinite(averages[k]) ? `<i style="${i ? 'left' : 'right'}:${Math.min(99, (100 * averages[k]) / max)}%"></i>` : ''}</span>`;
        const num = (i) => `<span class="amount ${i ? 'right' : ''}">${values[i]}</span>`;
        return `<div class="stat-row" title="${label}${order === -1 ? ' • Lower is better' : ''}${k === 'net' ? ' • Stripes indicate negative values' : ''}">
        ${num(0)}${bar(0)}<span class="stat-label"><span class="wide-label">${label}</span><span class="short-label">${short}</span><small>Avg ${average}</small></span>${bar(1)}${num(1)}</div>`;
      })
      .join('');
    if (table)
      return `<div class="table-clip"><table class="data-table"><thead>${head}</thead><tbody>${rows}</tbody></table></div>`;
    return legend(pair) + '<div class="stat-rows">' + rows + '</div>';
  }

  function profileChart(pair, view) {
    const axes = FACTORS.slice(0, 6);
    const pct = (v) => (v == null ? '—' : Math.round(v));
    if (view === 'bars')
      return (
        '<div class="profile-list">' +
        axes
          .map(
            ([, title, help], i) =>
              `<div class="profile-row" title="${help}"><span>${title}</span><div>${pair.map((p, j) => `<span class="track side-${j}"><span class="fill" style="width:${p.profile[i] || 0}%"></span></span>`).join('')}</div>${pair.map((p, j) => `<b class="side-${j}">${pct(p.profile[i])}</b>`).join('')}</div>`,
          )
          .join('') +
        '</div>'
      );
    const x = 235,
      y = 152,
      r = 113;
    const point = (i, f) => {
      const angle = (i * Math.PI) / 3;
      return [(x + Math.sin(angle) * r * f).toFixed(2), (y - Math.cos(angle) * r * f).toFixed(2)];
    };
    const points = (scale) => axes.map((a, i) => point(i, scale(i)).join(',')).join(' ');
    // Place the six labels outside the polygon. They remain SVG text at every size.
    const labels = [
      [235, 16],
      [351, 89],
      [351, 214],
      [235, 289],
      [119, 214],
      [119, 89],
    ];
    const rings = [1, 0.8, 0.6, 0.4, 0.2]
      .map((f) => `<polygon class="ring" points="${points(() => f)}"/>`)
      .join('');
    const spokes = axes
      .map((a, i) => `<line x1="${x}" y1="${y}" x2="${point(i, 1)[0]}" y2="${point(i, 1)[1]}"/>`)
      .join('');
    const shapes = [1, 0]
      .map(
        (j) =>
          `<polygon class="polygon side-${j}" points="${points((i) => (pair[j].profile[i] || 0) / 100)}"/>`,
      )
      .join('');
    const targets = axes
      .map(([, label, help], i) => {
        const circles = pair
          .map((p, j) => {
            const [cx, cy] = point(i, (p.profile[i] || 0) / 100);
            return `<circle class="vertex side-${j}" cx="${cx}" cy="${cy}" r="3.8"/>`;
          })
          .join('');
        const [lx, ly] = labels[i];
        const anchor = i % 3 === 0 ? 'middle' : i < 3 ? 'start' : 'end';
        const desc = [help, ...pair.map((p) => p.name + ' ' + pct(p.profile[i]))].join(', ');
        return `<g data-axis="${i}" tabindex="0" role="button" aria-label="${esc(desc)}">${circles}
        <text x="${lx}" y="${ly}" text-anchor="${anchor}" dominant-baseline="central">${label}</text>
        <circle class="hit" cx="${point(i, 0.89)[0]}" cy="${point(i, 0.89)[1]}" r="28"/></g>`;
      })
      .join('');
    return `<div class="radar"><svg class="radar-svg" viewBox="0 0 470 304" role="group" aria-label="Player percentiles. Select an axis for exact values.">${rings}${spokes}${shapes}${targets}</svg>
      <div class="radar-tip" hidden></div></div>`;
  }
  return {
    icon,
    esc,
    seasonLabel,
    shortName,
    select,
    square,
    logo,
    teamImage,
    playerImage,
    portrait,
    positions,
    playerCard,
    legend,
    statRows,
    profileChart,
  };
})();
