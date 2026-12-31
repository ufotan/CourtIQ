/* Event coordinates are in tenths of a foot about the basket. Heights and
   flight paths are simulated. Each occupied hexagon represents real shots. */
(function (root) {
  'use strict';
  const gap = 1.65,
    rowHeight = (gap * Math.sqrt(3)) / 2,
    radius = gap / Math.sqrt(3),
    tau = Math.PI * 2;
  const onFloor = (p) => p.y <= 417.5 && p.y >= -52.5 && Math.abs(p.x) <= 250;
  function distribution(points, zone = -1) {
    const cells = new Map(),
      makes = [],
      counts = Array(6).fill(0);
    let attempts = 0,
      made = 0,
      omitted = 0;
    for (const p of points) {
      if (zone !== -1 && zone !== p.z) continue;
      attempts++;
      made += p.made;
      if (!onFloor(p)) {
        omitted++;
        continue;
      }
      counts[p.z]++;
      // Nearest point on a triangular lattice defines the hexagonal cell.
      const x = p.x / 10,
        y = p.y / 10,
        row = Math.round(y / rowHeight);
      let best = Infinity,
        key,
        cx,
        cy;
      for (let i = row - 1; i <= row + 1; i++) {
        const u = (Math.round(x / gap - (i % 2) / 2) + (i % 2) / 2) * gap,
          v = i * rowHeight;
        const d = (x - u) ** 2 + (y - v) ** 2;
        if (d < best) {
          best = d;
          key = i + ',' + Math.round(u * 100);
          cx = u;
          cy = v;
        }
      }
      if (!cells.has(key)) cells.set(key, { x: cx, y: cy, count: 0, made: 0, shots: [] });
      const cell = cells.get(key);
      cell.count++;
      cell.made += p.made;
      if (p.made) {
        cell.shots.push(p);
        makes.push(p);
      }
    }
    // Start with a clear lateral view in the player's most frequent zone.
    makes.reverse();
    let first = 0;
    const score = (p) => counts[p.z] * 1000 + Math.abs(p.x) * 0.8 + p.y * 0.25;
    for (let i = 1; i < makes.length; i++) if (score(makes[i]) > score(makes[first])) first = i;
    makes.push(...makes.splice(0, first));
    const bins = [...cells.values()].sort((a, b) => a.count - b.count);
    return { attempts, made, omitted, bins, peak: bins.at(-1)?.count || 0, makes };
  }
  // Numbered views remain shortcuts. Free orbit uses degrees about court center.
  const presets = [
    { yaw: 0, pitch: 31 },
    { yaw: 40, pitch: 27 },
    { yaw: -40, pitch: 27 },
    { yaw: 0, pitch: 72 },
  ];
  function orbit(view, turn = 0, tilt = 0) {
    const { yaw, pitch } = typeof view === 'number' ? presets[view] : view;
    return {
      yaw: (((yaw + turn) % 360) + 360) % 360,
      pitch: Math.min(84, Math.max(12, pitch + tilt)),
    };
  }
  // Fit the entire court and the flight envelope, including deep shots when
  // looking out from behind the backboard. Bounds never depend on the player.
  const bounds = [
    [0, -5.45, 7.8],
    [-3, -1.25, 12.5],
    [3, -1.25, 12.5],
  ];
  for (const x of [-25, 25]) {
    for (const y of [-5.25, 41.75]) {
      bounds.push([x, y, -0.52], [x, y, 0]);
      const shot = path({ x: x * 10, y: y * 10 });
      for (let i = 0; i <= 8; i++) bounds.push(position(shot, i / 8));
    }
  }
  function camera(width, height, view = 0) {
    const { yaw, pitch } = orbit(view);
    const theta = (yaw * Math.PI) / 180,
      elevation = (pitch * Math.PI) / 180;
    const s = Math.sin(theta),
      c = Math.cos(theta),
      a = Math.cos(elevation),
      b = Math.sin(elevation);
    const raw = (x, y, z = 0) => {
      const depth = s * x + c * (y - 18),
        k = 136 / (136 - depth * a - z * b);
      return [(x * c - (y - 18) * s) * k, (depth * b - z * a) * k, k];
    };
    const fixed = bounds.map(([x, y, z]) => raw(x, y, z));
    const xs = fixed.map((p) => p[0]),
      ys = fixed.map((p) => p[1]);
    const loX = Math.min(...xs),
      hiX = Math.max(...xs),
      loY = Math.min(...ys),
      hiY = Math.max(...ys);
    const scale = Math.min((width * 0.94) / (hiX - loX), (height * 0.9) / (hiY - loY));
    const offsetX = width / 2 - ((loX + hiX) * scale) / 2,
      offsetY = height * 0.51 - ((loY + hiY) * scale) / 2;
    function project(x, y, z = 0) {
      const [u, v, k] = raw(x, y, z);
      return [offsetX + u * scale, offsetY + v * scale, k * scale];
    }
    return { project, scale, s, c };
  }
  function path(p) {
    const x = p.x / 10,
      y = p.y / 10,
      d = Math.hypot(x, y);
    const release = 7.25 + 1.42 * Math.exp(-d / 4);
    const rise = Math.max(6, d * 1.08 + 10 - release);
    return { x, y, d, release, rise, flight: Math.sqrt((2 * rise) / 32.174) };
  }
  // Normalized time 1 is the rim plane. Model net drag followed by a bounce.
  function position(shot, t) {
    const { x, y, release, rise, flight } = shot;
    if (t <= 1) return [x * (1 - t), y * (1 - t), release + (10 - release) * t + rise * t * (1 - t)];
    const dt = (t - 1) * flight,
      v = ((10 - release - rise) / flight) * 0.46;
    const floor = (v + Math.sqrt(v * v + 2 * 32.174 * 9.55)) / 32.174,
      bounce = dt - floor;
    const z =
      dt < floor
        ? 10 + v * dt - 16.087 * dt * dt
        : Math.max(0.45, 0.45 + 0.47 * (32.174 * floor - v) * bounce - 16.087 * bounce * bounce);
    const drift = -0.012 * (1 - Math.exp(-dt * 20)) - 0.035 * dt;
    return [x * drift, y * drift, z];
  }
  const api = { tau, radius, onFloor, distribution, path, position, camera, orbit };
  if (typeof module !== 'undefined') module.exports = api;
  else root.CourtFlight = api;
})(globalThis);
