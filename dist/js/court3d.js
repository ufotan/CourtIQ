/* Static geometry and the frequency layer are rendered once per camera/filter.
   Project the rotating ball, backspin, net motion and traces in real time. */
globalThis.CourtScene = (() => {
  'use strict';
  const F = CourtFlight,
    { tau } = F;
  const colors = [
    { lit: '#91e2ff', main: '#42adff', deep: '#2069ea', rgb: '56,163,255' },
    { lit: '#ffe6a2', main: '#ff9846', deep: '#fd5f17', rgb: '255,121,54' },
  ];
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const arc = (x, y, r, a = 0, b = tau, n = 64, z = 0) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const theta = a + ((b - a) * i) / n;
      return [x + Math.cos(theta) * r, y + Math.sin(theta) * r, z];
    });
  const rect = (x, y, w, h, z = 0) => [
    [x, y, z],
    [x + w, y, z],
    [x + w, y + h, z],
    [x, y + h, z],
  ];
  // Reuse both backing stores while the camera moves. Group planks by shade
  // so that the hardwood needs only a handful of paint calls per angle.
  const buffers = new WeakMap();
  const planks = Array.from({ length: 8 }, () => []);
  for (let i = 0; i < 80; i++) {
    for (let j = -1; j < 6; j++) {
      const x = -25 + i * 0.625,
        y = j * 9.5 + ((i * 29) % 19) * 0.47 - 5.25;
      if (y > 41.75 || y + 9.5 < -5.25) continue;
      planks[Math.round((Math.sin(i * 73 + j * 92) + 1) * 3.5)].push(rect(x, y, 0.625, 9.5));
    }
  }
  function renderer(canvas, distribution, side, view) {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const dpr = Math.min(2.5, Math.max(1.5, window.devicePixelRatio || 1));
    if (!buffers.has(canvas))
      buffers.set(canvas, [document.createElement('canvas'), document.createElement('canvas')]);
    const [layer, traces] = buffers.get(canvas);
    for (const surface of [canvas, layer, traces]) {
      if (surface.width !== Math.round(w * dpr)) surface.width = Math.round(w * dpr);
      if (surface.height !== Math.round(h * dpr)) surface.height = Math.round(h * dpr);
    }
    const { project: P, scale: S, s, c } = F.camera(w, h, view);
    const theme = colors[side];
    const tint = (alpha) => `rgba(${theme.rgb},${alpha})`;
    const ink = '#becfe7';
    let g = layer.getContext('2d');
    function setup() {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.lineCap = 'round';
      g.lineJoin = 'round';
    }
    function trace(points) {
      for (let i = 0; i < points.length; i++) {
        const [x, y] = P(...points[i]);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
    }
    function line(points, stroke, width = 1, fill = null, close = false) {
      g.beginPath();
      trace(points);
      if (close) g.closePath();
      if (fill) {
        g.fillStyle = fill;
        g.fill();
      }
      if (stroke) {
        g.strokeStyle = stroke;
        g.lineWidth = width;
        g.stroke();
      }
    }
    function glow(x, y, r, inside) {
      const gradient = g.createRadialGradient(x, y, 0, x, y, r);
      gradient.addColorStop(0, inside);
      gradient.addColorStop(1, 'transparent');
      g.fillStyle = gradient;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    setup();
    const background = g.createLinearGradient(0, 0, 0, h);
    background.addColorStop(0, '#111b2b');
    background.addColorStop(1, '#090f18');
    g.fillStyle = background;
    g.fillRect(0, 0, w, h);
    glow(w * 0.5, 0, w * 0.55, tint(0.105));
    const floor = rect(-25, -5.25, 50, 47);
    g.save();
    g.shadowColor = '#000c';
    g.shadowBlur = 21 * dpr;
    g.shadowOffsetY = 8 * dpr;
    line(rect(-25, -5.25, 50, 47, -0.52), '#334960', 1, '#111c29', true);
    g.restore();
    const boards = g.createLinearGradient(0, 0, w * 0.3, h);
    boards.addColorStop(0, '#2a3b50');
    boards.addColorStop(0.56, '#1d2c40');
    boards.addColorStop(1, '#172436');
    line(floor, null, 0, boards, true);
    g.save();
    g.clip();
    g.strokeStyle = '#090f191c';
    g.lineWidth = 0.5;
    for (const [shade, pieces] of planks.entries()) {
      g.beginPath();
      for (const board of pieces) {
        trace(board);
        g.closePath();
      }
      g.fillStyle = `rgba(190,214,255,${shade * 0.005})`;
      g.fill();
      g.stroke();
    }
    line(rect(-8, -5.25, 16, 19), null, 0, '#0a14246b', true);
    line(rect(-6, -5.25, 12, 19), null, 0, tint(0.075), true);
    line(arc(0, 41.75, 6), null, 0, '#ffffff08', true);
    const mark = (points, alpha = 0.57, width = 0.113, close = false) => {
      g.globalAlpha = alpha;
      line(points, ink, Math.max(0.75, width * S), null, close);
      g.globalAlpha = 1;
    };
    const corner = Math.acos(22 / 23.75);
    mark([[-22, -5.25], ...arc(0, 0, 23.75, Math.PI - corner, corner, 86), [22, -5.25]], 0.78, 0.15);
    mark(rect(-8, -5.25, 16, 19), 0.65, 0.12, true);
    for (const sign of [-1, 1]) {
      mark(
        [
          [6 * sign, -5.25],
          [6 * sign, 13.75],
        ],
        0.52,
      );
      for (const j of [1.75, 4.75, 7.75, 10.75])
        mark(
          [
            [sign * 8, j],
            [sign * 8.82, j],
          ],
          0.48,
          j === 1.75 ? 0.4 : 0.12,
        );
      mark(
        [
          [25 * sign, 22.75],
          [22 * sign, 22.75],
        ],
        0.46,
      );
      mark(
        [
          [sign * 17, -5.25],
          [sign * 17, -4.3],
        ],
        0.52,
      );
    }
    mark(arc(0, 13.75, 6, 0, Math.PI), 0.67);
    g.setLineDash([0.8 * S, 0.52 * S]);
    mark(arc(0, 13.75, 6, Math.PI, tau), 0.44);
    g.setLineDash([]);
    mark([[-4, -1.25], ...arc(0, 0, 4, Math.PI, 0), [4, -1.25]], 0.63);
    mark(arc(0, 41.75, 6, Math.PI, tau), 0.58, 0.15);
    mark(arc(0, 41.75, 2, Math.PI, tau), 0.33);
    const bins = distribution.bins.map((cell) => ({ cell, center: P(cell.x, cell.y) }));
    for (const {
      cell,
      center: [x, y, z],
    } of bins) {
      const v = Math.log1p(cell.count) / Math.log1p(distribution.peak);
      glow(x, y, z * F.radius * (2.3 + v), tint(0.1 + v * 0.23));
    }
    for (const { cell } of bins) {
      const v = Math.log1p(cell.count) / Math.log1p(distribution.peak);
      const hex = arc(cell.x, cell.y, F.radius * (0.58 + 0.36 * v), Math.PI / 6, Math.PI / 6 + tau, 6);
      g.globalAlpha = 0.57 + 0.42 * v;
      line(hex, null, 0, theme.deep, true);
      g.globalAlpha = Math.min(1, 0.17 + v * 1.35);
      line(hex, null, 0, theme.main, true);
      g.globalAlpha = clamp((v - 0.46) * 1.9);
      line(hex, null, 0, theme.lit, true);
      g.globalAlpha = 1;
    }
    g.restore();
    mark(floor, 0.88, 0.145, true);
    const glass = (x, z, dx, dz, y = -1.25) => [
      [x, y, z],
      [x + dx, y, z],
      [x + dx, y, z + dz],
      [x, y, z + dz],
    ];
    line(rect(-0.75, -5.25, 1.5, 4.5), null, 0, '#080f195e');
    const support = [
      [0, -5.45, 0],
      [0, -5.45, 7.8],
      [0, -3.7, 10.7],
      [0, -1.32, 10.7],
    ];
    // Fade the stanchion in a reverse view so that the rim stays visible.
    g.globalAlpha = 1 - 0.68 * clamp(-c * 2);
    line(support, '#0b1121', S * 0.76);
    line(support, '#47586e', S * 0.38);
    line(glass(-3, 9, 6, 3.5), '#e1f4ff', Math.max(1, S * 0.16), '#bbe1ff34', true);
    line(glass(-1, 10, 2, 1.5), '#f2f7ff', Math.max(0.8, S * 0.11), null, true);
    line(
      [
        [-3, -1.25, 9],
        [3, -1.25, 9],
      ],
      theme.main,
      Math.max(1.5, S * 0.24),
    );
    g.globalAlpha = 1;
    line(
      [
        [0, -1.25, 10],
        [0, 0, 10],
      ],
      '#ff6023',
      Math.max(1.2, 0.2 * S),
    );
    g = canvas.getContext('2d');
    setup();
    const rimScale = P(0, 0, 10)[2];
    function net(front, pull) {
      const half = Math.PI;
      const start = (front ? 0 : Math.PI) - Math.atan2(s, c);
      const ring = (theta, t) => {
        const r = 0.85 - 0.38 * t + 0.16 * pull * Math.sin(t * Math.PI);
        return [Math.cos(theta) * r, Math.sin(theta) * r, 10 - t * (1.55 + 0.55 * pull)];
      };
      for (let i = 0; i < 8; i++) {
        for (const dir of [1, -1]) {
          const a = start + (half * (i + (dir < 0 ? 1 : 0))) / 8;
          line(
            [ring(a, 0), ring(a + dir * 0.33, 0.49), ring(a + dir * 0.61, 1)],
            front ? '#f2f6ffe0' : '#c7d8ec70',
            Math.max(0.44, rimScale * 0.055),
          );
        }
      }
      const rim = arc(0, 0, 0.89, start, start + half, 25, 10);
      line(rim, front ? '#992c12' : '#e84a15', Math.max(1.8, rimScale * 0.32));
      line(rim, front ? '#ff8640' : '#ff6120', Math.max(1.1, rimScale * 0.2));
    }
    function ball(x, y, r, angle) {
      g.save();
      g.translate(x, y);
      g.beginPath();
      g.arc(0, 0, r, 0, tau);
      const grad = g.createRadialGradient(-0.36 * r, -0.5 * r, 0.04 * r, 0, 0, r);
      grad.addColorStop(0, '#ffe0a4');
      grad.addColorStop(0.27, '#ffa143');
      grad.addColorStop(0.75, '#f76b1c');
      grad.addColorStop(1, '#af300a');
      g.fillStyle = grad;
      g.shadowBlur = 8 * dpr;
      g.shadowColor = '#fa7a247a';
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = Math.max(0.6, r * 0.094);
      g.strokeStyle = '#ffcd81';
      g.stroke();
      g.clip();
      g.rotate(angle);
      g.strokeStyle = '#462018';
      g.lineWidth = Math.max(0.57, r * 0.105);
      for (let i = 0; i < 2; i++) {
        g.beginPath();
        g.moveTo(-r, 0);
        g.lineTo(r, 0);
        g.stroke();
        g.rotate(Math.PI / 2);
      }
      for (const k of [-1, 1]) {
        g.beginPath();
        g.moveTo(-r, k * r);
        g.bezierCurveTo(-r * 0.48, k * 0.26 * r, r * 0.48, k * 0.26 * r, r, k * r);
        g.stroke();
      }
      g.restore();
    }
    function curve(shot, start, end, color, weight) {
      const n = Math.max(2, Math.ceil((end - start) * 44));
      line(
        Array.from({ length: n + 1 }, (_, i) => F.position(shot, start + ((end - start) * i) / n)),
        color,
        weight,
      );
    }
    const { makes } = distribution;
    let lastIndex = -1;
    function frame(index, phase, hover) {
      if (lastIndex !== index) {
        const output = g;
        g = traces.getContext('2d');
        setup();
        g.drawImage(layer, 0, 0, w, h);
        for (let n = Math.min(4, makes.length - 1); n > 0; n--) {
          curve(
            F.path(makes[(index - n + makes.length) % makes.length]),
            0,
            1,
            tint(0.33 - 0.053 * n),
            Math.max(0.78, S * 0.106),
          );
        }
        g = output;
        lastIndex = index;
      }
      g.drawImage(traces, 0, 0, w, h);
      if (hover)
        line(
          arc(hover.x, hover.y, F.radius * 1.11, Math.PI / 6, Math.PI / 6 + tau, 6),
          '#fff',
          1.6,
          '#ffffff34',
          true,
        );
      if (!makes.length) {
        net(false, 0);
        net(true, 0);
        return;
      }
      const shot = F.path(makes[index]);
      const t = phase * (1 + 0.92 / shot.flight);
      const after = (t - 1) * shot.flight,
        fade = clamp(1 - (after - 0.62) / 0.29);
      const pull = after > 0 && after < 0.44 ? Math.sin((Math.PI * after) / 0.44) : 0;
      const [u, v, z] = F.position(shot, t),
        [x, y, k] = P(u, v, z);
      const [ox, oy] = P(shot.x, shot.y, 0),
        [gx, gy] = P(u, v, 0);
      g.save();
      g.globalAlpha = fade;
      glow(ox, oy, Math.max(10, S * 2.1), tint(0.83));
      line(arc(shot.x, shot.y, 0.66, 0, tau, 32), '#fff', Math.max(0.98, S * 0.125), theme.main, true);
      g.setLineDash([0.28 * S, 0.28 * S]);
      line(
        [
          [shot.x, shot.y, 0],
          [shot.x, shot.y, shot.release],
        ],
        tint(0.71),
        Math.max(1, S * 0.1),
      );
      g.setLineDash([0.37 * S, 0.42 * S]);
      if (t < 1) curve(shot, t, 1, theme.lit, Math.max(0.85, S * 0.114));
      g.setLineDash([]);
      g.beginPath();
      g.ellipse(gx, gy, Math.max(3, k * 0.66), Math.max(1.6, k * 0.3), 0, 0, tau);
      g.fillStyle = `rgba(0,0,0,${0.48 * (1 - clamp(z / 28))})`;
      g.fill();
      const stop = Math.min(t, 1);
      curve(shot, 0, stop, tint(0.24), Math.max(3, S * 0.48));
      curve(shot, 0, stop, theme.main, Math.max(1.52, S * 0.19));
      curve(shot, Math.max(0, stop - 0.24), stop, '#fff7e7', Math.max(1.12, S * 0.11));
      g.restore();
      net(false, pull);
      const r = Math.max(3.6, k * 0.54);
      const draw = () => {
        g.save();
        g.globalAlpha = fade;
        ball(x, y, r, -shot.flight * t * 8.3);
        g.restore();
      };
      if (z < 10.7 && z > 7.75) {
        draw();
        net(true, pull);
      } else {
        net(true, pull);
        draw();
      }
      if (pull > 0) {
        const [hx, hy] = P(0, 0, 9.85);
        glow(hx, hy, 2.3 * S, tint(0.44 * pull));
        line(arc(0, 0, 0.95 + after * 3, 0, tau, 45, 10), tint(0.76 * pull), Math.max(1, S * 0.13));
      }
    }
    function nearest(x, y) {
      let best = null,
        distance = Math.max(10, S * 1.45);
      for (const entry of bins) {
        const [u, v] = entry.center,
          d = Math.hypot(u - x, (v - y) * 1.24);
        if (d < distance) {
          best = entry;
          distance = d;
        }
      }
      return best;
    }
    return { frame, nearest };
  }
  return { renderer };
})();
