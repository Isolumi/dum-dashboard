// The three strands have separate looping keyframes. Each row runs from root to tip.
export const WIDTH = 189;
export const HEIGHT = 82;
const segments = 68;
const reach = 1.15;
const period = 12;
const bends = [
  [
    [-3, 5, 3, -11, -9, 3, 10],
    [-3, 10, 13, 1, -5, -6, 0],
    [-1, 3, 12, 10, -2, -15, -9],
    [-2, -7, -2, 9, 10, -6, -17],
    [-3, -12, -10, -1, 5, 8, -3],
    [-4, -8, 1, 6, -2, -6, 6],
    [-3, 3, 7, -4, -10, 1, 13],
    [-2, 1, -7, -12, -2, 9, 12],
    [-3, -6, -8, 1, 9, 8, 1],
    [-4, -5, 5, 10, 1, -4, -12],
    [-2, 5, 9, 1, -12, -5, 0],
  ],
  [
    [4, -9, -6, 5, 10, 0, -8],
    [3, -4, -14, -10, 5, 11, 4],
    [4, 4, -5, -8, 3, 15, 11],
    [4, 11, 7, -4, -9, 2, 12],
    [2, 5, 12, 8, -3, -13, -1],
    [3, -8, -1, 9, 12, -6, -12],
    [4, -9, -7, 3, 8, 5, -5],
    [3, 2, 10, 12, 2, -7, -7],
    [4, 12, 10, -6, -8, 1, 8],
    [3, 6, -3, -12, -4, 7, 16],
    [2, -6, -12, -1, 9, 12, 2],
    [3, -9, 1, 13, 10, -4, -7],
    [4, -2, 5, 7, -7, -11, 1],
  ],
  [
    [1, 2, -6, -8, 4, 9, 5],
    [2, 7, 5, -8, -13, -6, 9],
    [0, 1, 9, 6, -6, -12, -3],
    [0, -11, -4, 2, 8, 3, -8],
    [-2, -3, 3, 11, 7, -4, -11],
    [0, 5, -1, -9, -9, 4, 16],
    [1, 0, -10, -12, 2, 10, 3],
    [0, -6, -5, 7, 13, 1, -4],
    [1, -4, 10, 8, -5, -11, -9],
  ],
];
const offsets = [
  [
    [0, 2, 0, -5, 3],
    [4, 3, -4, 0, 12],
    [-3, 2, 4, 2, 7],
    [1, -1, -4, -5, 2],
    [4, -3, -1, 0, 16],
    [-4, 2, 7, 3, 8],
    [2, 5, 1, 0, 3],
  ],
  [
    [0, -3, -2, 2, 0],
    [-3, -5, 2, 7, 10],
    [3, -1, 7, 0, 6],
    [0, 4, -1, -3, 9],
    [2, 5, -2, -6, 0],
    [-2, 1, 4, -3, 8],
    [0, -4, -2, 0, 3],
    [3, -1, -5, 0, 6],
  ],
  [
    [1, 5, 1, -4, 10],
    [5, 2, -3, -3, 5],
    [-4, 3, 3, 6, 0],
    [-2, -6, -1, 2, 10],
    [3, 5, 0, -4, 6],
    [2, -1, 6, 4, 2],
  ],
];

function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}

function sample(frames: number[][], phase: number, joint: number) {
  const at = phase * frames.length,
    k = Math.floor(at);
  const value = (offset: number) => frames[(k + offset + frames.length) % frames.length][joint];
  return cubic(value(-1), value(0), value(1), value(2), at - k);
}

function smooth(x: number) {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
}

export function trailingBend(elapsedMs: number, direction: number) {
  const p = elapsedMs / 740;
  return (
    direction *
    16 *
    (smooth(p / 0.22) * (1 - smooth((p - 0.22) / 0.48)) -
      0.22 * smooth((p - 0.5) / 0.25) * (1 - smooth((p - 0.75) / 0.25)))
  );
}

// Precompute the taper and reuse the point buffers across frames.
function createStrand(index: number, length: number) {
  const delay = [0.136, 0.151, 0.112][index];
  const root = [-3, 3, 0][index],
    lag = [1, 0.82, 1.08][index];
  const xs = new Float64Array(7),
    ys = new Float64Array(7);
  const points = Array.from({ length: segments + 1 }, (_, k) => {
    const s = k / segments,
      u = s * 6,
      joint = Math.min(5, Math.floor(u));
    const profile = (0.65 + 0.35 * smooth(s * 5)) * (0.35 + 0.65 * smooth(s * 23));
    return {
      joint,
      f: u - joint,
      x: 0,
      y: 0,
      nx: 0,
      ny: 0,
      taper: Math.pow(1 - s, 1.05) * profile,
      core: Math.pow(1 - s, 0.7) * profile,
    };
  });
  function interpolate(nodes: Float64Array, i: number, f: number) {
    const a = i > 0 ? nodes[i - 1] : 2 * nodes[0] - nodes[1];
    const d = i < 5 ? nodes[i + 2] : 2 * nodes[6] - nodes[5];
    return cubic(a, nodes[i], nodes[i + 1], d, f);
  }
  return (time: number, drag: number) => {
    for (let k = 0; k <= 6; k++) {
      const s = k / 6,
        phase = (time % period) / period - (0.65 * s + 0.35 * s * s) * delay;
      const offset =
        k === 0 ? 0 : sample(offsets[index], phase, Math.max(k - 2, 0)) * (k === 1 ? 0.75 : 1);
      xs[k] = WIDTH - length * s * (1 + (reach - 1) * (0.36 + 0.64 * s)) + offset;
      const bend = sample(bends[index], phase, k);
      const amount = k === 0 ? 0.28 : k === 1 ? 0.76 : k === 5 ? 1.34 : k === 6 ? 1.48 : 1;
      ys[k] =
        HEIGHT / 2 +
        (k < 2 ? root * (1 - amount) : 0) +
        bend * amount +
        drag * s * s * (2 - s) * lag;
    }
    for (const p of points) {
      p.x = interpolate(xs, p.joint, p.f);
      p.y = interpolate(ys, p.joint, p.f);
    }
    for (let i = 0; i <= segments; i++) {
      const a = points[Math.max(0, i - 1)],
        b = points[Math.min(segments, i + 1)];
      const x = b.x - a.x,
        y = b.y - a.y,
        len = Math.hypot(x, y) || 1;
      points[i].nx = -y / len;
      points[i].ny = x / len;
    }
    return points;
  };
}

const stops = [
  [0, 0.08],
  [0.025, 0.24],
  [0.095, 0.78],
  [0.21, 0.9],
  [0.44, 0.7],
  [0.68, 0.39],
  [0.86, 0.156],
  [1, 0],
];
const layers = [
  [24, 0.014],
  [19, 0.023],
  [15, 0.039],
  [12, 0.051],
  [9, 0.069],
  [6.5, 0.073],
  [4, 0.065],
  [2.6, 0.08],
  [1.65, 0.11],
  [1.05, 0.14],
  [0.68, 0.68],
];

export function createAuroraRenderer(ctx: CanvasRenderingContext2D, style: CSSStyleDeclaration) {
  const color = (name: string, opacity: number) =>
    "rgb(" + style.getPropertyValue("--aurora-" + name) + " / " + opacity + ")";
  const bloom = ctx.createRadialGradient(WIDTH - 11, HEIGHT / 2, 0, WIDTH - 11, HEIGHT / 2, 49);
  bloom.addColorStop(0, color("bloom", 0.15));
  bloom.addColorStop(1, color("bloom", 0));
  const strands = [128, 116, 106]
    .map((length, index) => {
      const palette = ["mist", "silk", "thread"].map((name) => {
        const g = ctx.createLinearGradient(WIDTH, 0, WIDTH - length * reach, 0);
        for (const [position, opacity] of stops) g.addColorStop(position, color(name, opacity));
        return g;
      });
      const bands = layers.map(([width, alpha]) => ({
        width,
        alpha: alpha * [0.9, 0.74, 0.44][index],
        fill: palette[width > 4 ? 0 : width > 1 ? 1 : 2],
      }));
      return { spine: createStrand(index, length), bands };
    })
    .reverse();
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.globalCompositeOperation = "lighter";
  return (time: number, drag: number) => {
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = 1;
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (const { spine, bands } of strands) {
      const points = spine(time, drag);
      for (const { width, alpha, fill } of bands) {
        ctx.beginPath();
        for (let side = 1; side >= -1; side -= 2) {
          for (let k = 0; k <= segments; k++) {
            const p = points[side === 1 ? k : segments - k];
            const d = side * width * (width < 1 ? p.core : p.taper);
            ctx.lineTo(p.x + p.nx * d, p.y + p.ny * d);
          }
        }
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.globalAlpha = alpha;
        ctx.fill();
      }
    }
  };
}
