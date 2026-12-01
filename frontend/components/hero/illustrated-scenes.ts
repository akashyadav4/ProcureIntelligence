type Context = CanvasRenderingContext2D;
type Point = [number, number];

const ink = "#829bab";
const paper = "#657c8c";
const pale = "#b1b4aa";
const water = "#456e79";

function shape(ctx: Context, points: Point[], fill: string | CanvasGradient, stroke?: string) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = .8;
    ctx.stroke();
  }
}

function stroke(ctx: Context, points: Point[], color: string, width = 1) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function ease(value: number) {
  const t = Math.max(0, Math.min(1, value));
  return t * t * (3 - 2 * t);
}

function grain(seed: number) {
  const n = Math.sin(seed * 127.1 + 31.7) * 43758.5453;
  return n - Math.floor(n);
}

const texture = Array.from({ length: 2600 }, (_, i) =>
  [grain(i) * 1200, grain(i + 2700) * 600, .4 + grain(i + 5400)] as const);

function surface(ctx: Context, top: string, bottom: string) {
  const color = ctx.createLinearGradient(0, 0, 1200, 600);
  color.addColorStop(0, top);
  color.addColorStop(1, bottom);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1200, 600);
}

function dust(ctx: Context) {
  ctx.fillStyle = "#b9c5bf30";
  for (const [x, y, size] of texture) ctx.fillRect(x, y, size, size);
}

function placed(ctx: Context, x: number, y: number, scale: number, phone: boolean, draw: () => void, angle = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * (phone ? 1.72 : 1), scale * (phone ? .78 : 1));
  ctx.rotate(angle);
  draw();
  ctx.restore();
}

function sheet(ctx: Context, width: number, height: number, color = paper) {
  shape(ctx, [[6, 9], [width + 11, 6], [width + 10, height + 9], [1, height + 13]], "#121e2b69");
  shape(ctx, [[0, 0], [width, 0], [width, height], [0, height]], color, "#a4b4be55");
}

function drawing(ctx: Context, width: number, height: number) {
  for (let x = 10; x < width; x += 12) stroke(ctx, [[x, 3], [x, height - 3]], "#b5d5df24");
  for (let y = 10; y < height; y += 12) stroke(ctx, [[3, y], [width - 3, y]], "#b5d5df24");
  stroke(ctx, [[12, height * .75], [width * .36, height * .3], [width * .66, height * .53], [width - 10, height * .21]], "#b6d9de95", 1.7);
}

function reportLines(ctx: Context, width: number, height: number) {
  for (let y = 10; y < height - 6; y += 5) {
    stroke(ctx, [[8, y], [width - 8 - (y % 3) * width * .13, y]], "#243b4e76");
  }
}

function bridge(ctx: Context, height: number, build = 1) {
  const top = -height;
  const supports = ease(build / .42);
  for (const x of [-58, 54]) {
    const front = 41 + (top + 13 - 41) * supports;
    const side = 35 + (top + 8 - 35) * supports;
    shape(ctx, [[x, front], [x + 12, side], [x + 12, 35], [x, 41]], "#3c5262");
    shape(ctx, [[x - 7, side], [x, front], [x, 41], [x - 7, 35]], "#697e87");
  }
  const deck = ease((build - .28) / .47);
  ctx.save();
  ctx.translate(0, -25 * (1 - deck));
  ctx.globalAlpha *= deck;
  shape(ctx, [[-106, top + 17], [91, top - 28], [109, top - 11], [-88, top + 35]], "#4c626f");
  shape(ctx, [[-106, top + 11], [91, top - 34], [109, top - 17], [-88, top + 28]], pale, "#c5ccc277");
  stroke(ctx, [[-97, top + 18], [100, top - 25]], "#e1d9bda0", 1.4);
  ctx.restore();

  const rails = ease((build - .67) / .33);
  ctx.save();
  ctx.globalAlpha *= rails;
  for (let x = -96; x < 102; x += 17) {
    const y = top + 10 - (x + 96) * .226;
    stroke(ctx, [[x, y], [x, y - 10 * rails]], "#9aadb0", 1.1);
  }
  stroke(ctx, [[-96, top], [-96 + 196 * rails, top - 44 * rails]], ink, 1.6);
  ctx.restore();
}

function school(ctx: Context, rise: number) {
  for (const x of [-63, 0, 63]) {
    const y = x * .16;
    shape(ctx, [[x - 26, y], [x + 23, y + 12], [x + 23, y + 43], [x - 26, y + 30]], "#a0a393");
    shape(ctx, [[x + 23, y + 12], [x + 47, y - 5], [x + 47, y + 25], [x + 23, y + 43]], "#576d75");
    shape(ctx, [[x - 29, y], [x - 7, y - rise], [x + 47, y - 5], [x + 23, y + 12]], "#b8b8a6", "#d2cdb580");
    shape(ctx, [[x - 29, y], [x - 7, y - rise], [x + 23, y + 12]], "#778d91");
    for (let pane = 0; pane < 3; pane++) {
      const px = x - 20 + pane * 13;
      const py = y + 9 + pane * 3;
      shape(ctx, [[px, py], [px + 7, py + 2], [px + 7, py + 12], [px, py + 10]], "#3d596a");
    }
  }
}

function channel(ctx: Context, height: number) {
  const base: Point[] = [[-82, 15], [-35, -23], [14, -12], [48, -36], [82, -22]];
  stroke(ctx, base.map(([x, y]) => [x, y + height]), "#273c4b", 32);
  stroke(ctx, base, pale, 28);
  stroke(ctx, base, water, 18);
  stroke(ctx, base.map(([x, y]) => [x, y - 2]), "#95b7b7", 1.2);
}

function landscapePoint([x, y]: Point, phone: boolean): Point {
  return phone ? [y * 2, x * .5] : [x, y];
}

function riverCenter(x: number) {
  return 300 + 94 * Math.sin(x / 1200 * 5.5 - .7);
}

function terrain(ctx: Context, phone: boolean, time: number) {
  surface(ctx, "#f4f9f3", "#e0efdf");
  const project = (point: Point) => landscapePoint(point, phone);
  const bank = (t: number) => riverCenter(t * 1200);
  const ribbon = (offset: number, width: number) => Array.from({ length: 81 }, (_, i) => {
    const t = i / 80;
    return project([t * 1200, bank(t) + offset + width * Math.sin(t * 19 + offset)]);
  });
  for (let row = -3; row < 17; row++) {
    const contour: Point[] = Array.from({ length: 51 }, (_, i) => {
      const t = i / 50;
      return project([t * 1200, row * 46 + 32 * Math.sin(t * 8 + row * .21) + 23 * Math.cos(t * 13)]);
    });
    shape(ctx, [...contour, ...contour.toReversed().map(([x, y]): Point => phone ? [x + 28, y] : [x, y + 17])],
      row % 3 ? "#8abc831b" : "#a9c99826");
    stroke(ctx, contour, "#90a77a33", .85);
  }

  const waterSurface = ctx.createLinearGradient(0, 30, 1200, 540);
  waterSurface.addColorStop(0, "#99dbed");
  waterSurface.addColorStop(.48, "#5bb7dc");
  waterSurface.addColorStop(1, "#79cadd");
  shape(ctx, [...ribbon(-41, 3), ...ribbon(41, 4).reverse()], "#8bb87686");
  shape(ctx, [...ribbon(-34, 3), ...ribbon(34, 4).reverse()], waterSurface);
  stroke(ctx, ribbon(-31, 3), "#f5fbebaa", 1.5);
  stroke(ctx, ribbon(33, 4), "#e7f5ebac", 1.1);

  for (let i = 0; i < 62; i++) {
    const t = grain(i + 710) * .93 + time * .022;
    const offset = (grain(i + 860) - .5) * 54;
    const end = t + .007 + grain(i + 810) * .016;
    stroke(ctx, [project([t * 1200, bank(t) + offset]), project([end * 1200, bank(end) + offset])],
      i % 7 === 0 ? "#f7fcffab" : "#f7fcff6b", .8);
  }

  for (let i = 0; i < 270; i++) {
    const x = grain(i + 90) * 1200;
    const y = grain(i + 900) * 600;
    const t = x / 1200;
    const distance = Math.abs(y - bank(t));
    if (distance < 43 || (distance > 92 && Math.sin(x * .024 + y * .033) < .26)) continue;
    const [px, py] = project([x, y]);
    const size = 2 + grain(i + 600) * 4;
    ctx.beginPath();
    ctx.ellipse(px + 3, py + 3, size * (phone ? 1.75 : 1.12), size * .57, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#55724d35";
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(px, py, size * (phone ? 1.65 : 1), size * .67, 0, 0, Math.PI * 2);
    ctx.fillStyle = ["#6c9b63", "#4e835f", "#95aa63", "#6c9c73"][i % 4];
    ctx.fill();
  }
}

const evidenceGold = "#dcc495";

function registrationMark(ctx: Context, x: number, y: number, matched: boolean) {
  ctx.beginPath();
  ctx.arc(x, y, 4.5, matched ? 0 : .8, matched ? Math.PI * 2 : Math.PI * 1.55);
  ctx.strokeStyle = matched ? evidenceGold : "#9eafbb";
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function archivePlace(ctx: Context, time: number, phone: boolean) {
  surface(ctx, "#434b56", "#303e4e");
  const sheets = phone
    ? [[-80, 20, 1.8, -.13], [450, 37, 2, .13], [30, 163, 2.55, -.11], [512, 264, 2.5, .16], [-90, 359, 2.5, -.16], [494, 430, 2.9, .1]]
    : [[-36, 82, 1.8, -.15], [340, -100, 1.76, .18], [804, -27, 1.75, .12], [140, 319, 1.95, -.15], [524, 203, 2.2, .13], [881, 378, 1.9, -.16]];
  sheets.forEach(([x, y, scale, angle], i) => {
    placed(ctx, x, y, scale, phone, () => {
      sheet(ctx, 275, 154, i % 2 ? "#536675" : "#465c70");
      drawing(ctx, 275, 154);
      shape(ctx, [[213, 0], [275, 0], [275, 154], [236, 123]], "#8696a227");
      stroke(ctx, [[213, 0], [236, 123], [275, 154]], "#a3afba63");
    }, angle);
  });

  const forms = phone ? [[852, 109], [290, 477], [911, 495]] : [[1014, 161], [179, 437], [1016, 475]];
  forms.forEach(([x, y], i) => {
    const fold = .22 + ease((time - i * .27) / .25) * .78;
    placed(ctx, x, y, i === 2 ? 1 : 1.24, phone, () => {
      placed(ctx, -106, 5, 1, false, () => {
        sheet(ctx, 211, 69, "#8795a0");
        drawing(ctx, 211, 69);
        const profile: Point[] = [[14, 48], [59, 26], [103, 35], [151, 19], [196, 27]];
        const spread = (1 - fold) * 15;
        for (const [index, color] of ["#89c2d1", "#b2accd"].entries()) {
          ctx.globalAlpha = .42;
          stroke(ctx, profile.map(([px, py]) => [px, py + spread * (index ? -1 : 1)]), color, 1.25);
        }
        ctx.globalAlpha = fold * .72;
        stroke(ctx, profile, evidenceGold, 1.35);
        ctx.globalAlpha = 1;
      }, -.13);
      if (i === 0) bridge(ctx, 38 * fold);
      else if (i === 1) channel(ctx, 18 * fold);
      else school(ctx, 39 * fold);
    });
  });
  dust(ctx);
}

function aerial(ctx: Context, width: number, height: number) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();
  ctx.fillStyle = "#6b8075";
  ctx.fillRect(0, 0, width, height);
  for (let i = 0; i < 52; i++) {
    const x = grain(i + 321) * width;
    const y = grain(i + 421) * height;
    const size = 5 + grain(i + 521) * 18;
    shape(ctx, [[x, y], [x + size, y - 4], [x + size + 7, y + 9], [x + 4, y + 14]],
      ["#809583", "#9a9c79", "#516e66"][i % 3]);
  }
  stroke(ctx, [[-6, 17], [width * .32, 28], [width * .63, 12], [width + 8, 29]], "#426e78", 14);
  stroke(ctx, [[width * .5, -10], [width * .54, height + 6]], "#a9aa8a", 3);
  stroke(ctx, [[width * .5, 16], [width * .54, 31]], "#d0c9a4", 4);
  ctx.restore();
}

function openReport(ctx: Context, time: number) {
  sheet(ctx, 202, 105, "#9aabac");
  ctx.save();
  ctx.translate(108, 11);
  aerial(ctx, 84, 64);
  const inspected = ease((time - .6) / .4);
  ctx.globalAlpha = inspected * .78;
  registrationMark(ctx, 44, 24, true);
  registrationMark(ctx, 63, 16, false);
  ctx.restore();
  reportLines(ctx, 97, 103);
  stroke(ctx, [[101, 2], [101, 103]], "#415466", 2);
  const turn = ease(time);
  const edge = 101 + Math.cos(turn * Math.PI) * 99;
  const curl = Math.sin(turn * Math.PI) * 32;
  const left = Math.min(edge, 101);
  const width = Math.abs(edge - 101);
  shape(ctx, [[101, 1], [edge, 1 - curl], [edge, 104 - curl], [101, 105]],
    turn < .5 ? "#b1bab2" : "#8e9d9d", "#ced3c180");
  if (width > 6) {
    for (let y = 11; y < 92; y += 6) {
      stroke(ctx, [[left + 3, y - (turn > .5 ? curl : 0)], [left + width - 3, y - (turn < .5 ? curl : 0)]], "#4b626d70");
    }
  }
}

export function planningTable(ctx: Context, time: number, phone: boolean) {
  surface(ctx, "#343f46", "#263743");
  for (let y = 18; y < 600; y += 23) {
    stroke(ctx, [[0, y], [1200, y - 11]], "#8b9a9c17");
  }

  const plans = phone
    ? [[-86, 32, 1.94, -.13], [487, 124, 2.12, .13], [110, 265, 2.7, -.13], [493, 405, 2.18, .15], [-32, 486, 1.89, -.13]]
    : [[-54, -24, 1.66, .18], [211, 209, 2.4, -.18], [671, 56, 1.62, .16], [639, 326, 2.03, -.1], [993, 374, 1.48, .15]];
  plans.forEach(([x, y, scale, angle], i) => {
    placed(ctx, x, y, scale, phone, () => {
      sheet(ctx, 252, 133, i % 2 ? "#496276" : "#566b77");
      drawing(ctx, 252, 133);
      if (i === 2 || i === 4) {
        ctx.save();
        ctx.translate(131, 19);
        sheet(ctx, 106, 89, "#a5afa6");
        ctx.translate(7, 7);
        aerial(ctx, 92, 74);
        ctx.restore();
      }
    }, angle);
  });

  const [reportX, reportY] = phone ? [395, 62] : [859, 113];
  placed(ctx, reportX, reportY, 1.2, phone, () => openReport(ctx, time / .32), .12);
  const [overlayX, overlayY] = phone ? [478, 478] : [71, 380];
  const settled = ease((time - .36) / .29);
  placed(ctx, overlayX + (1 - settled) * 39, overlayY - (1 - settled) * 20, 1.22, phone, () => {
    ctx.globalAlpha = .57;
    sheet(ctx, 190, 104, "#5b8e9c");
    drawing(ctx, 190, 104);
    ctx.globalAlpha = settled * .85;
    registrationMark(ctx, 69, 31, true);
    registrationMark(ctx, 123, 55, true);
    registrationMark(ctx, 168, 31, false);
    ctx.globalAlpha = 1;
    for (let i = 0; i < 3; i++) {
      shape(ctx, [[9 + i * 24, 113], [26 + i * 24, 115], [24 + i * 24, 132], [7 + i * 24, 128]], ["#8d8e83", "#728996", "#a19276"][i]);
    }
  }, -.15 + (1 - settled) * .17);
  const [modelX, modelY] = phone ? [284, 502] : [269, 482];
  const opened = ease((time - .7) / .29);
  placed(ctx, modelX, modelY, .96, phone, () => {
    placed(ctx, -75, 11, 1, false, () => sheet(ctx, 177, 55, "#81939a"), -.12);
    school(ctx, 7 + 27 * opened);
  });
  dust(ctx);
}

const crossing = 974;
const crossingBank = (offset: number): Point => [crossing + offset * .36, riverCenter(crossing) + offset];

const townCrossing = 207;
const townBank = (offset: number): Point => [townCrossing - offset * .46, riverCenter(townCrossing) + offset];
const villageJunction: Point = [952, 136];
const highwayJunction: Point = [1050, 442];
const villageRoad: Point[] = [[1112, 126], villageJunction, [897, 133], [720, 116], [538, 98], [356, 96], [258, 102], [199, 113], [80, 113]];
const oldBridge: [Point, Point] = [townBank(-45), townBank(45)];
const northBridgeRoad: Point[] = [[199, 113], [199, 218], townBank(-77), oldBridge[0]];
const southBridgeRoad: Point[] = [oldBridge[1], townBank(69), [222, 444], [245, 478], [287, 494]];
const townExit: Point[] = [[287, 494], [331, 501], [378, 510], [430, 515]];
const highway: Point[] = [townExit[townExit.length - 1], [550, 519], [690, 518], [844, 495], highwayJunction, [1230, 395]];
const eastNorth: Point[] = [villageJunction, [940, 151], crossingBank(-72), crossingBank(-46)];
const eastSouth: Point[] = [crossingBank(46), crossingBank(82), [1012, 394], highwayJunction];

const townStreets: Point[][] = [
  [[92, 113], [92, 76], [165, 76], [165, 113]],
  [[105, 113], [105, 148], [153, 148], [199, 148]],
  [[222, 444], [164, 444], [164, 542], [282, 542], [282, 492]],
  [[164, 470], [215, 470], [239, 470]],
  [[164, 505], [216, 505], [251, 505], [282, 505]],
];

function roundRoad(road: Point[], radius = 14): Point[] {
  return road.flatMap((point, i) => {
    if (i === 0 || i === road.length - 1) return [point];
    const toward = ([x, y]: Point): Point => {
      const fraction = Math.min(.45, radius / Math.hypot(x - point[0], y - point[1]));
      return [point[0] + (x - point[0]) * fraction, point[1] + (y - point[1]) * fraction];
    };
    const start = toward(road[i - 1]);
    const end = toward(road[i + 1]);
    return [0, .25, .5, .75, 1].map((t): Point => {
      const u = 1 - t;
      return [
        u * u * start[0] + 2 * u * t * point[0] + t * t * end[0],
        u * u * start[1] + 2 * u * t * point[1] + t * t * end[1],
      ];
    });
  });
}

function crossingRoad(ctx: Context, road: Point[], width: number) {
  stroke(ctx, road, "#a1a394", width + 4);
  stroke(ctx, road, "#59696a", width);
  ctx.setLineDash([5, 6]);
  stroke(ctx, road, "#c1bc9c", 1.15);
  ctx.setLineDash([]);
}

function roadProgress(road: Point[], progress: number): Point[] {
  if (progress <= 0) return [road[0]];
  if (progress >= 1) return road;
  const lengths = road.slice(1).map(([x, y], i) => Math.hypot(x - road[i][0], y - road[i][1]));
  let remaining = progress * lengths.reduce((sum, length) => sum + length, 0);
  for (const [i, length] of lengths.entries()) {
    if (remaining <= length) {
      const [x, y] = road[i];
      const [nextX, nextY] = road[i + 1];
      const fraction = remaining / length;
      return [...road.slice(0, i + 1), [x + (nextX - x) * fraction, y + (nextY - y) * fraction]];
    }
    remaining -= length;
  }
  return road;
}

function roadSurvey(ctx: Context, road: Point[], width: number, build: number) {
  if (build >= 1) return;
  ctx.save();
  ctx.globalAlpha = 1 - build * .65;
  stroke(ctx, road, "#49798722", width + 2);
  ctx.setLineDash([4, 4]);
  stroke(ctx, road, "#3a7181", 1.5);
  ctx.setLineDash([]);
  for (const [x, y] of [road[0], road[road.length - 1]]) {
    stroke(ctx, [[x - 3, y], [x + 3, y]], "#3a7181");
    stroke(ctx, [[x, y - 3], [x, y + 3]], "#3a7181");
  }
  ctx.restore();
}

function bridgeSpan(ctx: Context, banks: readonly [Point, Point], roadWidth: number, build: number) {
  const [start, end] = banks;
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  const across: Point = [-dy / length, dx / length];
  const edge = (t: number, offset = 0, rise = 0): Point => [
    start[0] + dx * t + across[0] * offset,
    start[1] + dy * t + across[1] * offset - rise,
  ];
  const width = roadWidth / 2;
  const supports = ease(build / .38);
  const deck = ease((build - .3) / .45);
  const rails = ease((build - .68) / .32);
  if (supports > 0) {
    ctx.save();
    ctx.globalAlpha *= supports;
    for (const t of [0, 1]) {
      stroke(ctx, [edge(t, -width - 1.5, -2), edge(t, width + 1.5, -2)], "#8d9d99", 2);
    }
    ctx.restore();
  }
  if (build < 1) {
    ctx.globalAlpha = 1 - ease(build);
    ctx.setLineDash([3, 4]);
    stroke(ctx, [edge(0, -width), edge(1, -width), edge(1, width), edge(0, width), edge(0, -width)], "#356578", 1.3);
    for (const t of [.14, .32, .5, .68, .86]) {
      stroke(ctx, [edge(t - .08, -width), edge(t + .08, width), edge(t + .08, -width)], "#47778d", 1);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
  for (const t of [.33, .67]) {
    stroke(ctx, [edge(t, width + 3, -9), edge(t, width + 3, -9 + 12 * supports)], "#8d9d99", 5 * supports + .01);
  }
  if (deck > 0) {
    const rise = 12 * (1 - deck);
    const overlap = 2 / length;
    stroke(ctx, [edge(overlap, 2, rise - 3), edge(1 - overlap, 2, rise - 3)], "#303f48", roadWidth + 2);
    const deckLine = [edge(-overlap, 0, rise), edge(1 + overlap, 0, rise)];
    stroke(ctx, deckLine, "#a09c88", roadWidth + 4);
    stroke(ctx, deckLine, "#59696a", roadWidth);
    ctx.setLineDash([5, 6]);
    stroke(ctx, deckLine, "#c1bc9c", 1.15);
    ctx.setLineDash([]);
  }
  if (rails > 0) {
    for (const side of [-1, 1]) {
      stroke(ctx, [edge(.035, (width + 1) * side, 1), edge(.035 + .93 * rails, (width + 1) * side, 1)], "#c4cbb9", 1.35);
    }
  }
}

type Drawing = "elevation" | "plan" | "local-road" | "highway";

function sourceDocument(ctx: Context, source: Drawing) {
  ctx.translate(-29, -20);
  const road = source === "local-road" || source === "highway";
  sheet(ctx, 58, 40, road ? "#a9c4ab" : source === "elevation" ? "#cfbb91" : "#87adcc");
  if (road) {
    const route: Point[] = source === "highway" ? [[7, 27], [23, 21], [52, 18]] : [[7, 29], [23, 18], [36, 23], [52, 14]];
    stroke(ctx, route, "#476c67", source === "highway" ? 8 : 5);
    stroke(ctx, route, "#a9c4ab", source === "highway" ? 5.5 : 3);
    ctx.setLineDash([2, 2]);
    stroke(ctx, route, "#476c67", .8);
    ctx.setLineDash([]);
  } else if (source === "elevation") {
    // Side elevation of the existing crossing.
    stroke(ctx, [[7, 19], [51, 19]], "#34596e", 2);
    stroke(ctx, [[7, 15], [51, 15]], "#34596e", .75);
    for (const x of [9, 21, 38, 49]) {
      stroke(ctx, [[x, 15], [x, 19]], "#34596e", .65);
    }
    for (const x of [20, 38]) {
      stroke(ctx, [[x, 20], [x, 31]], "#34596e", 1.8);
    }
    stroke(ctx, [[6, 30], [13, 30], [17, 34], [42, 34], [46, 30], [52, 30]], "#557481", .85);
  } else {
    // Deck plan and pier locations use the same span as the elevation.
    shape(ctx, [[8, 15], [50, 15], [50, 27], [8, 27]], "#45698138", "#36566b");
    for (const x of [20, 38]) {
      stroke(ctx, [[x, 12], [x, 30]], "#36566b", 1.4);
    }
    ctx.setLineDash([2, 2]);
    stroke(ctx, [[8, 21], [50, 21]], "#36566b", .8);
    ctx.setLineDash([]);
    stroke(ctx, [[8, 33], [50, 33]], "#36566b", .7);
    for (const x of [8, 20, 38, 50]) stroke(ctx, [[x, 31], [x, 35]], "#36566b", .7);
  }
  ctx.fillStyle = "#344f63";
  ctx.fillRect(8, 5, source === "elevation" ? 12 : 18, 2);
}

function projectArchive(ctx: Context, opened: number) {
  const pages = [
    { x: -49, y: -35, angle: -.15, color: "#647f92" },
    { x: -36, y: -10, angle: -.06, color: "#91a5ab" },
    { x: -23, y: 18, angle: .06, color: "#c3c4ad" },
  ];
  pages.forEach(({ x, y, angle, color }, index) => {
    placed(ctx, -48 + (x + 48) * opened, -22 + (y + 22) * opened, 1, false, () => {
      sheet(ctx, 94, 45, color);
      if (index < 2) {
        drawing(ctx, 94, 45);
        stroke(ctx, [[9, 8], [28, 8]], "#d3e4de8c");
      } else {
        ctx.fillStyle = "#586c70";
        ctx.fillRect(9, 6, 24, 3);
        reportLines(ctx, 94, 40);
      }
    }, angle * opened);
  });
}

function siteBuilding(ctx: Context, x: number, y: number, width: number, depth: number, height: number, roof: string) {
  const footprint: Point[] = [[x, y], [x + width, y - 8], [x + width + depth, y + 7], [x + depth, y + 15]];
  const [left, back, right, front] = footprint;
  const top = ([px, py]: Point): Point => [px, py - height];
  shape(ctx, footprint.map(([px, py]) => [px + 6, py + 4]), "#17293065");
  shape(ctx, [left, front, top(front), top(left)], "#9c9184");
  shape(ctx, [front, right, top(right), top(front)], "#e0c6a1");
  shape(ctx, [left, back, right, front].map(top), roof, "#cad0b86a");
  for (let floor = 5; floor < height - 3; floor += 8) {
    for (let dx = 5; dx < width - 4; dx += 8) {
      const px = front[0] + dx;
      const py = front[1] - height + floor - dx * 8 / width;
      shape(ctx, [[px, py], [px + 4, py - .4], [px + 4, py + 3], [px, py + 3.4]],
        (floor + dx) % 5 ? "#3b5b69" : "#d7bc8d");
    }
  }
  stroke(ctx, [top(front), top(right)], "#d0d1ba86", 1.2);
}

function townDistricts(ctx: Context, project: (point: Point) => Point, phone: boolean) {
  const blocks = [
    [95, 79, 67, 30], [108, 117, 86, 28], [170, 75, 62, 33],
    [168, 448, 46, 19], [168, 474, 60, 27], [168, 509, 51, 29], [224, 509, 54, 29],
    [267, 435, 62, 42], [293, 512, 50, 30],
  ];
  for (const [x, y, width, depth] of blocks) {
    const block: Point[] = [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]];
    shape(ctx, block.map(project),
      "#d5be8c70", "#c4b79848");
  }

  const park: Point[] = [[228, 509], [275, 509], [275, 537], [228, 537]];
  shape(ctx, park.map(project), "#91bb75", "#a2a184");
  stroke(ctx, ([[231, 531], [246, 520], [272, 516]] satisfies Point[]).map(project), "#b6a989", 2);
  for (const point of [[232, 514], [242, 533], [255, 529], [267, 525], [157, 143], [190, 142]] satisfies Point[]) {
    const [x, y] = project(point);
    ctx.fillStyle = "#516e56";
    ctx.beginPath();
    ctx.ellipse(x, y, phone ? 6 : 3.8, 3.1, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const buildings = [
    [99, 83, 15, 17, 8, "#bd775e"], [120, 83, 16, 17, 9, "#a29883"], [142, 83, 15, 17, 8, "#8a9994"],
    [114, 120, 26, 18, 11, "#bd8c64"], [169, 119, 21, 17, 9, "#89938a"],
    [174, 79, 50, 22, 13, "#6793a3"],
    [172, 449, 34, 15, 14, "#9a8876"], [173, 477, 23, 18, 19, "#6793a3"],
    [201, 477, 20, 18, 12, "#a39483"], [173, 511, 40, 11, 15, "#929994"],
    [173, 525, 15, 10, 10, "#be795e"], [193, 525, 18, 10, 10, "#a29680"],
    [275, 442, 46, 11, 19, "#719cab"], [275, 453, 12, 19, 18, "#879695"],
    [309, 453, 12, 19, 18, "#879695"], [293, 517, 40, 20, 15, "#a3937d"],
  ] as const;
  for (const [x, y, width, depth, height, color] of buildings) {
    const ground = ([[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]] satisfies Point[]).map(project);
    const roof = ground.map(([px, py]): Point => [px + (phone ? 4 : -3), py - (phone ? .53 : .78) * height]);
    shape(ctx, ground.map(([px, py]) => [px + (phone ? 7 : 4), py + 4]), "#182b3280");
    const right = phone ? 2 : 1;
    const front = phone ? 3 : 2;
    shape(ctx, [ground[right], ground[front], roof[front], roof[right]], "#938f87");
    const side = phone ? 0 : 3;
    shape(ctx, [ground[front], ground[side], roof[side], roof[front]], "#ddc5a5");
    shape(ctx, roof, color, "#ccd0b970");
    const [ax, ay] = roof[side];
    const [bx, by] = roof[front];
    stroke(ctx, [[ax, ay + 1], [bx, by + 1]], "#dad0b594", .8);
    for (let i = .19; i < .91; i += .21) {
      const px = ax + (bx - ax) * i;
      const py = ay + (by - ay) * i;
      stroke(ctx, [[px, py + 3], [px, py + (height > 13 ? 8 : 5)]], "#526769", phone ? 1.6 : 2);
    }
  }
}

function regionalHighway(ctx: Context, road: Point[], spur: Point[], build: number, phone: boolean) {
  const width = phone ? 28 : 27;
  const spurWidth = phone ? 15 : 11;
  const junction = road[road.length - 2];
  const back = road.slice(0, -2);
  const exit = road[road.length - 1];
  const trim = ([x, y]: Point, gap: number): Point => {
    const fraction = gap / Math.hypot(x - junction[0], y - junction[1]);
    return [junction[0] + (x - junction[0]) * fraction, junction[1] + (y - junction[1]) * fraction];
  };
  const gap = 14 * ease(build / .2);
  const lanes = build > 0
    ? [[...back, trim(back[back.length - 1], gap)], [trim(exit, gap), exit]]
    : [road];
  const paved = roadProgress(spur, build);
  stroke(ctx, road, "#a09e8b", width + 4);
  if (build > 0) stroke(ctx, paved, "#a09e8b", spurWidth + 4);
  stroke(ctx, road, "#505e65", width);
  if (build > 0) stroke(ctx, paved, "#505e65", spurWidth);
  ctx.setLineDash([6, 6]);
  for (const lane of lanes) {
    for (const offset of [-8, 8]) {
      stroke(ctx, lane.map(([x, y]) => phone ? [x + offset, y] : [x, y + offset]), "#cdd1bf", .95);
    }
  }
  ctx.setLineDash([]);
  for (const lane of lanes) stroke(ctx, lane, "#bcb597", 3.4);

  const marked = paved.filter(([x, y]) => Math.hypot(x - junction[0], y - junction[1]) >= 22);
  if (marked.length > 1) {
    ctx.setLineDash([5, 6]);
    stroke(ctx, marked, "#c1bc9c", 1.15);
    ctx.setLineDash([]);
  }
}

function village(ctx: Context, variant: number) {
  shape(ctx, [[-52, 5], [-22, -17], [36, -20], [54, 12], [27, 34], [-44, 30]], "#9dc98178");
  siteBuilding(ctx, -40, 3, 20, 9, 10, "#c98263");
  siteBuilding(ctx, 11, -5, 24, 10, 12, variant === 1 ? "#c49a63" : "#689aaa");
  if (variant !== 0) siteBuilding(ctx, -16, -15, 19, 8, 10, "#9f9781");
}

function vehicle(ctx: Context, route: Point[], time: number, color: string, phone: boolean) {
  const sections = route.slice(1).map(([x, y], i) => Math.hypot(x - route[i][0], y - route[i][1]));
  let distance = ease(time) * sections.reduce((sum, length) => sum + length, 0);
  for (const [i, length] of sections.entries()) {
    if (distance > length && i < sections.length - 1) {
      distance -= length;
      continue;
    }
    const [x, y] = route[i];
    const [nextX, nextY] = route[i + 1];
    const t = Math.min(1, distance / length);
    ctx.save();
    ctx.translate(x + (nextX - x) * t, y + (nextY - y) * t);
    ctx.rotate(Math.atan2(nextY - y, nextX - x));
    ctx.fillStyle = "#152a33";
    ctx.fillRect(-10, -3.5, 21, 9);
    ctx.fillStyle = color;
    ctx.fillRect(-9, -4, phone ? 22 : 19, 8);
    ctx.fillStyle = "#355365";
    ctx.fillRect(phone ? 8 : 5, -3, 3, 6);
    ctx.restore();
    break;
  }
}

function liftDocument(ctx: Context, from: Point, to: Point, source: Drawing, time: number, start: number, depart: number, arrive: number, phone: boolean) {
  if (time <= start || time >= arrive) return;
  const open = ease((time - start) / (depart - start));
  const travel = (time - depart) / (arrive - depart);
  const rise = (phone ? 18 : 24) * open;
  const raised: Point = [from[0], from[1] - rise];
  ctx.save();
  ctx.globalAlpha = open * (1 - ease(travel * 3));
  stroke(ctx, [from, raised], "#547477", 1.1);
  ctx.beginPath();
  ctx.ellipse(from[0], from[1], 4, 2.5, 0, 0, Math.PI * 2);
  ctx.strokeStyle = "#977236";
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.restore();

  if (time < depart) {
    ctx.save();
    ctx.globalAlpha = open;
    placed(ctx, ...raised, .42 + .26 * open, phone, () => sourceDocument(ctx, source));
    ctx.restore();
  } else {
    documentTrip(ctx, raised, to, travel, source, phone);
  }
}

function documentTrip(ctx: Context, from: Point, to: Point, progress: number, source: Drawing, phone: boolean) {
  const travel = ease(progress / .84);
  const absorbed = ease((progress - .76) / .24);
  const arc = Math.sin(travel * Math.PI);
  const x = from[0] + (to[0] - from[0]) * travel;
  const y = from[1] + (to[1] - from[1]) * travel - arc * (phone ? 12 : 37);
  ctx.save();
  ctx.globalAlpha = 1 - absorbed;
  placed(ctx, x, y, .68 + arc * .12 - absorbed * .44, phone, () => {
    sourceDocument(ctx, source);
    stroke(ctx, [[1, 3], [57, 3]], "#977236", 2.4);
  }, arc * .23);
  ctx.restore();

  const pulse = Math.sin(ease((progress - .76) / .24) * Math.PI);
  ctx.save();
  ctx.globalAlpha = pulse * .78;
  ctx.beginPath();
  ctx.ellipse(to[0], to[1], 9 + 19 * absorbed, 5 + 10 * absorbed, 0, 0, Math.PI * 2);
  ctx.strokeStyle = evidenceGold;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.restore();
}

export function landscapeMemory(ctx: Context, time: number, phone: boolean) {
  terrain(ctx, phone, time);
  dust(ctx);
  const project = (point: Point) => landscapePoint(point, phone);
  const roadStart = .16;
  const roadsComplete = .36;
  const bridgeStart = .57;
  const bridgeComplete = .79;
  const approachBuild = ease((time - roadStart) / (roadsComplete - roadStart));
  const bridgeBuild = ease((time - bridgeStart) / (bridgeComplete - bridgeStart));
  const roadWidth = phone ? 15 : 11;
  const northApproach = roundRoad(eastNorth, 32).map(project);
  const southApproach = roundRoad(eastSouth.toReversed(), 32).map(project);
  const villageDeparture = roundRoad([[1128, 103], villageRoad[0], villageJunction], 32).map(project);
  const roadToTown = [...villageDeparture, ...roundRoad(villageRoad.slice(1, -1), 52).slice(1).map(project)];
  const northStreet = roundRoad(northBridgeRoad, 37).map(project);
  const southStreet = roundRoad(southBridgeRoad, 32).map(project);
  const exitStreet = roundRoad(townExit, 34).map(project);
  const regionalRoad = [...roundRoad(highway.slice(0, -1), 64), highway[highway.length - 1]].map(project);
  const taperStart = project(townExit[townExit.length - 2]);
  const taperEnd = regionalRoad[0];
  const span = [project(oldBridge[0]), project(oldBridge[1])] as const;

  townDistricts(ctx, project, phone);
  const villages = [
    { center: [836, 78], lane: [[840, 99], [850, 110], [840, 125]] },
    { center: [979, 64], lane: [[980, 84], [968, 103], villageJunction] },
    { center: [1125, 83], lane: [] },
  ] satisfies { center: Point; lane: Point[] }[];
  villages.forEach(({ center, lane }, index) => {
    placed(ctx, ...project(center), phone ? .72 : 1, phone, () => village(ctx, index));
    if (lane.length === 0) return;
    const approach = roundRoad(lane, 7).map(project);
    stroke(ctx, approach, "#999b83", phone ? 6 : 4.5);
    stroke(ctx, approach, "#68716c", phone ? 4 : 3);
  });

  for (const street of townStreets) {
    const lane = roundRoad(street, 8).map(project);
    stroke(ctx, lane, "#aaa58c", phone ? 7 : 5.5);
    stroke(ctx, lane, "#62706e", phone ? 4.5 : 3.6);
  }
  const townMainStreet = [...roadToTown, project(villageRoad[villageRoad.length - 1])];
  const pavedNorth = roadProgress(northApproach, approachBuild);
  stroke(ctx, townMainStreet, "#a09c88", phone ? 11 : 9);
  if (approachBuild > 0) stroke(ctx, pavedNorth, "#a09c88", roadWidth + 4);
  stroke(ctx, townMainStreet, "#68716c", phone ? 8 : 6);
  if (approachBuild > 0) {
    stroke(ctx, pavedNorth, "#59696a", roadWidth);
    ctx.setLineDash([5, 6]);
    const [junctionX, junctionY] = northApproach[0];
    const markedNorth = pavedNorth.filter(([x, y]) => Math.hypot(x - junctionX, y - junctionY) > 8);
    stroke(ctx, markedNorth, "#c1bc9c", 1.15);
    ctx.setLineDash([]);
  }
  for (const street of [northStreet, southStreet, exitStreet]) crossingRoad(ctx, street, roadWidth);
  const taper = (startWidth: number, endWidth: number): Point[] =>
    [1, -1].flatMap((side): Point[] => {
      const offset = ([x, y]: Point, width: number): Point =>
        phone ? [x + side * width / 2, y] : [x, y + side * width / 2];
      const edges = [offset(taperStart, startWidth), offset(taperEnd, endWidth)];
      return side === 1 ? edges : edges.reverse();
    });
  shape(ctx, taper(roadWidth + 4, phone ? 32 : 31), "#a09e8b");
  shape(ctx, taper(roadWidth, phone ? 28 : 27), "#505e65");
  stroke(ctx, [taperStart, taperEnd], "#bcb597", 1.4);
  regionalHighway(ctx, regionalRoad, southApproach, approachBuild, phone);
  roadSurvey(ctx, northApproach, roadWidth, approachBuild);
  roadSurvey(ctx, southApproach, roadWidth, approachBuild);
  bridgeSpan(ctx, span, roadWidth, 1);
  bridgeSpan(ctx, [northApproach[northApproach.length - 1], southApproach[southApproach.length - 1]], roadWidth, bridgeBuild);

  vehicle(ctx, [...southStreet.toReversed(), ...northStreet.toReversed()], (time - .02) / .46, "#a3c3ca", phone);
  const eastbound = regionalRoad.map(([x, y]): Point => phone ? [x + 4, y] : [x, y + 4]);
  const detour = roundRoad([...roadToTown, ...northStreet.slice(1), ...southStreet, ...exitStreet.slice(1), ...eastbound.slice(1)], 7);
  const direct = roundRoad([...villageDeparture, ...northApproach.slice(1), ...southApproach.toReversed().slice(0, -1), ...eastbound.slice(-2)], 7);
  if (time < .54) vehicle(ctx, detour, time / .54, "#e8c98a", phone);
  if (time >= bridgeComplete) vehicle(ctx, direct, (time - bridgeComplete) / (1 - bridgeComplete), "#e8c98a", phone);

  const northSite = roadProgress(northApproach, .44).at(-1)!;
  const southSite = roadProgress(southApproach, .35).at(-1)!;
  const oldAccess = roadProgress(northStreet, .62).at(-1)!;
  const highwaySource = roadProgress(regionalRoad, .72).at(-1)!;
  const beside = ([x, y]: Point, direction = 1): Point => phone
    ? [x + direction * 54, y - 14]
    : [x + direction * 29, y - 15];
  const accessMark = beside(oldAccess, -1);
  const highwayMark: Point = phone
    ? [highwaySource[0] - 108, highwaySource[1] - 9]
    : [highwaySource[0] - 22, highwaySource[1] - 54];
  const oldBridgeMark = project([163, riverCenter(townCrossing) - 63]);
  const accessRoadsMark = beside(southSite);
  const bridgeMark: Point = phone ? [484, 538] : [1160, 363];

  const mark = (at: Point, start: number, end: number) => {
    if (time <= start || time >= end) return;
    ctx.save();
    ctx.globalAlpha = ease((time - start) / .018) * (1 - ease((time - end + .024) / .024));
    placed(ctx, ...at, phone ? .93 : 1, phone, () => {
      shape(ctx, [[-12, 10], [0, -11], [3, 3]], "#bacaf0");
      shape(ctx, [[0, -11], [12, 10], [3, 3]], "#294bb6");
      shape(ctx, [[-12, 10], [3, 3], [12, 10]], "#7796dd");
    });
    ctx.restore();
  };

  const send = (from: Point, to: Point, drawing: Drawing, depart: number, arrive: number) => {
    if (time > depart && time < arrive) {
      documentTrip(ctx, from, to, (time - depart) / (arrive - depart), drawing, phone);
    }
  };

  mark(accessMark, 0, .184);
  mark(highwayMark, 0, .184);
  send(accessMark, northSite, "local-road", .025, roadStart);
  send(highwayMark, southSite, "highway", .025, roadStart);

  mark(accessRoadsMark, .345, .48);
  liftDocument(ctx, southSite, accessRoadsMark, "local-road", time, roadsComplete, .38, .456, phone);

  mark(oldBridgeMark, .443, .594);
  mark(highwayMark, .443, .594);
  send(oldBridgeMark, project(crossingBank(-10)), "elevation", .467, bridgeStart);
  send(highwayMark, project(crossingBank(22)), "highway", .467, bridgeStart);
  send(oldBridgeMark, project(crossingBank(10)), "plan", .486, bridgeStart);

  mark(bridgeMark, .774, .947);
  if (time <= bridgeComplete || time >= 1) return;

  const archive: Point = phone ? [290, 514] : [1077, 343];
  const travel = ease((time - .853) / .051);
  const received = ease((time - .893) / .011);
  const x = archive[0] + (bridgeMark[0] - archive[0]) * travel;
  const y = archive[1] + (bridgeMark[1] - archive[1]) * travel;

  ctx.save();
  ctx.globalAlpha = ease((time - bridgeComplete) / .017) * (1 - received);
  const opened = ease((time - bridgeComplete) / .027) * (1 - ease((time - .828) / .025));
  const scale = (phone ? .64 : .86) * (1 - travel * .69);
  placed(ctx, x, y, scale, phone, () => projectArchive(ctx, opened));
  ctx.restore();

  const pulse = Math.sin(Math.PI * ease((time - .893) / .048));
  ctx.save();
  ctx.globalAlpha = (1 - ease((time - .923) / .024)) * pulse * .66;
  ctx.strokeStyle = "#4569a8";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(bridgeMark[0], bridgeMark[1], (13 + 8 * received) * (phone ? 1.6 : 1), 13 + 8 * received, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
