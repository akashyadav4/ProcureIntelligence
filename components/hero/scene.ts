import { archivePlace, landscapeMemory, planningTable } from "./illustrated-scenes";
import type { Concept } from "./concepts";

type Point = [number, number];
type Context = CanvasRenderingContext2D;

const clamp = (value: number) => Math.max(0, Math.min(1, value));
const mix = (start: number, end: number, amount: number) => start + (end - start) * amount;
const ease = (value: number) => { const t = clamp(value); return t * t * (3 - 2 * t); };
const random = (seed: number) => {
  const value = Math.sin(seed * 127.1 + 31.7) * 43758.5453;
  return value - Math.floor(value);
};

function line(ctx: Context, points: Point[], color: string, width = 1) {
  ctx.beginPath();
  points.forEach(([x, y], index) => index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function dot(ctx: Context, x: number, y: number, size: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x - size / 2, y - size / 2, size, size);
}

function curve(t: number): Point {
  return [36 + 1128 * t, 479 - 344 * ease(t) + 66 * Math.sin(t * Math.PI * 2)];
}

const signalPoints = Array.from({ length: 2700 }, (_, index) => {
  const x = random(index + 1);
  const lane = index % 3;
  return {
    x, lane,
    y: random(index + 3900),
    spread: random(index + 8100) - .5,
    delay: random(index + 11200) * .22,
    size: .65 + random(index + 20000) * 1.75,
  };
});

function signal(ctx: Context, time: number) {
  for (const point of signalPoints) {
    const { x, y, lane, spread, delay, size } = point;
    const lock = ease((time - delay) / .7);
    const [targetX, targetY] = curve(x);
    const fan = 1 - x;
    const restingY = targetY + spread * (68 + lane * 21) * (.52 + fan);
    const sourceY = mix(restingY, 54 + lane * 179 + y * 134, .42 + fan * .32);
    const px = mix(62 + x * 1076, targetX, lock);
    const py = mix(sourceY, restingY, lock);
    ctx.globalAlpha = .28 + .18 * lock;
    dot(ctx, px, py, size, ["#7b89ff", "#4ee6f0", "#c2fbff"][lane]);
  }
  ctx.globalAlpha = ease((time - .35) / .6) * .36;
  line(ctx, Array.from({ length: 100 }, (_, i) => curve(i / 99)), "#d0fbff", 1.2);
  ctx.globalAlpha = 1;
}

const plan = [
  [[-285,-115],[285,-115],[285,115],[-285,115],[-285,-115]],
  [[-270,-96],[268,-96],[268,96],[-270,96],[-270,-96]],
  [[-260,0],[-176,0],[-134,-49],[-49,-49],[-12,28],[73,28],[126,-26],[205,-26],[260,30]],
  [[-190,-95],[-190,95]], [[-95,-95],[-95,95]], [[0,-95],[0,95]],
  [[95,-95],[95,95]], [[190,-95],[190,95]], [[-270,-48],[268,-48]], [[-270,48],[268,48]],
] as Point[][];

function layers(ctx: Context, time: number) {
  const aligned = ease(time / .86);
  const offset = 1 - aligned;
  const colors = ["#5d9eff", "#af9aff", "#63efe0"];
  for (let sheet = 0; sheet < 3; sheet++) {
    const project = ([x, y]: Point): Point => [600 + x * 1.42 + y * .52 + (sheet - 1) * (offset * 78), 306 + y * 1.36 - x * .24 + (sheet - 1) * (offset * 64)];
    const border = plan[0].map(project);
    ctx.globalAlpha = .55;
    ctx.setLineDash([1.4, 4]);
    line(ctx, border, colors[sheet], 1.6);
    ctx.setLineDash([]);
    ctx.globalAlpha = .26;
    for (let index = 1; index < plan.length; index++) {
      if ((index + sheet) % 3 === 0) line(ctx, plan[index].map(project), colors[sheet]);
    }
    ctx.globalAlpha = .47;
    for (let i = 0; i < 250; i++) {
      const [x, y] = project([random(i + sheet * 300) * 540 - 270, random(i + 2100 + sheet * 300) * 180 - 90]);
      dot(ctx, x, y, 1.5, colors[sheet]);
    }
    ctx.globalAlpha = 1;
  }
  ctx.globalAlpha = aligned * .6;
  const project = ([x, y]: Point): Point => [600 + x * 1.42 + y * .52, 306 + y * 1.36 - x * .24];
  line(ctx, plan[2].slice(0, 5).map(project), "#d6fff9", 1.7);
  line(ctx, plan[2].slice(5).map(project), "#d6fff9", 1.7);
  const [x, y] = project([31, 28]);
  ctx.strokeStyle = "#aef7ef";
  ctx.setLineDash([3, 5]);
  ctx.strokeRect(x - 24, y - 15, 48, 30);
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
}

function weave(ctx: Context, time: number) {
  for (let strand = 0; strand < 48; strand++) {
    const selected = strand === 24;
    const points: Point[] = [];
    for (let step = 0; step <= 115; step++) {
      const t = step / 115;
      const x = 38 + 1124 * t;
      const loose = 305 + (strand - 24) * 9.2 + 37 * Math.sin(t * 9 + strand * .35);
      const gathered = ease((time - t * .2) / .74);
      const band = 304 - 100 * Math.sin(t * Math.PI * 2) + (strand - 24) * 6.1;
      const wave = Math.sin(t * 70 + strand * .58) * 14;
      points.push([x, mix(loose, band + wave, gathered)]);
    }
    line(ctx, points, selected ? "#ffedb8d9" : strand % 2 ? "#9b95e476" : "#54d7ca76", selected ? 2.1 : 1.05);
  }
}

function terrain(x: number, row: number): number {
  return 42 + row * 12.4 + 47 * Math.sin(x * 9 + row * .12) * Math.sin(row * .11) + 23 * Math.cos(x * 15 - row * .17);
}

function path(ctx: Context, time: number) {
  const light = ease(time / .92);
  for (let row = 0; row < 43; row++) {
    for (let col = 0; col < 100; col++) {
      const x = col / 99;
      ctx.globalAlpha = .37;
      dot(ctx, 55 + x * 1090, terrain(x, row), 1.45, row % 3 ? "#6595c8" : "#79e7e7");
    }
  }
  ctx.globalAlpha = 1;
  const routes = [0, 1, 2].map((route) => Array.from({ length: 100 }, (_, index): Point => {
    const t = index / 99;
    const row = mix(37, 7, ease(t)) + 7 * Math.sin(t * Math.PI * 2) + (route - 1) * 12 * Math.sin(t * Math.PI);
    return [48 + t * 1104, terrain(t, row)];
  }));
  ctx.globalAlpha = .48 + .52 * light;
  routes.forEach((route) => line(ctx, route, "#a2b9e686", 1.2));
  const route = routes[1];
  const revealed = ease((time - .04) / .9) * (route.length - 1);
  const lastPoint = Math.floor(revealed);

  ctx.globalAlpha = .65;
  line(ctx, route.slice(0, lastPoint + 1), "#99ffe4", 1.7);
  for (const index of [0, 24, 51, 77, 99]) {
    ctx.globalAlpha = .65 * ease((revealed - index + 3) / 3);
    dot(ctx, ...route[index], 4, "#d5fff3");
  }
  ctx.globalAlpha = 1;
}

const recordPoints = [
  [110, 137], [252, 105], [403, 81], [855, 103], [1020, 127], [1150, 190],
  [62, 399], [172, 475], [353, 525], [782, 511], [947, 487], [1097, 450],
].flatMap(([cx, cy], card) => {
  const tilt = (card % 3 - 1) * .16;
  return Array.from({ length: 150 }, (_, i) => {
    const row = Math.floor(i / 10);
    const col = i % 10;
    const x = (col - 4.5) * 8;
    const y = (row - 7) * 7;
    const outline = row === 0 || row === 14 || col === 0 || col === 9;
    const text = row >= 4 && row <= 10 && row % 2 === 0 && col < 8;
    return { x: cx + x + y * tilt, y: cy + y - x * tilt, outline, text, seed: card * 150 + i };
  });
}).filter(({ outline, text }) => outline || text);

const field = Array.from({ length: 1100 }, (_, i) => ({
  x: 30 + random(i + 41000) * 1140,
  y: 30 + random(i + 43000) * 540,
  opacity: .08 + random(i + 45000) * .2,
}));

function drawField(ctx: Context, time: number) {
  for (const point of field) {
    ctx.globalAlpha = point.opacity;
    dot(ctx, point.x, point.y + 5 * Math.sin(time * Math.PI + point.x / 80), 1.65, "#9ab5e3");
  }
}

function records(ctx: Context, time: number) {
  drawField(ctx, time);
  for (const point of recordPoints) {
    const settled = ease((time - random(point.seed + 47000) * .25) / .68);
    const x = point.x + (random(point.seed + 49000) - .5) * 116 * (1 - settled);
    const y = point.y + (random(point.seed + 51000) - .5) * 90 * (1 - settled);
    ctx.globalAlpha = .17 + settled * (point.outline ? .46 : .22);
    dot(ctx, x, y, point.outline ? 2.2 : 1.7, point.outline ? "#a6bdff" : "#76cec9");
  }
  ctx.globalAlpha = 1;
}

function contours(ctx: Context, time: number) {
  drawField(ctx, time);
  for (let row = 0; row < 28; row++) {
    const side = row < 14 ? -1 : 1;
    const band = row % 14;
    for (let col = 0; col < 134; col++) {
      const t = col / 133;
      const gathered = ease((time - t * .23) / .7);
      const x = 14 + t * 1172;
      const bend = 52 * Math.sin(t * Math.PI * 2 + side * .7);
      const y = 300 + side * (44 + band * 15) + bend;
      const drift = (1 - gathered) * 30 * Math.sin(t * 10 + row * .5);
      const accent = band === 8 || band === 11;
      ctx.globalAlpha = accent ? .47 + gathered * .23 : .15 + band * .015;
      dot(ctx, x, y + drift, accent ? 2.45 : 1.7, side < 0 ? "#a9b5f4" : "#80d4d3");
    }
  }
  ctx.globalAlpha = 1;
}

const spectrum = ["#a8a0ff", "#82adf4", "#86d4da", "#b0ddd0", "#e2c395"];

function refraction(ctx: Context, time: number) {
  drawField(ctx, time);
  const prism: Point[] = [[920, 150], [807, 342], [1028, 342], [920, 150]];
  ctx.globalAlpha = .38;
  line(ctx, prism, "#a9beed", 1.4);
  ctx.globalAlpha = .23;
  line(ctx, [[920, 150], [942, 316], [807, 342]], "#a9beed");
  line(ctx, [[942, 316], [1028, 342]], "#a9beed");

  for (let band = 0; band < spectrum.length; band++) {
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 152; col++) {
        const t = col / 151;
        const x = 12 + t * 1176;
        const entering = ease((x - 50) / 840);
        const leaving = ease((x - 895) / 290);
        const spread = mix((band - 2) * 83, 0, entering) + (band - 2) * 76 * leaving;
        const y = mix(380, 245, entering) + spread + (row - 2) * 4.8;
        const reveal = ease((time - t * .59) / .36);
        const grain = random(band * 1000 + row * 152 + col);
        ctx.globalAlpha = (.17 + grain * .39) * (.48 + reveal * .52);
        dot(ctx, x, y + (1 - reveal) * Math.sin(col * .37 + row) * 13, 1.1 + grain * 1.65, spectrum[band]);
      }
    }
  }
  ctx.globalAlpha = 1;
}

const clusterCenters: Point[] = [[130, 145], [423, 76], [765, 100], [1080, 178], [1128, 441], [830, 523], [406, 523], [96, 425]];
const clusterLinks = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 0], [0, 5], [2, 7], [3, 6]];
const clusterPoints = clusterCenters.flatMap(([x, y], group) =>
  Array.from({ length: 176 }, (_, i) => {
    const seed = group * 176 + i + 55000;
    const angle = random(seed) * Math.PI * 2;
    const radius = Math.sqrt(random(seed + 1900));
    return {
      x: x + Math.cos(angle) * radius * (108 + group % 3 * 12),
      y: y + Math.sin(angle) * radius * (68 + group % 2 * 14),
      drift: (random(seed + 3800) - .5) * 74,
      delay: random(seed + 5700) * .28,
      weight: (1 - radius) * .62 + .17,
      group,
    };
  }),
);

function constellations(ctx: Context, time: number) {
  drawField(ctx, time);
  ctx.setLineDash([1.5, 6]);
  for (const [index, [from, to]] of clusterLinks.entries()) {
    ctx.globalAlpha = (index < 8 ? .48 : .2) * ease((time - .33 - index * .023) / .4);
    line(ctx, [clusterCenters[from], clusterCenters[to]], "#94c3d6", 1.15);
  }
  ctx.setLineDash([]);
  for (const point of clusterPoints) {
    const settled = ease((time - point.delay) / .68);
    ctx.globalAlpha = point.weight * (.48 + settled * .52);
    dot(ctx, point.x + point.drift * (1 - settled), point.y - point.drift * .56 * (1 - settled), 1.35 + point.weight * 1.8, spectrum[point.group % spectrum.length]);
  }
  ctx.globalAlpha = .78;
  for (const [x, y] of clusterCenters) {
    dot(ctx, x, y, 4.5, "#b9e1e7");
  }
  ctx.globalAlpha = 1;
}

type Scene = (ctx: Context, time: number, phone: boolean) => void;

function mark(ctx: Context, phone: boolean, x: number, y: number, size: number, color: string, length = 1) {
  ctx.fillStyle = color;
  const w = size * (phone ? 2.05 : length);
  const h = size * (phone ? .72 * length : 1);
  const px = phone ? y * 2 : x;
  const py = phone ? x / 2 : y;
  ctx.fillRect(px - w / 2, py - h / 2, w, h);
}

// A diagonal chain leaves irregular gaps while carrying the pattern through the copy.
const formations = [
  [95, 457, 172, 188], [247, 453, 153, 149], [328, 271, 116, 85],
  [485, 485, 97, 69], [506, 328, 169, 104], [678, 232, 154, 98],
  [779, 412, 112, 86], [865, 185, 176, 130], [1045, 141, 202, 148],
  [1132, 365, 151, 132], [191, 113, 114, 77], [722, 72, 110, 68],
];

type Formation = "rows" | "layers" | "lessons";

function drawFormations(ctx: Context, time: number, phone: boolean, kind: Formation) {
  drawField(ctx, time);
  const layers = kind === "layers" ? 3 : 1;
  for (const [group, [cx, cy, width, height]] of formations.entries()) {
    const strength = .27 + .56 * Math.pow(Math.abs(cx - 600) / 600, .65);
    const columns = Math.round(width / 8);
    const rows = Math.round(height / 9);
    for (let layer = 0; layer < layers; layer++) {
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < columns; col++) {
          const seed = group * 1000 + row * columns + col;
          const grain = random(seed + 5100);
          const u = col / columns - .5;
          const v = row / rows - .5;
          if (u * u + v * v * .8 > .26 + grain * .07 || grain < .11) continue;

          const delay = random(group + 740) * .25 + col / columns * .16;
          const settled = ease((time - delay) / .59);
          const drift = (1 - settled) * (12 + 33 * strength);
          const wave = Math.sin(col * .57 + row * .22);
          const offset = (layer - 1) * (1 - settled) * 12;
          const x = cx + u * width + (grain - .5) * drift + (kind === "layers" ? offset : 0);
          const bend = kind === "lessons" ? 10 * wave + (group % 3 - 1) * u * 13 : 0;
          const y = cy + v * height + bend + (random(seed + 9100) - .5) * drift;
          const motif = row % 5 === 1 || (col % 7 === 2 && row % 5 < 3);
          const size = (1.5 + grain * 1.65) * (.73 + strength * .46);
          const color = kind === "lessons" ? "#e6c79b" : ["#a0a8f0", "#91c7e8", "#7bdbcf"][layer];
          ctx.globalAlpha = strength * (.4 + grain * .55) / layers;
          if (kind === "lessons" && motif) ctx.globalAlpha *= 1 + settled * .55;
          if (kind === "layers" && !motif) ctx.globalAlpha *= .58;
          mark(ctx, phone, x, y + (kind === "layers" ? offset * .63 + layer * .6 : 0), size, color, motif ? 1.8 : 1);
        }
      }
    }
  }
  ctx.globalAlpha = 1;
}

const recordOrder: Scene = (ctx, time, phone) => drawFormations(ctx, time, phone, "rows");
const sourceLayers: Scene = (ctx, time, phone) => drawFormations(ctx, time, phone, "layers");
const projectLessons: Scene = (ctx, time, phone) => drawFormations(ctx, time, phone, "lessons");

const wovenBands = ["#8294ce", "#83bfc8", "#c4acd9"];

const evidenceWeave: Scene = (ctx, time, phone) => {
  for (let strand = 0; strand < 45; strand++) {
    const family = strand % 3;
    const lane = Math.floor(strand / 3) - 7;
    for (let col = 0; col < 146; col++) {
      const t = col / 145;
      const edge = Math.pow(Math.abs(2 * t - 1), .75);
      const aligned = ease((time - t * .28 - family * .06) / .6);
      const angle = (t + family * .17) * Math.PI * 2;
      const y = 300 + lane * (33 + 6 * (1 - edge)) + Math.sin(angle) * (48 + 84 * edge);
      const drift = (1 - aligned) * Math.sin(t * 18 + strand * .57) * 22;
      ctx.globalAlpha = (.17 + .47 * edge) * (lane % 4 === 0 ? 1 : .7);
      mark(ctx, phone, -20 + t * 1240, y + drift, 1.65 + edge * .9, wovenBands[family], col % 5 === 0 ? 2 : 1);
    }
  }
  ctx.globalAlpha = 1;
};

const evidenceRoute: Scene = (ctx, time, phone) => {
  for (let col = 0; col < 142; col++) {
    const t = col / 141;
    const edge = Math.pow(Math.abs(2 * t - 1), .8);
    const primary = 23 - 10 * Math.sin((t - .5) * Math.PI);
    const reveal = ease((time - t * .7) / .28);
    for (let row = 0; row < 48; row++) {
      const y = 15 + row * 12 + edge * 44 * Math.sin(t * 12 + row * .27);
      const distance = Math.abs(row - primary);
      const route = 1 - ease(distance / 2.6);
      const alternatives = Math.abs(distance - (5 + 4 * Math.sin(t * Math.PI))) < 1.2;
      const valley = .6 + .4 * Math.sin(row * .72 + t * 11) ** 2;
      ctx.globalAlpha = (.19 + edge * .32) * valley + route * reveal * (.15 + edge * .37);
      mark(ctx, phone, 12 + t * 1176, y + (primary - row) * 3.8 * route * reveal,
        1.32 + edge * .9 + route * reveal * .65, route > .45 || alternatives ? "#97e1d4" : "#849dcc");
    }
  }
  ctx.globalAlpha = 1;
};

export const drawScene = {
  signal, layers, weave, path, records, contours, refraction, constellations,
  "record-order": recordOrder,
  "evidence-weave": evidenceWeave,
  "evidence-route": evidenceRoute,
  "source-layers": sourceLayers,
  "project-lessons": projectLessons,
  "landscape-memory": landscapeMemory,
  "archive-place": archivePlace,
  "planning-table": planningTable,
} satisfies Record<Concept, Scene>;
