const canvas = document.getElementById('office');
const stage = canvas.parentElement;
const labels = document.getElementById('scene-labels');
const sceneContext = canvas.getContext('2d', { alpha: false });
const roomLayer = document.createElement('canvas');
const roomContext = roomLayer.getContext('2d', { alpha: false });
let ctx = sceneContext;

const livePill = document.getElementById('live-pill');
const clockEl = document.getElementById('clock');
const rosterEl = document.getElementById('roster');
const agentCountEl = document.getElementById('agent-count');
const inspectorEl = document.getElementById('inspector-body');
const runsListEl = document.getElementById('runs-list');
const btnTheme = document.getElementById('btn-theme');
const btnDemo = document.getElementById('btn-demo');
const btnPrivacy = document.getElementById('btn-privacy');
const btnCat = document.getElementById('btn-cat');
const catResponse = document.getElementById('cat-response');
const rooms = document.getElementById('rooms');
const roomPage = document.getElementById('room-page');
const roomPrev = document.getElementById('room-prev');
const roomNext = document.getElementById('room-next');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

const WIDTH = 800;
const HEIGHT = 568;
const FLOOR_SIZE = 7;
const WALL_HEIGHT = 146;
const HALF_TILE_W = 43;
const HALF_TILE_H = 22;
const SLOPE = HALF_TILE_H / HALF_TILE_W;
const THEMES = [
  { id: 'rain', icon: '☂', name: '서울 빗밤', sky: ['#1e203e', '#485278', '#a2798f'], hills: '#424562', buildings: '#323446', glass: '#abdaff', back: ['#514254', '#272337'], glow: '#d7ac8f1a' },
  { id: 'sunset', icon: '◒', name: '노을', sky: ['#725c8e', '#eea0a0', '#ffe0a8'], hills: '#9d6b87', buildings: '#71546e', glass: '#ffddcf', back: ['#745266', '#382b43'], glow: '#f5b99b31' },
  { id: 'day', icon: '☀', name: '낮', sky: ['#61b5da', '#a6dcdf', '#f5ebc8'], hills: '#7ca39b', buildings: '#647b81', glass: '#eafffa', back: ['#657477', '#35414e'], glow: '#ffefc540' },
];
const PALETTES = {
  antigravity: { coat: '#8d78ad', shade: '#55436d', trim: '#e9bdf1', hair: '#47334d', skin: '#f2c296', eye: '#493242' },
  codex: { coat: '#569383', shade: '#355e5b', trim: '#bce5c7', hair: '#3b3634', skin: '#f2d1ac', eye: '#263e3d' },
  claude: { coat: '#d78963', shade: '#9e5645', trim: '#fbe0a4', hair: '#713e35', skin: '#f5c6a1', eye: '#58372e' },
  other: { coat: '#7698ae', shade: '#495c75', trim: '#d2e8ef', hair: '#4e4254', skin: '#dcaa88', eye: '#352e3b' },
};
const AGENT_NAMES = { antigravity: 'Antigravity', codex: 'Codex', claude: 'Claude' };
const STATUS_NAMES = { working: '작업 중', done: '작업 마침', idle: '대기 중' };
const DESKS = [
  { x: 1.45, y: 1.35 }, { x: 3.48, y: 1.35 }, { x: 5.51, y: 1.35 },
  { x: 1.45, y: 3.45 }, { x: 3.48, y: 3.45 }, { x: 5.51, y: 3.45 },
];
const DESK_SEATS = DESKS.map(deskSeat);
const REST_STOPS = [
  { x: 1.28, y: 6.05, pose: 'brew' },
  { x: 3.45, y: 5.75, pose: 'couch' },
  { x: 2.72, y: .43, pose: 'board' },
  { x: 1.49, y: 5.14, pose: 'coffee' },
  { x: 4.18, y: 5.75, pose: 'couch' },
  { x: 3.57, y: .43, pose: 'board' },
];
const AISLE_X = 6.79;
const LOUNGE_AISLE = 4.82;
const REST_DWELL = 11000;
const CAT_STOPS = [
  { x: 3.2, y: 6.63, pose: 'curl' },
  { x: 2.08, y: 6.63, pose: 'pause' },
  { x: 1.61, y: 6.42, pose: 'pause' },
  { x: 1.69, y: 4.88, pose: 'pause' },
  { x: 4.81, y: 4.88, pose: 'pause' },
  { x: 5.78, y: 4.89, pose: 'pause' },
  { x: 5.77, y: 6.54, pose: 'curl' },
  { x: 5.22, y: 6.67, pose: 'pause' },
];
const RAINDROPS = Array.from({ length: 59 }, (_, i) => ({
  x: (i * 59) % 194, y: (i * 71) % 117, speed: 22 + (i % 7) * 12,
}));
const SEOUL_TOWER = 119;
const BUILDINGS = [
  [0, 9, 19], [12, 15, 33], [28, 10, 23], [41, 15, 27], [58, 17, 43],
  [77, 9, 29], [89, 18, 23], [109, 8, 14], [120, 16, 23],
  [138, 11, 33], [151, 15, 27], [168, 13, 39], [183, 15, 22],
];

let state = { orcaConnected: false, agents: [], runs: [], activeLinks: [] };
let themeIndex = 0;
let demoMode = false;
let privacyMode = false;
let selectedId = null;
let currentRoom = 0;
let sceneRoom = '';
let roomEnteredAt = 0;
let roomCount = 1;
let placements = [];
let links = [];
let hitboxes = [];
let cssWidth = 0;
let cssHeight = 0;
let roomDirty = true;
let lastFrame = 0;
const actors = new Map();
const cat = { ...CAT_STOPS[0], target: CAT_STOPS[0], direction: -1, nextStop: 1, restUntil: 3000, reactedAt: -Infinity };

function iso(x, y, z = 0) {
  return { x: WIDTH / 2 + (x - y) * HALF_TILE_W, y: 194 + (x + y) * HALF_TILE_H - z };
}

function polygon(points, color, outline, weight = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.lineWidth = weight;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function rect(x, y, w, h, radius, color, outline) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function ellipse(x, y, rx, ry, color, outline, tilt = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, tilt, 0, 2 * Math.PI);
  ctx.fillStyle = color;
  ctx.fill();
  if (outline) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function line(points, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) ctx.lineTo(x, y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function gradient(x, y, endX, endY, colors) {
  const g = ctx.createLinearGradient(x, y, endX, endY);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function glow(x, y, radiusX, radiusY, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, radiusY / radiusX);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radiusX);
  g.addColorStop(0, color);
  g.addColorStop(1, '#0000');
  ellipse(0, 0, radiusX, radiusX, g);
  ctx.restore();
}

function plane(x, y, w, d, color, outline, z = 0) {
  polygon([iso(x, y, z), iso(x + w, y, z), iso(x + w, y + d, z), iso(x, y + d, z)], color, outline);
}

function box(x, y, w, d, z, h, colors) {
  const top = z + h;
  polygon([iso(x, y + d, top), iso(x + w, y + d, top), iso(x + w, y + d, z), iso(x, y + d, z)], colors[1]);
  polygon([iso(x + w, y, top), iso(x + w, y + d, top), iso(x + w, y + d, z), iso(x + w, y, z)], colors[2]);
  plane(x, y, w, d, colors[0], undefined, top);
}

function wall(side, offset, height) {
  const p = side === 'left' ? iso(0, FLOOR_SIZE, height) : iso(0, 0, height);
  ctx.translate(p.x, p.y);
  ctx.transform(1, side === 'left' ? -SLOPE : SLOPE, 0, 1, 0, 0);
  ctx.translate(offset, 0);
}

function drawWalls() {
  for (const side of ['left', 'right']) {
    ctx.save();
    wall(side, 0, WALL_HEIGHT);
    const w = FLOOR_SIZE * HALF_TILE_W;
    const colors = side === 'left' ? ['#dbb9a7', '#f2d6bd'] : ['#f8dec4', '#dcb39d'];
    rect(0, 0, w, WALL_HEIGHT, 0, gradient(0, 0, w, 100, colors));
    for (let x = 20; x < w; x += 28) {
      line([[x, 3], [x, 111]], '#9d705515');
    }
    rect(0, 110, w, 36, 0, side === 'left' ? '#a87567' : '#b88772');
    for (let x = 0; x < w; x += 23) {
      line([[x, 115], [x, 143]], '#754f4933');
      line([[x + 2, 115], [x + 2, 143]], '#f8d0ab3b');
    }
    rect(0, 108, w, 5, 0, side === 'left' ? '#a07162' : '#b57c65');
    rect(0, 107, w, 2, 0, '#f9d8b3');
    rect(0, 140, w, 6, 0, '#7c534d');
    rect(0, 0, w, 4, 0, '#ffefd9');
    ctx.restore();
  }
  const p = iso(0, 0);
  line([[p.x, p.y - WALL_HEIGHT + 4], [p.x, p.y - 2]], '#6c403639', 2);
}

function windowSpace() {
  wall('left', 45, WALL_HEIGHT - 23);
}

function drawWindow(theme) {
  ctx.save();
  windowSpace();
  rect(-10, 1, 208, 86, 7, '#734b4860');
  rect(-6, -5, 203, 87, 7, '#81544e');
  rect(-4, -5, 199, 85, 6, '#e6aa83');
  rect(0, 0, 191, 74, 3, gradient(0, 0, 0, 74, theme.sky));

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, 191, 74, 3);
  ctx.clip();
  if (theme.id === 'rain') {
    glow(147, 15, 28, 18, '#d5cdf25e');
    ellipse(147, 15, 4.2, 4.2, '#e4dcf4a8');
    for (let i = 0; i < 24; i++) {
      const x = (i * 67 + 6) % 191;
      const y = (i * 13 + 2) % 31;
      ellipse(x, y, i % 6 ? .35 : .72, i % 6 ? .4 : .85, i % 3 ? '#c5dcf598' : '#fff2e3db');
    }
  } else {
    const x = theme.id === 'day' ? 147 : 53;
    const y = theme.id === 'day' ? 17 : 33;
    glow(x, y, 24, 23, '#ffeed298');
    ellipse(x, y, 9, 9, '#fff0c4');
  }
  const cloudColors = { rain: ['#a5aed040', '#323c6450'], sunset: ['#ffe0bb96', '#c6799975'], day: ['#fffbeecc', '#cce9e7b5'] };
  const [rim, shade] = cloudColors[theme.id];
  for (const [x, y, width] of [[18, 18, 24], [75, 12, 29], [113, 28, 21], [181, 23, 25]]) {
    ellipse(x, y + 2, width, 3.3, shade);
    ellipse(x - width * .25, y, width * .69, 3.4, rim);
    ellipse(x + width * .19, y - 2, width * .48, 2.8, rim);
  }
  polygon([
    { x: 0, y: 59 }, { x: 23, y: 54 }, { x: 52, y: 57 }, { x: 88, y: 51 },
    { x: 103, y: 43 }, { x: 117, y: 39 }, { x: 143, y: 52 }, { x: 169, y: 55 },
    { x: 192, y: 48 }, { x: 192, y: 75 }, { x: 0, y: 75 },
  ], theme.hills);
  line([[SEOUL_TOWER, 45], [SEOUL_TOWER, 18]], theme.buildings, 2.4);
  rect(SEOUL_TOWER - 4, 21, 8, 4, 2, theme.buildings);
  line([[SEOUL_TOWER, 20], [SEOUL_TOWER, 13]], theme.buildings, 1);
  ellipse(SEOUL_TOWER, 14, 1.1, 1.1, theme.id === 'day' ? '#f8e4a1' : '#ffbfac');
  if (theme.id !== 'day') glow(SEOUL_TOWER, 24, 12, 10, '#ffbcb37a');
  for (let i = 0; i < 19; i++) {
    const x = i * 10;
    const height = 5 + i * 13 % 17;
    rect(x, 63 - height * .55, 7, height, 1, '#655d7d83');
    if (theme.id !== 'day') rect(x + 2, 64 - height * .55, 1.6, 1.5, .3, '#ffd8ac93');
  }
  BUILDINGS.forEach(([x, w, h], i) => {
    const y = 78 - h * .62;
    rect(x, y, w, h, 1.2, theme.buildings);
    rect(x + 2, y - 2, w - 4, 3, 1, theme.buildings);
    for (let col = x + 2; col < x + w - 1; col += 4.6) {
      for (let row = y + 3; row < 76; row += 5.4) {
        const lit = (Math.round(col + row) + i) % 5 < 2;
        const lights = ['#ffdb9cd4', '#a1eae3bc', '#fac6dfc0'];
        const color = theme.id === 'day' ? '#e1e5d368' : lit ? lights[i % 3] : '#a1afd33f';
        rect(col, row, 2.1, 2.4, .45, color);
        if (lit && theme.id !== 'day') glow(col + 1, row + 1, 4, 3, '#ffd6a263');
      }
    }
  });
  rect(0, 0, 191, 74, 0, gradient(0, 0, 27, 74, ['#f7edff38', '#8ccbfc00', '#f2d8e22b']));
  line([[3, 2], [186, 2]], '#fff3dd65', .7);
  ctx.globalAlpha = .21;
  polygon([{ x: 7, y: 0 }, { x: 18, y: 0 }, { x: 60, y: 76 }, { x: 43, y: 76 }], theme.glass);
  polygon([{ x: 106, y: 0 }, { x: 113, y: 0 }, { x: 159, y: 76 }, { x: 152, y: 76 }], theme.glass);
  ctx.restore();

  for (const x of [62, 126]) {
    rect(x, -1, 3, 76, .5, '#c48973');
    rect(x, 0, 1, 73, .5, '#f2bf92');
  }
  rect(-10, 73, 210, 6, 2, '#ffd2a3');
  rect(-10, 78, 210, 4, 2, '#a96d59');
  ctx.restore();
}

function drawRain(time) {
  ctx.save();
  windowSpace();
  for (const [start, end] of [[0, 62], [65, 126], [129, 191]]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(start + 1, 1, end - start - 2, 72);
    ctx.clip();
    RAINDROPS.forEach((drop, i) => {
      const y = ((drop.y + time * drop.speed) % 91) - 9;
      const x = drop.x + 12 - y * .18;
      const length = i % 3 ? 4 + i % 6 : 15;
      line([[x + length * .21, y - length], [x, y]], i % 3 ? '#d3efff47' : '#e2f4ff96', i % 4 ? .75 : 1.2);
      if (i % 7 === 0) ellipse(x, y, .75, 1.6, '#dfedffb0');
    });
    ctx.restore();
  }
  ctx.restore();
}

function drawWallDetails() {
  ctx.save();
  wall('right', 44, WALL_HEIGHT - 28);
  rect(2, 4, 121, 58, 5, '#80534d4a');
  rect(0, 0, 120, 58, 5, '#996a58');
  rect(3, 3, 114, 51, 3, '#fff2de');
  line([[14, 15], [44, 15]], '#9a736e', 2);
  line([[14, 23], [38, 23]], '#bfa59d', 1.5);
  line([[14, 30], [43, 30]], '#bfa59d', 1.5);
  line([[14, 37], [31, 37]], '#bfa59d', 1.5);
  for (const [x, y, color] of [[53, 13, '#f1bd78'], [74, 16, '#db9b9a'], [94, 11, '#a6c5a5'], [61, 32, '#a5bed1'], [90, 32, '#f4ce91']]) {
    rect(x + 1, y + 2, 15, 13, 1, '#6c4d4440');
    rect(x, y, 15, 13, 1, color);
    rect(x + 5, y - 1, 5, 2, .8, '#fff4daaa');
    line([[x + 3, y + 6], [x + 11, y + 6]], '#8265558a');
  }
  rect(52, 53, 69, 5, 1, '#b8836a');
  rect(92, 50, 16, 3, 1, '#5c9081');
  ctx.restore();

  const clock = iso(4.29, 0, 103);
  ellipse(clock.x + 2, clock.y + 3, 15, 15, '#80534d46');
  ellipse(clock.x, clock.y, 15, 15, '#ab765e');
  ellipse(clock.x, clock.y, 12.4, 12.4, '#fff1d8', '#9b6e5c');
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    ellipse(clock.x + 9.6 * Math.sin(a), clock.y - 9.6 * Math.cos(a), .8, .8, '#826057');
  }
  const seoul = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const minute = seoul.getUTCMinutes();
  const hourAngle = (seoul.getUTCHours() + minute / 60) * Math.PI / 6;
  const minuteAngle = minute * Math.PI / 30;
  line([[clock.x, clock.y], [clock.x + 5.8 * Math.sin(hourAngle), clock.y - 5.8 * Math.cos(hourAngle)]], '#564451', 1.7);
  line([[clock.x, clock.y], [clock.x + 8.3 * Math.sin(minuteAngle), clock.y - 8.3 * Math.cos(minuteAngle)]], '#9e5b4c', 1.3);
  ellipse(clock.x, clock.y, 1.5, 1.5, '#a7594a');

  ctx.save();
  wall('right', 214, WALL_HEIGHT - 70);
  rect(-3, 2, 68, 6, 2, '#8e574d5c');
  rect(-3, 0, 68, 5, 2, '#b17a61');
  for (const [x, w, h, color] of [[2, 6, 15, '#b36c6a'], [9, 5, 20, '#77968e'], [15, 7, 17, '#deaa6e'], [23, 8, 23, '#8d7793'], [32, 5, 14, '#a07c63']]) {
    rect(x, -h, w, h, .8, color);
    line([[x + 1, -h + 4], [x + w - 1, -h + 4]], '#fff4d1a2');
  }
  rect(44, -13, 15, 13, 2, '#795b55');
  rect(46, -11, 11, 9, 1, '#b6c6a7');
  polygon([{ x: 46, y: -2 }, { x: 51, y: -8 }, { x: 56, y: -2 }], '#73866d');
  ctx.restore();
}

function drawFloor(theme) {
  const shade = ['#ce946e', '#daa37a', '#d29b73', '#e1ad81', '#c58d6e', '#d8a17e', '#e7b486'];
  glow(400, 480, 326, 75, '#16111bdc');
  polygon([iso(0, 7), iso(7, 7), iso(7, 7, -20), iso(0, 7, -20)], gradient(99, 380, 400, 525, ['#9c6758', '#865648', '#69434b']));
  polygon([iso(7, 0), iso(7, 7), iso(7, 7, -20), iso(7, 0, -20)], gradient(700, 350, 415, 525, ['#bd8060', '#a56a55', '#72494a']));
  plane(0, 0, 7, 7, '#ba805f');
  for (let row = 0; row < 14; row++) {
    const y = row * .5;
    let x = 0;
    let length = [1.45, .82, 2.18, 1.82][row % 4];
    let board = 0;
    while (x < 7) {
      const w = Math.min(length, 7 - x);
      plane(x, y, w, .5, shade[(board * 3 + row * 5) % shade.length], '#9d645840');
      if (w > .75) {
        const a = iso(x + .18, y + .32);
        const b = iso(x + w - .17, y + .32);
        line([[a.x, a.y], [b.x, b.y]], '#fff1c23c', .75);
      }
      x += w;
      length = [2.12, 1.82, 2.43][(row + board) % 3];
      board++;
    }
  }
  const a = iso(0, 7), b = iso(7, 7), c = iso(7, 0);
  line([[a.x, a.y], [b.x, b.y], [c.x, c.y]], '#edb889', 2);
  line([[a.x + 1, a.y + 15], [b.x, b.y + 15], [c.x - 1, c.y + 15]], '#f2b99559', 1);
  glow(315, 284, 182, 89, theme.glow);
  for (const { x, y } of DESKS) {
    const p = iso(x + .52, y + .16);
    glow(p.x + 7, p.y + 8, 54, 25, theme.id === 'day' ? '#ffed9e55' : '#ffe29db8');
  }
}

function drawRug() {
  const x = 2.04, y = 5.02, w = 3.85, d = 1.72;
  plane(x, y, w, d, '#935f75', '#724a60');
  plane(x + .12, y + .12, w - .24, d - .24, '#b67e8a', '#f4c6a2');
  plane(x + .24, y + .23, w - .48, d - .46, '#a96f86', '#c995a1');
  for (let n = .12; n < w; n += .13) {
    const a = iso(x + n, y + d), b = iso(x + n, y + d + .11);
    line([[a.x, a.y], [b.x, b.y]], '#e3b5aeaa');
  }
  for (let n = .55; n < w - .35; n += .48) {
    plane(x + n, y + .51, .17, .17, '#d9a5a9');
    plane(x + n + .19, y + .98, .17, .17, '#d9a5a9');
  }
}

function drawRoomBase() {
  const theme = THEMES[themeIndex];
  rect(0, 0, WIDTH, HEIGHT, 0, gradient(0, 0, 0, HEIGHT, theme.back));
  glow(400, 170, 330, 210, '#f2b8c322');
  drawWalls();
  drawFloor(theme);
  drawWindow(theme);
  drawWallDetails();
  drawRug();
}

function drawPlant(x, y, size = 1) {
  const p = iso(x, y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(size, size);
  glow(0, 1, 21, 8, '#4c353da8');
  polygon([{ x: -11, y: -15 }, { x: 11, y: -15 }, { x: 8, y: -1 }, { x: -8, y: -1 }], gradient(-11, 0, 12, 0, ['#a9574c', '#e39472', '#b96553']));
  ellipse(0, -15, 12, 4.2, '#e7a480');
  ellipse(0, -15.4, 9.2, 2.9, '#6f4c48');
  for (const [lx, ly, angle, color] of [[-8, -31, -.63, '#63947b'], [6, -35, .46, '#457c6d'], [-1, -42, -.13, '#81a288'], [13, -24, 1.03, '#568678'], [-13, -23, -.95, '#88ab86']]) {
    line([[0, -14], [lx, ly]], '#486e5a', 1.4);
    ellipse(lx, ly, 4.2, 10.5, color, undefined, angle);
    line([[lx * .65, ly + 5], [lx * 1.15, ly - 4]], '#c4d2aa70');
  }
  ctx.restore();
}

function drawMug(x, y, color = '#fff0d4', size = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ellipse(4, 1, 2.7, 2.4, '#0000', color);
  rect(-4.5, -3, 8.5, 7.7, [1, 1, 2.5, 2.5], color);
  ellipse(-.3, -2.9, 4.3, 1.5, '#f5ceab');
  ellipse(-.3, -2.9, 3.1, .85, '#714c49');
  ctx.restore();
}

function drawSteam(x, y, time, count = 2) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const t = (time * .76 + i / count) % 1;
    ctx.globalAlpha = (1 - t) * .7;
    const sx = x + Math.sin(t * Math.PI * 1.8 + i) * 3 + i * 3;
    const sy = y - t * 12;
    ctx.beginPath();
    ctx.moveTo(sx + 1, sy);
    ctx.quadraticCurveTo(sx - 3, sy - 3, sx + 1, sy - 6);
    ctx.strokeStyle = '#fff2dc';
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }
  ctx.restore();
}

function drawCoffeeBar(time, brewing) {
  const p = iso(.65, 6.04);
  glow(p.x, p.y + 12, 47, 18, '#50344486');
  box(.19, 5.38, .91, 1.35, 0, 24, ['#bd8b68', '#80574e', '#9c6b57']);
  box(.14, 5.33, 1.02, 1.46, 24, 4, ['#e4b685', '#b98765', '#cd9975']);
  for (const x of [.47, .77]) {
    const knob = iso(x, 6.74, 13);
    ellipse(knob.x, knob.y, 2.1, 1.6, '#e8b981');
  }
  const m = iso(.4, 6.1, 28);
  rect(m.x - 14, m.y - 29, 28, 29, 5, '#873f43', '#73424a');
  rect(m.x - 14, m.y - 28, 28, 6, 3, '#d68975');
  rect(m.x - 10, m.y - 19, 20, 16, 3, '#55404a');
  rect(m.x - 4, m.y - 18, 8, 3, 1, '#a38582');
  rect(m.x - 10, m.y - 3, 20, 4, 1, '#c0a393');
  ellipse(m.x + 8, m.y - 24, 1.55, 1.55, brewing ? '#aff5bb' : '#f0c580');
  if (brewing) {
    glow(m.x + 8, m.y - 24, 7, 6, '#a4edab72');
    line([[m.x - 1, m.y - 15], [m.x - 1, m.y - 14 + (time * 27 % 5)]], '#e3a96f', 1);
  }
  drawMug(m.x, m.y - 7, '#f9dbc0', .76);
  drawSteam(m.x - 2, m.y - 12, time);
  drawMug(p.x + 17, p.y - 19, '#b5c7a5', .84);
  drawMug(p.x + 25, p.y - 16, '#f4c58d', .84);
}

function drawCouch() {
  const x = 2.19, y = 5.52, w = 2.48, d = .86;
  const p = iso(x + w / 2, y + d / 2);
  glow(p.x, p.y + 10, 68, 21, '#53374f92');
  for (const corner of [[x + .12, y + d - .1], [x + w - .25, y + d - .1], [x + w - .18, y + .06]]) {
    box(corner[0], corner[1], .12, .11, 0, 6, ['#977361', '#63474b', '#78574f']);
  }
  box(x, y, w, d, 5, 13, ['#c29091', '#835566', '#9c6974']);
  box(x, y + d - .2, w, .25, 17, 23, ['#dcaa9e', '#9e687a', '#b78487']);
  box(x, y - .04, .19, d + .07, 16, 11, ['#e3aea2', '#9c6577', '#b68385']);
  box(x + w - .19, y - .04, .19, d + .07, 16, 11, ['#e3aea2', '#9c6577', '#b68385']);
  for (let i = 0; i < 3; i++) {
    box(x + .21 + i * .70, y + .04, .66, .54, 17, 4, ['#ce9998', '#a36e7e', '#b58288']);
  }
  const cushion = iso(x + .39, y + d - .20, 33);
  ctx.save();
  ctx.translate(cushion.x, cushion.y);
  ctx.rotate(-.24);
  rect(-8, -6, 16, 12, 3, '#f2c983', '#c48e65');
  line([[-5, 0], [5, 0]], '#fff0c3', 1);
  ctx.restore();
}

function drawStool() {
  const p = iso(5.2, 5.6);
  glow(p.x, p.y + 1, 20, 8, '#58374e8f');
  rect(p.x - 13, p.y - 12, 26, 11, 5, '#786783');
  ellipse(p.x, p.y - 12, 13, 6, '#a797b1', '#826985');
  ellipse(p.x, p.y - 12, 2, 1.2, '#cabacc');
}

function drawSideTable() {
  const p = iso(4.65, 6.34);
  glow(p.x, p.y + 2, 22, 8, '#613b4bbb');
  for (const x of [-10, 4, 12]) line([[p.x + x, p.y - 9], [p.x + x * .84, p.y]], '#6f4947', 2.8);
  ellipse(p.x, p.y - 11, 18, 8.5, '#85594e');
  ellipse(p.x, p.y - 13, 18, 8.5, '#e9b883', '#b47c5e');
  rect(p.x - 8, p.y - 15, 9, 5, 1, '#a3737e');
  drawMug(p.x + 6, p.y - 16, '#fff1ce', .69);
}


function deskSeat(desk) {
  return { x: desk.x + .36, y: desk.y + .56, pose: 'chair' };
}

function drawChair(pos, occupied) {
  const p = iso(pos.x, pos.y);
  glow(p.x, p.y + 1, 19, 8, '#4e333e75');
  line([[p.x, p.y - 12], [p.x, p.y - 4]], '#635a6e', 3);
  line([[p.x - 10, p.y - 2], [p.x, p.y - 5], [p.x + 10, p.y - 2]], '#514551', 2);
  for (const x of [-10, 0, 10]) ellipse(p.x + x, p.y - 1, 2.7, 1.85, '#65515b');
  rect(p.x - 12, p.y - 16, 25, 8, 4, '#6a607a');
  ellipse(p.x, p.y - 14, 11.5, 4.8, '#9b8aa5');
  const high = occupied ? 26 : 33;
  rect(p.x - 13, p.y - high, 18, high - 15, 6, '#6d637c', '#63516a');
  rect(p.x - 11, p.y - high + 1, 15, 3.5, 1.8, '#a395b3');
}

function drawDesk(desk, activity, time, index) {
  const active = Boolean(activity);
  const { x, y } = desk;
  const p = iso(x, y);
  glow(p.x, p.y + 4, 45, 17, '#56364570');
  for (const [dx, dy] of [[-.57, -.35], [.5, -.35], [-.57, .28], [.5, .28]]) {
    box(x + dx, y + dy, .1, .09, 0, 26, ['#c69679', '#8e6058', '#a77362']);
  }
  box(x - .63, y - .41, 1.29, .83, 24, 4, ['#f0c292', '#a77562', '#cb9371']);
  const accent = iso(x - .53, y + .35, 28);
  const edge = iso(x + .56, y + .35, 28);
  line([[accent.x, accent.y], [edge.x, edge.y]], '#f9d2a2', 1.15);

  const monitor = iso(x - .17, y - .07, 28);
  const lamp = iso(x + .46, y - .28, 28);
  const k = iso(x + .15, y + .21, 28);
  ellipse(lamp.x, lamp.y, 6.3, 2.8, '#97726d');
  line([[lamp.x, lamp.y - 2], [lamp.x, lamp.y - 18], [lamp.x - 5, lamp.y - 24]], '#7c6674', 2.4);
  glow(lamp.x - 7, lamp.y - 13, 18, 18, '#ffd98b56');
  ellipse(lamp.x - 7, lamp.y - 20, 7.2, 2.15, '#ffd994');
  rect(lamp.x - 14, lamp.y - 25, 14, 6, [5, 5, 1, 1], index % 2 ? '#a0788d' : '#b86b54');

  ellipse(monitor.x, monitor.y, 10, 3.8, '#9c786b');
  rect(monitor.x - 3.5, monitor.y - 6, 7, 6, 1.5, '#9f8a85');
  ctx.save();
  ctx.translate(monitor.x - 17, monitor.y - 31);
  ctx.transform(1, .20, 0, 1, 0, 0);
  rect(-2, 0, 38, 26, 5, '#9c8787', '#826e76');
  rect(0, 0, 35, 24, 4, '#e8dbcb', '#9f8581');
  rect(3, 3, 26, 18, 2.6, active ? '#264c4a' : '#373746');
  if (active) {
    glow(15, 12, 23, 16, '#95f3c15b');
    if (activity === 'supervise') {
      for (let i = 0; i < 4; i++) {
        rect(7 + i * 5, 16 - (i + 1) * 2, 2.5, (i + 1) * 2, .6, '#8fd6d1');
      }
      ellipse(7 + time * 9 % 17, 7, 1.2, 1.2, '#ffe1a0');
    } else {
      for (let i = 0; i < 4; i++) {
        const w = activity === 'read' ? 16 - i % 2 * 5 : 7 + ((Math.floor(time * 2) + i * 3 + index) % 5) * 2.8;
        line([[6 + i % 2, 7 + i * 3.4], [6 + w, 7 + i * 3.4]], ['#b0e4bf', '#edc981', '#8fd6d1'][i % 3], 1.25);
      }
      rect(5, 6 + (time * 3 % 12), 22, 1.2, .4, '#ddfff03e');
    }
  } else {
    line([[8, 13], [24, 13]], '#726c87', .85);
    ellipse(8 + (time * 3 + index * 4) % 16, 13, 1.6, 1.6, '#c39cab');
  }
  ellipse(32, 19, 1.15, 1.15, active ? '#85c49a' : '#bba3a0');
  ctx.restore();

  if (!active) {
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.transform(1, .25, -.75, .5, 0, 0);
    rect(-11, -4, 22, 9, 1.6, '#f1e3d3', '#a88676');
    for (let i = -8; i < 10; i += 3) line([[i, -2], [i, 2]], '#ad9488', 1);
    ctx.restore();
  }
  const mug = iso(x + .49, y + .22, 28);
  drawMug(mug.x, mug.y - 3, index % 2 ? '#d2a9b4' : '#e8eada', .67);
  if (active) drawSteam(mug.x - 1, mug.y - 7, time + index * .23, 2);
  if (index % 2) {
    const book = iso(x - .49, y + .14, 28);
    box(x - .56, y + .10, .22, .18, 28, 3, ['#ad7689', '#f7ddbb', '#7f576f']);
    line([[book.x - 1, book.y - 3], [book.x + 4, book.y - 1]], '#eec1b2', .65);
  } else {
    const plant = iso(x - .47, y + .1, 28);
    rect(plant.x - 3.7, plant.y - 4, 7.4, 5, 1.6, '#b66d6c');
    ellipse(plant.x, plant.y - 7, 2.5, 4.6, '#629a7e');
    ellipse(plant.x - 2.3, plant.y - 7, 1.65, 2.7, '#8db591', undefined, -.4);
    ellipse(plant.x + .4, plant.y - 11, 1.25, 1.1, '#f4a7a4');
  }
}

function palette(agent) {
  return Object.hasOwn(PALETTES, agent.agent) ? PALETTES[agent.agent] : PALETTES.other;
}

function agentName(agent) {
  const type = agent.agent || 'unknown';
  return Object.hasOwn(AGENT_NAMES, type) ? AGENT_NAMES[type] : type.charAt(0).toUpperCase() + type.slice(1);
}

function drawCharacter(placement, time) {
  const { agent, actor } = placement;
  const p = iso(actor.x, actor.y);
  const pal = palette(agent);
  const pose = actor.walking ? 'walk' : actor.target.pose;
  const atDesk = pose === 'chair';
  const typing = atDesk && placement.activity === 'code';
  const reading = atDesk && placement.activity === 'read';
  const supervising = atDesk && placement.activity === 'supervise';
  const asleep = pose === 'couch' && (time + placement.index * 1.5) % 8 > 3;
  const drinking = pose === 'coffee';
  const brewing = pose === 'brew';
  const atBoard = pose === 'board';
  const seated = atDesk || pose === 'couch';
  const phase = time * 12 + placement.index;
  const step = pose === 'walk' ? Math.sin(phase) : 0;
  const bob = pose === 'walk' ? Math.abs(step) * 2 : Math.sin(time * 2.1 + placement.index) * .7;
  const seatLift = pose === 'couch' ? 6 : 0;
  const x = p.x;
  const y = p.y - seatLift - bob;

  if (agent.id === selectedId) ellipse(p.x, p.y + 3, 24, 10, '#ffdd9755', '#ffe3af');
  glow(p.x, p.y + 1, 23, 9, '#4b314b81');
  if (atDesk) drawChair(actor, true);
  for (const sign of [-1, 1]) {
    const footX = x + sign * 6 + step * 2.8 * sign - (typing ? 3 : 0);
    const footY = y + sign * step * 3 - (seated ? 2 : 0);
    const leg = [[x + sign * 5, y - 14]];
    if (seated) leg.push([x + sign * 5 - 3, y - 8]);
    leg.push([footX, footY - 3]);
    line(leg, pal.shade, 5.8);
    ellipse(footX + 1, footY - 1, 5.5, 2.8, pal.eye);
  }

  const shoulder = y - 24;
  rect(x - 12.5, shoulder - 4, 25, 18, [8, 8, 5, 5], gradient(x - 12, shoulder, x + 12, shoulder, [pal.shade, pal.coat, pal.coat]));
  rect(x - 1, shoulder + 3, 2, 9, 1, pal.trim);
  polygon([{ x: x - 6, y: shoulder - 3 }, { x: x + 6, y: shoulder - 3 }, { x, y: shoulder + 6 }], pal.trim);

  if (typing) {
    ctx.save();
    ctx.translate(x - 3, shoulder + 8);
    ctx.transform(1, .14, -.44, 1, 0, 0);
    rect(-12, -2, 24, 7, 1.6, '#ede2d1', '#836a67');
    for (let i = -9; i <= 9; i += 3) line([[i, 0], [i, 1.8]], '#a38785', .85);
    ctx.restore();
  }
  for (const sign of [-1, 1]) {
    const lift = typing ? Math.sin(phase * 1.65 + sign * 1.8) * 2.25 : step * sign * 2;
    const gesturing = brewing ? sign === -1 : sign === 1 && (atBoard || supervising);
    const raiseMug = drinking && sign === 1 ? Math.max(0, Math.sin(time * 1.6)) * 5 : 0;
    const handX = typing || reading ? x - 3 + sign * 6 : x + sign * (gesturing ? 17 : 13);
    const handY = shoulder + (typing || reading ? 6 : gesturing ? 2 - Math.sin(time * 3) * 4 : 10) + lift - raiseMug;
    line([[x + sign * 10, shoulder + 1], [handX, handY]], pal.shade, 7.4);
    line([[x + sign * 10, shoulder], [handX, handY - 1]], pal.coat, 5.7);
    ellipse(handX, handY, 3.4, 2.7, pal.skin);
  }
  if (drinking) {
    const sip = Math.max(0, Math.sin(time * 1.6)) * 5;
    drawMug(x + 14, shoulder + 6 - sip, pal.trim, .87);
    drawSteam(x + 12, shoulder - sip, time);
  } else if (reading) {
    rect(x - 11, shoulder + 4, 18, 9, 1.6, '#fff1d9', '#a9837c');
    line([[x - 2, shoulder + 5], [x - 2, shoulder + 11]], '#a9837c');
  }

  const head = shoulder - 10;
  ellipse(x, head - 2, 14.9, 13.5, pal.hair);
  ellipse(x - 12.5, head + 1.8, 3.3, 3.9, pal.skin);
  ellipse(x + 12.5, head + 1.8, 3.3, 3.9, pal.skin);
  ellipse(x, head + .5, 12.6, 11.6, gradient(x, head - 9, x, head + 10, [pal.skin, pal.skin, '#de9d7c']));
  if (agent.agent === 'claude') {
    ellipse(x - 6, head - 9.5, 8, 5.4, pal.hair, undefined, -.22);
    ellipse(x + 1, head - 11, 8.1, 5.9, pal.hair);
    ellipse(x + 8, head - 8, 5.6, 5, pal.hair, undefined, .48);
    ellipse(x + 10.5, head - 4, 4, 4.8, pal.hair, undefined, -.30);
  } else {
    ellipse(x - 3, head - 8, 10.4, 5.2, pal.hair, undefined, -.28);
    ellipse(x + 6, head - 9, 6.6, 4.5, pal.hair, undefined, .33);
    ellipse(x - 10, head - 4, 3.5, 4.2, pal.hair, undefined, .56);
  }
  ellipse(x - 7.8, head + 4, 2.8, 1.4, '#d578787d');
  ellipse(x + 7.8, head + 4, 2.8, 1.4, '#d578787d');

  const eyesClosed = asleep || (time + placement.index * .86) % 4.9 > 4.73;
  for (const sign of [-1, 1]) {
    const eyeX = x + sign * 4.75;
    if (eyesClosed) {
      line([[eyeX - 1.9, head + .4], [eyeX, head + 1.2], [eyeX + 1.9, head + .4]], pal.eye, 1.2);
    } else {
      ellipse(eyeX, head + .5, 1.56, 2, pal.eye);
      ellipse(eyeX + .45, head - .2, .54, .54, '#fff3de');
    }
  }
  ctx.beginPath();
  ctx.moveTo(x - 1.45, head + 5);
  ctx.quadraticCurveTo(x, head + 7, x + 1.45, head + 5);
  ctx.strokeStyle = '#9b534c';
  ctx.lineWidth = 1.05;
  ctx.stroke();
  if (agent.agent === 'codex') {
    rect(x - 9.5, head - 2.8, 8.6, 6.5, 2.1, '#d4f5e32d', pal.eye);
    rect(x + .9, head - 2.8, 8.6, 6.5, 2.1, '#d4f5e32d', pal.eye);
    line([[x - 1, head], [x + 1, head]], pal.eye, 1);
  } else if (agent.agent === 'antigravity') {
    const halo = head - 16.3;
    ellipse(x, halo, 8.2, 2.7, '#0000', '#ffe0a1');
    glow(x, halo, 13, 6, '#ffbd8645');
  } else if (agent.agent === 'claude') {
    ellipse(x + 10, head - 7, 2.9, 2.9, '#ffe2a6');
    line([[x + 10, head - 11], [x + 10, head - 3]], '#fff0ca', .85);
  }

  if (asleep) {
    const lift = Math.sin(time * 1.55 + placement.index) * 2.5;
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.strokeStyle = '#694b64';
    ctx.lineWidth = 2.5;
    ctx.strokeText('zZz', x + 11, head - 11 + lift);
    ctx.fillStyle = '#fff0cd';
    ctx.fillText('zZz', x + 11, head - 11 + lift);
  }
  if (typing) drawCodeParticles(x, shoulder, time, placement.index);
  if (reading || supervising || atBoard || brewing) {
    const icon = reading ? '🔎' : supervising ? '👀' : atBoard ? '📋' : '☕';
    const iconY = head - 18 + Math.sin(time * 3) * 1.5;
    ellipse(x + 18, iconY, 10, 9, '#ffeedc', '#a77d79');
    ctx.font = '11px system-ui, "Segoe UI Emoji", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, x + 18, iconY);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
  }
  hitboxes.push({ id: agent.id, x: x - 16, y: head - 15, w: 32, h: y - head + 17 });
  placement.anchor = { x, labelY: p.y + 5, speechY: head - 23 };
}

function drawCodeParticles(x, y, time, index) {
  ctx.save();
  ctx.font = '700 8px Consolas, monospace';
  for (const [i, symbol] of ['{ }', '~', '</>'].entries()) {
    const progress = (time * .82 + index * .17 + i / 3) % 1;
    ctx.globalAlpha = Math.sin(progress * Math.PI) * .9;
    ctx.fillStyle = i % 2 ? '#fff4bc' : '#dbffdd';
    ctx.shadowColor = '#14534c';
    ctx.shadowBlur = 3;
    ctx.fillText(symbol, x + 17 + progress * 7 + i * 3, y - progress * 24);
  }
  ctx.restore();
}

function drawCat(now, time) {
  const p = iso(cat.x, cat.y);
  const curled = !cat.walking && cat.target.pose === 'curl';
  const gait = cat.walking ? Math.sin(time * 18) : 0;
  const reacting = now - cat.reactedAt < 1500;
  const fur = '#d58b57';
  const stripe = '#a25c43';
  glow(p.x, p.y + 2, 16, 6, '#4c324b85');
  ctx.save();
  ctx.translate(p.x, p.y - Math.abs(gait));
  ctx.scale(cat.direction, 1);
  ctx.beginPath();
  ctx.moveTo(-6, -7);
  ctx.quadraticCurveTo(-17, -5, -19, -11 + Math.sin(time * 3) * 3.7);
  ctx.strokeStyle = stripe;
  ctx.lineWidth = 2.8;
  ctx.stroke();
  for (const sign of [-1, 1]) {
    const foot = sign * 7 + gait * sign * 2.8;
    ellipse(foot, curled ? -1 : -1.8 - Math.max(0, gait * sign) * 2.4, 3.7, 2, stripe);
  }
  ellipse(-3.7, curled ? -4.6 : -6.8, curled ? 10 : 10.8, curled ? 5.1 : 6, fur, stripe);
  for (const x of [-8, -3, 2]) line([[x - 1, -10], [x + 1.2, -7]], '#ab65497d', 1.45);
  const head = curled ? -7.8 : -12;
  for (const x of [2, 10]) {
    polygon([{ x, y: head }, { x: x + .3, y: head - 9 }, { x: x + 5, y: head - .8 }], fur, stripe);
    line([[x + 1.4, head - 5], [x + 2.4, head - 2]], '#f0aa91', 1.25);
  }
  ellipse(8.2, head, 7.2, 5.7, '#e6a66e', stripe);
  ellipse(11.5, head + 2, 3.6, 2.3, '#f5d8ad');
  ellipse(13.3, head + .9, 1, .74, '#814844');
  if (curled || reacting) {
    const dy = reacting ? -1 : .7;
    line([[5.3, head], [7.4, head + dy], [9, head]], '#513d42', 1.05);
  } else {
    ellipse(7.3, head - .25, 1, 1.4, '#513d42');
  }
  ctx.restore();
  if (reacting) {
    const progress = reducedMotion.matches ? 0 : (now - cat.reactedAt) / 1500;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - progress) * 2.8);
    const y = p.y - 28 - progress * 14;
    glow(p.x, y, 12, 13, '#ffd9cfbb');
    ctx.textAlign = 'center';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillStyle = '#d55072';
    ctx.fillText('♥', p.x, y + 3);
    ctx.restore();
  }
  hitboxes.push({ kind: 'cat', x: p.x - 19, y: p.y - 22, w: 38, h: 26 });
}

function petCat() {
  cat.reactedAt = performance.now();
  cat.restUntil = Math.max(cat.restUntil, cat.reactedAt + 1500);
  setText(catResponse, catResponse.textContent === '고양이가 골골거려요.' ? '고양이가 눈을 감고 하트를 보냈어요.' : '고양이가 골골거려요.');
}

function drawEnvelope(x, y, tilt) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  glow(0, 0, 20, 13, '#ffe4ac8a');
  rect(-8, -5.8, 16, 11.6, 2.4, '#ffebc2', '#aa6857');
  line([[-7, -3.8], [0, 1], [7, -3.8]], '#bd8470', 1.1);
  ellipse(0, .75, 1.75, 1.52, '#d88978');
  ctx.restore();
}

function drawLinks(time, packets) {
  for (const link of links) {
    const a = iso(link.from.x, link.from.y, 15);
    const b = link.to ? iso(link.to.x, link.to.y, 15) : { x: WIDTH - 55, y: a.y - 20 };
    if (!packets) {
      ctx.save();
      ctx.setLineDash([3, 5]);
      line([[a.x, a.y], [b.x, b.y]], link.active ? '#fff2beab' : '#72596965', 1.6);
      ctx.restore();
    } else if (link.active) {
      for (const offset of [.15, .64]) {
        const u = (time * .46 + offset) % 1;
        const x = a.x + (b.x - a.x) * u;
        const y = a.y + (b.y - a.y) * u - Math.sin(u * Math.PI) * 36;
        const blocked = hitboxes.some((box) => x + 9 > box.x && x - 9 < box.x + box.w &&
          y + 7 > box.y && y - 7 < box.y + box.h);
        if (!blocked) drawEnvelope(x, y, Math.sin(u * Math.PI * 2) * .18);
      }
    }
  }
}

function routeTo(actor, target, points, now, speed) {
  const route = [{ x: actor.x, y: actor.y }, ...points, target];
  let distance = 0;
  const stops = route.map((point, i) => {
    if (i) distance += Math.hypot(point.x - route[i - 1].x, point.y - route[i - 1].y);
    return distance;
  });
  Object.assign(actor, { target, route, stops, distance, start: now, duration: Math.max(260, distance / speed * 1000) });
}

function aisleFor(target, desk) {
  if (target.pose === 'chair') return desk.y + 1.06;
  return target.pose === 'board' ? target.y : LOUNGE_AISLE;
}

function moveActor(actor, target, desk, now) {
  if (actor.target === target) return;
  // If work resumes mid-walk, finish that leg before changing places.
  if (actor.route) return;
  const startAisle = aisleFor(actor.target, desk);
  const endAisle = aisleFor(target, desk);
  const points = startAisle === endAisle
    ? [{ x: actor.x, y: startAisle }, { x: target.x, y: endAisle }]
    : [{ x: actor.x, y: startAisle }, { x: AISLE_X, y: startAisle },
      { x: AISLE_X, y: endAisle }, { x: target.x, y: endAisle }];
  routeTo(actor, target, points, now, 2.65);
}

function stepActor(actor, now) {
  const progress = actor.route ? Math.max(0, Math.min(1, (now - actor.start) / actor.duration)) : 1;
  actor.walking = progress < 1 && !reducedMotion.matches && actor.distance > 0;
  if (!actor.walking) {
    actor.x = actor.target.x;
    actor.y = actor.target.y;
    actor.route = null;
    return;
  }
  const t = (.72 * progress + .28 * progress * progress * (3 - 2 * progress)) * actor.distance;
  const i = actor.stops.findIndex((stop, index) => index > 0 && stop > t);
  if (i < 1) return;
  const u = (t - actor.stops[i - 1]) / (actor.stops[i] - actor.stops[i - 1]);
  const a = actor.route[i - 1];
  const b = actor.route[i];
  actor.x = a.x + (b.x - a.x) * u;
  actor.y = a.y + (b.y - a.y) * u;
  if (Math.abs((b.x - b.y) - (a.x - a.y)) > .01) actor.direction = Math.sign(b.x - b.y - a.x + a.y);
}

function stepCat(now) {
  if (reducedMotion.matches) return;
  const moving = Boolean(cat.route);
  stepActor(cat, now);
  if (moving && !cat.route) cat.restUntil = Math.max(cat.restUntil, now + (cat.target.pose === 'curl' ? 5100 : 650));
  if (!cat.route && now >= cat.restUntil) {
    routeTo(cat, CAT_STOPS[cat.nextStop], [], now, 1.1);
    cat.nextStop = (cat.nextStop + 1) % CAT_STOPS.length;
  }
}

function syncCanvasSize() {
  if (!cssWidth || !cssHeight) return false;
  const ratio = window.devicePixelRatio || 1;
  const bufferWidth = Math.max(1, Math.round(cssWidth * ratio));
  const bufferHeight = Math.max(1, Math.round(cssHeight * ratio));
  if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
    canvas.width = roomLayer.width = bufferWidth;
    canvas.height = roomLayer.height = bufferHeight;
    roomDirty = true;
  }
  return true;
}

function render(now) {
  if (!syncCanvasSize()) return;
  const time = reducedMotion.matches ? 0 : now / 1000;
  const scaleX = canvas.width / WIDTH;
  const scaleY = canvas.height / HEIGHT;
  if (roomDirty) {
    ctx = roomContext;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.lineJoin = ctx.lineCap = 'round';
    drawRoomBase();
    ctx = sceneContext;
    roomDirty = false;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(roomLayer, 0, 0);
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  ctx.lineJoin = ctx.lineCap = 'round';
  if (THEMES[themeIndex].id === 'rain') drawRain(time);
  stepCat(now);
  for (const { actor, desk, index, working } of placements) {
    stepActor(actor, now);
    const target = working ? desk : restStop(index, now);
    moveActor(actor, target, DESKS[index], now);
    if (actor.route) stepActor(actor, now);
  }
  const brewing = placements.some(({ actor }) => !actor.walking && actor.target.pose === 'brew');
  drawLinks(time, false);

  const furniture = [
    { depth: 1.1, draw: () => drawPlant(.58, .55, .84) },
    { depth: 6.55, draw: () => drawCoffeeBar(time, brewing) },
    { depth: 7.09, draw: () => drawPlant(6.5, .59, 1.06) },
    { depth: 8.04, draw: drawCouch },
    { depth: 10.35, draw: drawStool },
    { depth: cat.x + cat.y + .03, draw: () => drawCat(now, time) },
    { depth: 11, draw: drawSideTable },
    { depth: 12.87, draw: () => drawPlant(6.32, 6.55, .98) },
  ];
  DESKS.forEach((desk, index) => {
    const seated = placements.find((placement) => placement.index === index &&
      !placement.actor.walking && placement.actor.target.pose === 'chair');
    furniture.push({ depth: desk.x + desk.y, draw: () => drawDesk(desk, seated?.activity, time, index) });
    if (!seated) {
      const seat = deskSeat(desk);
      furniture.push({ depth: seat.x + seat.y, draw: () => drawChair(seat, false) });
    }
  });
  hitboxes = [];
  for (const placement of placements) {
    const { actor } = placement;
    furniture.push({ depth: actor.x + actor.y + .02, draw: () => drawCharacter(placement, time) });
  }
  furniture.sort((a, b) => a.depth - b.depth);
  for (const item of furniture) item.draw();
  drawLinks(time, true);
  placeLabels();
}

function frame(now) {
  // Cap to roughly 60 fps on high refresh rate displays without accumulating drift.
  if (now - lastFrame >= 1000 / 63) {
    lastFrame = now;
    render(now);
  }
  requestAnimationFrame(frame);
}


const DEMO_AGENTS = [
  { id: 'demo-1', agent: 'antigravity', role: 'orchestrator', status: 'working', activity: 'supervise', title: '두 워커의 진행을 보고 있어요.' },
  { id: 'demo-2', agent: 'codex', role: 'worker', status: 'working', title: '일정 화면 코드를 작성하고 테스트 중이에요.' },
  { id: 'demo-3', agent: 'claude', role: 'worker', status: 'working', title: '참고 문서를 열람하고 조사하고 있어요.' },
  { id: 'demo-4', agent: 'codex', role: 'agent', status: 'done', title: '리뷰를 마치고 잠시 쉬고 있어요.' },
  { id: 'demo-5', agent: 'claude', role: 'agent', status: 'idle', title: '다음 작업을 기다리고 있어요.' },
  { id: 'demo-6', agent: 'codex', role: 'agent', status: 'idle', title: '잠깐 라운지에 들렀어요.' },
].map((agent) => ({ ...agent, repo: '데모 오피스', workspace: 'demo' }));
const DEMO_LINKS = ['demo-2', 'demo-3'].map((to) => ({ from: 'demo-1', to, active: true }));
const DEMO_RUNS = [{ id: 'demo-run', objective: '팀 일정 화면 만들기' }];

const rosterButtons = new Map();
let speechDirty = true;
let inspectorKey = '';
let runsKey = '';

function effectiveAgents() {
  return demoMode ? DEMO_AGENTS : state.agents;
}

function effectiveLinks() {
  return demoMode ? DEMO_LINKS : state.activeLinks;
}

function restStop(index, now) {
  if (reducedMotion.matches) return REST_STOPS[index];
  const phase = Math.max(0, Math.floor((now - roomEnteredAt - index * 170) / REST_DWELL));
  return REST_STOPS[(index + phase) % REST_STOPS.length];
}

function workActivity(agent, supervising) {
  if (agent.activity === 'supervise' || supervising) return 'supervise';
  const message = String(agent.lastMessage || agent.title || '').slice(-500);
  if (/supervis|coordinat|delegat|감독|지휘|배정/i.test(message)) return 'supervise';
  if (/research|investigat|reading|read the|brows|docs|documentation|조사|열람|문서|검색|검토/i.test(message)) return 'read';
  return 'code';
}

function orderedAgents() {
  return [...effectiveAgents()].sort((a, b) =>
    Number(b.role === 'orchestrator') - Number(a.role === 'orchestrator') || a.id.localeCompare(b.id));
}

function selectAgent(id) {
  const agents = orderedAgents();
  const index = agents.findIndex((agent) => agent.id === id);
  if (index < 0) return;
  currentRoom = Math.floor(index / DESKS.length);
  selectedId = id;
  syncUi(agents);
}

function agentLabel(agent) {
  return agentName(agent) + (agent.role === 'orchestrator' ? ' ★' : '');
}

function shortMessage(agent) {
  return String(agent.lastMessage || agent.title || STATUS_NAMES[agent.status] || '자리 비움')
    .slice(0, 420)
    .replace(/\*\*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function createActor(agent, target) {
  const name = document.createElement('button');
  name.type = 'button';
  name.className = 'nameplate';
  name.addEventListener('click', () => selectAgent(agent.id));
  const speech = document.createElement('div');
  speech.className = 'speech';
  speech.setAttribute('aria-hidden', 'true');
  speech.appendChild(document.createElement('span'));
  return { ...target, target, walking: false, name, speech };
}

function syncScene(agents) {
  const roomKey = (demoMode ? 'demo' : 'live') + currentRoom;
  if (roomKey !== sceneRoom) {
    sceneRoom = roomKey;
    roomEnteredAt = performance.now();
  }
  const now = performance.now();
  const stageLinks = effectiveLinks();
  const workingIds = new Set(agents.filter((agent) => agent.status === 'working').map((agent) => agent.id));
  const supervising = new Set(stageLinks.filter((link) => link.active && workingIds.has(link.to)).map((link) => link.from));
  const first = currentRoom * DESKS.length;
  const onStage = agents.slice(first, first + DESKS.length);
  const present = new Set(onStage.map((agent) => agent.id));
  for (const [id, actor] of actors) {
    if (present.has(id)) continue;
    actor.name.remove();
    actor.speech.remove();
    actors.delete(id);
  }

  placements = onStage.map((agent, index) => {
    const desk = DESK_SEATS[index];
    const working = agent.status === 'working';
    const target = working ? desk : restStop(index, now);
    const activity = working ? workActivity(agent, supervising.has(agent.id)) : null;
    let actor = actors.get(agent.id);
    if (!actor) {
      actor = createActor(agent, target);
      actors.set(agent.id, actor);
      labels.append(actor.name, actor.speech);
    }
    const selected = agent.id === selectedId;
    const label = agentLabel(agent);
    setText(actor.name, label);
    actor.name.setAttribute('aria-pressed', String(selected));
    actor.name.setAttribute('aria-label', label + ' 작업 기록');
    actor.name.style.setProperty('--agent-color', palette(agent).trim);
    setText(actor.speech.firstElementChild, privacyMode ? '' : shortMessage(agent));
    actor.speech.classList.toggle('selected', selected);
    return { agent, index, actor, desk, working, activity, selected, wantsBubble: !privacyMode && (working || selected) };
  });

  const positions = new Map(placements.map(({ agent, actor }) => [agent.id, actor]));
  links = stageLinks
    .filter((link) => positions.has(link.from) && (positions.has(link.to) || link.active))
    .map((link) => ({ from: positions.get(link.from), to: positions.get(link.to), active: link.active }));
  for (const { actor, activity } of placements) {
    if (activity === 'supervise' && !links.some((link) => link.from === actor && link.active)) {
      links.push({ from: actor, active: true });
    }
  }
  speechDirty = true;
}

function inside(rect, other) {
  return rect.x < other.x + other.w + 5 && rect.x + rect.w + 5 > other.x &&
    rect.y < other.y + other.h + 4 && rect.y + rect.h + 4 > other.y;
}

function keepInside(value, size, limit) {
  return Math.max(5, Math.min(limit - size - 5, value));
}

function positionLabel(element, point) {
  const value = 'translate(' + point.x.toFixed(2) + 'px, ' + point.y.toFixed(2) + 'px)';
  if (element.style.transform !== value) element.style.transform = value;
}

function measureLabels() {
  for (const { actor } of placements) {
    actor.nameSize = { w: actor.name.offsetWidth, h: actor.name.offsetHeight };
    actor.speechSize = { w: actor.speech.offsetWidth, h: actor.speech.offsetHeight };
  }
  speechDirty = false;
}

function placeLabels() {
  if (speechDirty) measureLabels();
  const sx = cssWidth / WIDTH, sy = cssHeight / HEIGHT;
  const blockers = hitboxes.map((box) => ({ x: box.x * sx, y: box.y * sy, w: box.w * sx, h: box.h * sy }));
  const byPriority = [...placements].sort((a, b) => Number(b.selected) - Number(a.selected));
  for (const { anchor, actor } of byPriority) {
    const { w, h } = actor.nameSize;
    const cx = anchor.x * sx;
    const y = anchor.labelY * sy;
    const center = keepInside(cx - w / 2, w, cssWidth);
    const row = h + 5;
    const options = [
      [center, y], [center - w * .42, y + 4], [center + w * .42, y + 4],
      [center, y + row], [center - w * .52, y + row], [center + w * .52, y + row],
      [center, y + row * 2], [center - w * .65, y + row * 2], [center + w * .65, y + row * 2],
      [center - w * 1.05, y + row], [center + w * 1.05, y + row],
    ];
    const boxes = options.map(([x, top]) => ({ x: keepInside(x, w, cssWidth), y: keepInside(top, h, cssHeight), w, h }));
    const position = boxes.find((box) => !blockers.some((other) => inside(box, other)));
    actor.name.style.visibility = position ? 'visible' : 'hidden';
    if (position) {
      positionLabel(actor.name, position);
      blockers.push(position);
    }
  }
  for (const { anchor, actor, wantsBubble, selected } of byPriority) {
    let position;
    const cx = anchor.x * sx;
    if (wantsBubble && (selected || cssWidth >= 460)) {
      const { w, h } = actor.speechSize;
      const top = anchor.speechY * sy - h;
      const candidates = [
        [cx - w / 2, top], [cx - w * .79, top], [cx - w * .21, top],
        [cx - w + 14, top], [cx - 14, top],
        [cx - w / 2, top - h * .65], [cx - w * .79, top - h * .65], [cx - w * .21, top - h * .65],
      ].map(([x, y]) => ({ x: keepInside(x, w, cssWidth), y: keepInside(y, h, cssHeight), w, h }));
      position = candidates.find((box) => !blockers.some((other) => inside(box, other)));
    }
    const visibility = position ? 'visible' : 'hidden';
    if (actor.speech.style.visibility !== visibility) actor.speech.style.visibility = visibility;
    if (position) {
      positionLabel(actor.speech, position);
      const tail = Math.round(Math.max(7, Math.min(position.w - 15, cx - position.x - 4))) + 'px';
      if (actor.speech.style.getPropertyValue('--tail') !== tail) actor.speech.style.setProperty('--tail', tail);
      blockers.push(position);
    }
  }
}

function createRosterItem(agent) {
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'roster-item';
  item.innerHTML =
    '<span class="roster-top"><span class="roster-name"></span><span class="agent-status"></span></span>' +
    '<span class="roster-msg"></span>';
  item.addEventListener('click', () => selectAgent(agent.id));
  return item;
}

function syncRoster(agents) {
  const ids = new Set(agents.map((agent) => agent.id));
  for (const [id, button] of rosterButtons) {
    if (!ids.has(id)) {
      button.remove();
      rosterButtons.delete(id);
    }
  }

  const newItems = [];
  agents.forEach((agent) => {
    let item = rosterButtons.get(agent.id);
    if (!item) {
      item = createRosterItem(agent);
      rosterButtons.set(agent.id, item);
    }
    item.setAttribute('aria-pressed', String(agent.id === selectedId));
    const [name, status] = item.firstElementChild.children;
    name.style.setProperty('--agent-color', palette(agent).coat);
    setText(name, agentLabel(agent));
    status.classList.toggle('working', agent.status === 'working');
    setText(status, STATUS_NAMES[agent.status] || agent.status);
    setText(item.lastElementChild, privacyMode ? '' : shortMessage(agent));
    item.lastElementChild.hidden = privacyMode;
    newItems.push(item);
  });
  if (newItems.length && rosterEl.firstElementChild?.classList.contains('muted')) rosterEl.replaceChildren();
  newItems.forEach((item, i) => {
    if (rosterEl.children[i] !== item) rosterEl.insertBefore(item, rosterEl.children[i] || null);
  });
  if (!agents.length && !rosterEl.firstElementChild) {
    rosterEl.innerHTML = '<p class="muted">표시할 에이전트가 없어요.</p>';
  }
}

function escapeHtml(value = '') {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

const clockFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function renderInspector(agent) {
  const key = JSON.stringify([privacyMode, agent]);
  if (key === inspectorKey) return;
  inspectorKey = key;
  if (!agent) {
    inspectorEl.innerHTML = '<p class="muted">오피스나 목록에서 에이전트를 선택하세요.</p>';
    return;
  }
  const updated = new Date(agent.updatedAt);
  const fields = [
    ['에이전트', agentLabel(agent)],
    ['역할', { orchestrator: '오케스트레이터', worker: '워커', agent: '에이전트' }[agent.role] || agent.role],
    ['상태', STATUS_NAMES[agent.status] || agent.status],
  ];
  if (!privacyMode) {
    fields.push(['프로젝트', [agent.repo, agent.workspace].filter(Boolean).join(' / ')], ['세션', agent.id]);
    if (agent.dispatchId) fields.push(['디스패치', agent.dispatchId]);
    if (Number.isFinite(updated.getTime())) fields.push(['업데이트', clockFormat.format(updated) + ' KST']);
  }
  inspectorEl.innerHTML = '<dl class="inspector-meta">' +
    fields.map(([label, value]) => '<dt>' + label + '</dt><dd>' + escapeHtml(value) + '</dd>').join('') +
    '</dl><p class="inspector-msg">' +
    (privacyMode ? '🔒 작업 기록 숨김' : escapeHtml(agent.lastMessage || agent.title || '메시지 없음')) + '</p>';
}

function renderRuns() {
  const runs = demoMode ? DEMO_RUNS : state.runs;
  const key = JSON.stringify([privacyMode, runs]);
  if (key === runsKey) return;
  runsKey = key;
  if (privacyMode) {
    runsListEl.innerHTML = '<p class="muted">🔒 최근 실행 기록 숨김</p>';
    return;
  }
  runsListEl.innerHTML = runs.map((run) =>
    '<div class="run-row"><span class="run-id">' + escapeHtml(run.id) + '</span>' +
    escapeHtml(run.objective) + '</div>').join('') || '<p class="muted">최근 실행 기록이 없어요.</p>';
}

function syncUi(agents = orderedAgents()) {
  roomCount = Math.max(1, Math.ceil(agents.length / DESKS.length));
  const selected = agents.find((agent) => agent.id === selectedId) ||
    agents.find((agent) => agent.status === 'working') || agents[0];
  selectedId = selected?.id || null;
  currentRoom = selected ? Math.floor(agents.indexOf(selected) / DESKS.length) : 0;
  rooms.hidden = roomCount === 1;
  roomPrev.disabled = currentRoom === 0;
  roomNext.disabled = currentRoom + 1 >= roomCount;
  setText(roomPage, (currentRoom + 1) + ' / ' + roomCount);

  const liveCount = state.agents.filter((agent) => agent.status === 'working').length;
  livePill.classList.toggle('live', state.orcaConnected);
  livePill.classList.toggle('offline', !state.orcaConnected);
  setText(livePill, demoMode ? '데모 · 작업 ' + agents.filter((agent) => agent.status === 'working').length :
    state.orcaConnected ? '연결됨 · 작업 ' + liveCount : '연결 끊김');
  setText(agentCountEl, String(agents.length));
  syncRoster(agents);
  renderInspector(selected);
  renderRuns();
  syncScene(agents);
}

function changeRoom(offset) {
  const index = currentRoom + offset;
  if (index < 0 || index >= roomCount) return;
  selectAgent(orderedAgents()[index * DESKS.length].id);
}

async function fetchState() {
  try {
    const response = await fetch('/api/state', { cache: 'no-store' });
    if (!response.ok) throw new Error('HTTP ' + response.status);
    state = await response.json();
  } catch {
    state.orcaConnected = false;
  }
  syncUi();
  setTimeout(fetchState, 3000);
}

function hitTest(event) {
  const bounds = canvas.getBoundingClientRect();
  const x = (event.clientX - bounds.left) * WIDTH / bounds.width;
  const y = (event.clientY - bounds.top) * HEIGHT / bounds.height;
  return hitboxes.findLast((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
}

canvas.addEventListener('click', (event) => {
  const hit = hitTest(event);
  if (hit?.kind === 'cat') petCat();
  else if (hit) selectAgent(hit.id);
});
canvas.addEventListener('pointermove', (event) => {
  canvas.style.cursor = hitTest(event) ? 'pointer' : 'default';
});
btnTheme.addEventListener('click', () => {
  themeIndex = (themeIndex + 1) % THEMES.length;
  const theme = THEMES[themeIndex];
  document.getElementById('theme-icon').textContent = theme.icon;
  document.getElementById('theme-name').textContent = theme.name;
  btnTheme.setAttribute('aria-label', '창밖 날씨 전환. 현재 ' + theme.name);
  roomDirty = true;
});
btnCat.addEventListener('click', petCat);
btnPrivacy.addEventListener('click', () => {
  privacyMode = !privacyMode;
  btnPrivacy.setAttribute('aria-pressed', String(privacyMode));
  syncUi();
});
btnDemo.addEventListener('click', () => {
  demoMode = !demoMode;
  btnDemo.setAttribute('aria-pressed', String(demoMode));
  syncUi();
});
roomPrev.addEventListener('click', () => changeRoom(-1));
roomNext.addEventListener('click', () => changeRoom(1));
new ResizeObserver(([entry]) => {
  cssWidth = entry.contentRect.width;
  cssHeight = entry.contentRect.height;
  speechDirty = true;
}).observe(stage);

function updateClock() {
  const now = new Date();
  clockEl.dateTime = now.toISOString();
  clockEl.textContent = clockFormat.format(now) + ' KST';
  if (now.getUTCSeconds() === 0) roomDirty = true;
}

updateClock();
setInterval(updateClock, 1000);
fetchState();
requestAnimationFrame(frame);
