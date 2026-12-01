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
  {
    id: 'rain', icon: '☂', name: '서울 빗밤',
    back: ['#172b45', '#0c152e', '#090f1f'], atmosphere: '#4a88bc54', grid: '#829dd91b',
    walls: [['#254460', '#4c6980', '#394f62'], ['#535c72', '#383b53', '#292e45']],
    panels: ['#1e394c', '#2c3146'], cap: '#829bab', trim: '#aa9481',
    wood: ['#77513e', '#895a43', '#a16b49', '#976044', '#ad774e'],
    edge: ['#523c40', '#2b2538', '#402c35'], spill: '#76caff85', lamp: '#ffb65aab',
    sky: ['#182944', '#3b5981', '#ab7892'], ridge: ['#556585', '#2b425e'],
    buildings: ['#3f506e', '#253751', '#162941'], glass: '#b5dcff', light: '#ffc785',
    upholstery: ['#4a9292', '#275265', '#356d75'], rug: ['#234353', '#2f666c', '#387e7c', '#edb679'],
  },
  {
    id: 'sunset', icon: '◒', name: '노을',
    back: ['#634052', '#352639', '#211b31'], atmosphere: '#fc8f7861', grid: '#ed9b821f',
    walls: [['#5d4a70', '#b78478', '#f3ab82'], ['#df9990', '#b77476', '#785270']],
    panels: ['#72505c', '#664659'], cap: '#f5c69c', trim: '#e9a472',
    wood: ['#a45c43', '#c67d53', '#db9761', '#bc704d', '#e3a26c'],
    edge: ['#6f413f', '#442939', '#6e4447'], spill: '#ffd385ab', lamp: '#ffcf7a7d',
    sky: ['#65547e', '#d88084', '#ffca81'], ridge: ['#b57987', '#76536e'],
    buildings: ['#9e6e7a', '#77576d', '#523d58'], glass: '#ffe4b5', light: '#fff0a6',
    upholstery: ['#68a29b', '#375e68', '#477c7a'], rug: ['#46394b', '#774b5b', '#8b5868', '#ffd395'],
  },
  {
    id: 'day', icon: '☀', name: '낮',
    back: ['#839d9e', '#536d79', '#324b5b'], atmosphere: '#c6f3db85', grid: '#deede831',
    walls: [['#88a7a6', '#b9d2c6', '#e3ebcf'], ['#f9ead1', '#e1ccb1', '#b39e92']],
    panels: ['#5d8481', '#8b8778'], cap: '#fff5db', trim: '#dcc4a3',
    wood: ['#bd9370', '#d4ae84', '#e5c49a', '#cfa780', '#ebcca5'],
    edge: ['#876d61', '#474b54', '#675650'], spill: '#fff5bcb8', lamp: '#fff4bf58',
    sky: ['#4fa9d3', '#9fd4e0', '#f2ecd0'], ridge: ['#98bab8', '#55857f'],
    buildings: ['#9dafb1', '#6f9098', '#4e727d'], glass: '#f0fff5', light: '#e3f2e6',
    upholstery: ['#6ca69b', '#3f6a70', '#578a82'], rug: ['#435b62', '#628381', '#6c948b', '#f1d198'],
  },
];
const PALETTES = {
  antigravity: { coat: '#a187d3', shade: '#5b498a', trim: '#f4d5fa', hair: '#392846', skin: '#f3c499', eye: '#3b2b43' },
  codex: { coat: '#50b5a4', shade: '#25696b', trim: '#c9f4d4', hair: '#263a40', skin: '#f5d4ac', eye: '#213e40' },
  claude: { coat: '#ef946b', shade: '#a25242', trim: '#ffe1a5', hair: '#6e3934', skin: '#f7caa2', eye: '#54322b' },
  other: { coat: '#79abcc', shade: '#435d80', trim: '#d2e8ef', hair: '#42374f', skin: '#dcaa88', eye: '#352e3b' },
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
const WINDOW_WIDTH = 235;
const WINDOW_HEIGHT = 99;
const MULLIONS = [74, 154];
const RAINDROPS = Array.from({ length: 76 }, (_, i) => ({
  x: (i * 59) % WINDOW_WIDTH, y: (i * 71) % 127, speed: 21 + (i % 7) * 12,
}));
const SEOUL_TOWER = 107;
const BUILDINGS = [
  [0, 10, 22], [11, 13, 30], [24, 13, 17], [40, 14, 26], [58, 13, 18],
  [75, 11, 21], [89, 9, 13], [101, 12, 11], [117, 15, 19],
  [134, 13, 24], [149, 11, 17], [163, 18, 28], [183, 16, 23], [201, 14, 34], [220, 17, 24],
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

function drawWalls(theme) {
  const crown = [iso(0, FLOOR_SIZE, WALL_HEIGHT), iso(0, 0, WALL_HEIGHT), iso(FLOOR_SIZE, 0, WALL_HEIGHT)];
  const bevel = crown.map(({ x, y }, index) => ({ x: x + (index - 1) * 5, y: y - (index === 1 ? 5 : 1) }));
  polygon([crown[0], bevel[0], bevel[1], crown[1]], theme.trim);
  polygon([crown[1], bevel[1], bevel[2], crown[2]], theme.cap);
  for (const [index, side] of ['left', 'right'].entries()) {
    ctx.save();
    wall(side, 0, WALL_HEIGHT);
    const w = FLOOR_SIZE * HALF_TILE_W;
    const seam = side === 'left' ? '#10232f40' : '#33243935';
    rect(0, 0, w, WALL_HEIGHT, 0, gradient(0, 0, w, 97, theme.walls[index]));
    rect(0, 105, w, 41, 0, gradient(0, 105, 0, 146, [theme.panels[index], theme.edge[0]]));
    for (let x = 18; x + 18 < w; x += 37) {
      rect(x - 9, 113, 30, 23, 1, '#00000012', seam);
      line([[x - 7, 135], [x + 20, 135], [x + 20, 115]], '#fff1db22', .7);
    }
    for (let x = 8; x < w; x += 12) line([[x, 3], [x, 104]], '#fff0dd0e', .65);
    rect(0, 103, w, 4, 0, theme.panels[index]);
    rect(0, 103, w, 1.1, 0, theme.trim);
    rect(0, 140, w, 6, 0, theme.edge[0]);
    rect(0, 140, w, 1, 0, '#fff1cd55');
    rect(0, 0, w, 2.8, 0, theme.cap);
    rect(0, 3, w, 2, 0, seam);
    ctx.restore();
  }
  const corner = iso(0, 0), left = iso(0, FLOOR_SIZE), right = iso(FLOOR_SIZE, 0);
  for (const p of [left, corner, right]) {
    line([[p.x, p.y - WALL_HEIGHT + 3], [p.x, p.y - 1]], theme.trim, 2.5);
  }
}

function windowSpace() {
  wall('left', 29, WALL_HEIGHT - 13);
}

function drawSkyline(theme) {
  const w = WINDOW_WIDTH;
  const h = WINDOW_HEIGHT;
  const night = theme.id === 'rain';
  const day = theme.id === 'day';
  rect(0, 0, w, h, 0, gradient(0, 0, 0, h, theme.sky));

  const [sunX, sunY, radius] = night ? [199, 22, 6] : day ? [193, 20, 10] : [41, 40, 15];
  glow(sunX, sunY, 42, 32, night ? '#bfd4f796' : '#fff0a2bf');
  ellipse(sunX, sunY, radius, radius, night ? '#e2e5f3' : '#fff1bd');
  if (night) {
    ellipse(sunX + 2.7, sunY - 1.3, 5.3, 5.3, '#546b8f');
    for (let i = 0; i < 29; i++) {
      const x = (i * 67 + 6) % w;
      const y = (i * 13 + 2) % 42;
      ellipse(x, y, i % 6 ? .38 : .84, i % 6 ? .4 : .88, '#d6e8ffb5');
    }
  }
  const clouds = night ? ['#33486da6', '#a3b5ca30'] : day ? ['#c6e3e9e0', '#fff9eadd'] : ['#9b64876f', '#ffd7bdb3'];
  for (const [x, y, width] of [[20, 24, 31], [70, 13, 26], [143, 30, 34], [221, 22, 26]]) {
    ellipse(x, y + 2, width, 3.5, clouds[0]);
    ellipse(x - width * .27, y, width * .66, 2.6, clouds[1]);
    ellipse(x + width * .22, y - 1.9, width * .46, 2.4, clouds[1]);
  }

  polygon([
    { x: 0, y: 58 }, { x: 22, y: 48 }, { x: 42, y: 54 }, { x: 61, y: 48 },
    { x: 82, y: 60 }, { x: 129, y: 60 }, { x: 164, y: 48 }, { x: 185, y: 46 },
    { x: 204, y: 54 }, { x: 235, y: 41 }, { x: 235, y: 82 }, { x: 0, y: 82 },
  ], theme.ridge[0]);
  polygon([
    { x: 0, y: 66 }, { x: 27, y: 61 }, { x: 55, y: 66 }, { x: 82, y: 59 },
    { x: 94, y: 51 }, { x: 107, y: 48 }, { x: 118, y: 52 }, { x: 130, y: 59 },
    { x: 149, y: 63 }, { x: 176, y: 62 }, { x: 200, y: 67 }, { x: 235, y: 61 },
    { x: 235, y: 83 }, { x: 0, y: 83 },
  ], gradient(0, 49, 0, 83, [theme.ridge[1], theme.buildings[0]]));
  const tower = SEOUL_TOWER;
  if (!day) glow(tower, 30, 16, 17, '#ffca997b');
  polygon([
    { x: tower - 3, y: 52 }, { x: tower - 1.35, y: 33 },
    { x: tower + 1.35, y: 33 }, { x: tower + 3, y: 52 },
  ], theme.buildings[2]);
  line([[tower, 18], [tower, 28]], theme.buildings[2], 1.5);
  rect(tower - 5.5, 27, 11, 7, 2.5, theme.buildings[2]);
  rect(tower - 4.5, 29.2, 9, 2.2, 1, theme.light);
  ellipse(tower, 18, 1.2, 1.2, night ? '#ffa99a' : '#fff5cf');

  for (let i = 0; i < 33; i++) {
    const x = i * 7.3;
    const height = 6 + i * 13 % 18;
    rect(x, 77 - height, 4 + i % 4, height, .4, theme.buildings[0]);
  }
  BUILDINGS.forEach(([x, width, height], i) => {
    const y = 79 - height;
    rect(x, y, width, height, .55, gradient(x, 0, x + width, 0, [theme.buildings[1], theme.buildings[2]]));
    rect(x + 2, y - 1.6, width - 4, 2, .5, theme.buildings[1]);
    if (i % 4 === 1) line([[x + width * .6, y], [x + width * .6, y - 5]], theme.buildings[2], .8);
    for (let col = x + 2; col < x + width - 1; col += 3.6) {
      for (let row = y + 4; row < 78; row += 4.8) {
        const lit = (Math.round(col * 3 + row * 3) + i) % 7 < 3;
        const color = day ? '#d9ebe49a' : lit ? [theme.light, '#99d6e9', '#f8b1cd'][i % 3] : '#b6bdd13c';
        rect(col, row, 1.55, 1.65, .35, color);
      }
    }
  });
  rect(0, 79, w, h - 79, 0, gradient(0, 79, 0, h, [theme.ridge[1], theme.sky[1], theme.buildings[2]]));
  for (let i = 0; i < 74; i++) {
    const x = (i * 53.7) % w;
    const y = 82 + (i * 7.3) % 17;
    line([[x, y], [x + 1.5 + i % 9, y]], i % 4 ? theme.light + '5c' : theme.glass + '88', .58);
  }
  line([[0, 87], [22, 83], [42, 83], [57, 86], [73, 88]], theme.buildings[2], 1.8);
  for (const x of [16, 30, 47, 61]) {
    line([[x, 85], [x, 92]], theme.buildings[2], 1.3);
    ellipse(x, 84, .75, .75, theme.light);
  }
}

function drawWindow(theme) {
  const w = WINDOW_WIDTH;
  const h = WINDOW_HEIGHT;
  ctx.save();
  windowSpace();
  rect(-9, -3, w + 20, h + 18, 4, '#15233491');
  rect(-5, -5, w + 10, h + 11, 3, gradient(0, 0, w, h, [theme.cap, theme.trim, theme.edge[0]]));
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 1.7);
  ctx.clip();
  drawSkyline(theme);
  rect(0, 0, w, h, 0, gradient(0, 0, 33, h, ['#eef9ff29', '#9accf700', '#c6ecff18']));
  for (const x of [0, 82, 167]) {
    polygon([
      { x: x + 5, y: 0 }, { x: x + 13, y: 0 },
      { x: x + 54, y: h }, { x: x + 46, y: h },
    ], theme.glass + '1c');
  }
  ctx.restore();
  for (const x of MULLIONS) {
    rect(x, 0, 4, h, 0, '#253849');
    rect(x, 0, 1.2, h, 0, theme.trim);
  }
  rect(-8, h - 1, w + 16, 4, 1.25, theme.cap);
  rect(-8, h + 3, w + 16, 5, 1.25, theme.trim);
  ctx.restore();
}

function drawRain(time) {
  ctx.save();
  windowSpace();
  ctx.beginPath();
  for (const [start, end] of [[0, MULLIONS[0]], [MULLIONS[0] + 4, MULLIONS[1]], [MULLIONS[1] + 4, WINDOW_WIDTH]]) {
    ctx.rect(start + 1, 1, end - start - 2, WINDOW_HEIGHT - 3);
  }
  ctx.clip();
  RAINDROPS.forEach((drop, i) => {
    const y = ((drop.y + time * drop.speed) % 116) - 8;
    const x = drop.x + 15 - y * .17;
    const length = i % 3 ? 4 + i % 6 : 15;
    line([[x + length * .21, y - length], [x, y]], i % 3 ? '#d3efff37' : '#e2f4ff80', i % 4 ? .65 : 1.1);
    if (i % 7 === 0) ellipse(x, y, .76, 1.4, '#e8f5ffa6');
  });
  ctx.restore();
}

function drawWallDetails(theme) {
  ctx.save();
  wall('right', 40, WALL_HEIGHT - 25);
  glow(64, 8, 94, 68, theme.lamp);
  rect(2, 4, 131, 61, 4, '#151c2f55');
  rect(0, 0, 130, 61, 4, gradient(0, 0, 104, 58, ['#b98155', '#523b45']), '#281f354e');
  rect(4, 4, 122, 52, 2, gradient(0, 0, 110, 60, ['#fbe7bd', '#e8c69d', '#f7d9ad']));
  line([[14, 15], [43, 15]], '#5e5657', 2.2);
  for (let i = 0; i < 4; i++) {
    rect(13, 23 + 6 * i, 2, 2, .6, i < 2 ? '#719680' : '#bf7a66');
    line([[19, 24 + 6 * i], [41 - i % 3 * 4, 24 + 6 * i]], '#8e756f', 1);
  }
  for (const [x, y, color] of [[53, 13, '#f4ae65'], [76, 17, '#d69393'], [99, 11, '#8fba9f'], [61, 34, '#97b6cd'], [96, 33, '#e2a675']]) {
    rect(x + 1, y + 2, 16, 14, 1, '#6c4d444e');
    rect(x, y, 16, 14, 1, color);
    rect(x + 5, y - 1, 5, 2, .8, '#fff4dacf');
    line([[x + 3, y + 6], [x + 12, y + 6]], '#634e569e', .8);
    line([[x + 3, y + 9], [x + 10, y + 9]], '#634e567d', .7);
  }
  rect(54, 56, 75, 4, 1, '#b88263');
  rect(97, 53, 14, 3, 1, '#457c70');
  line([[51, -9], [51, -5], [54, -3]], '#483946', 2.3);
  line([[81, -9], [81, -5], [78, -3]], '#483946', 2.3);
  rect(42, -5, 48, 5, 1.5, '#64464a');
  rect(44, -1, 43, 2, .7, '#ffe0a2');
  ctx.restore();

  const clock = iso(4.5, 0, 106);
  ellipse(clock.x + 2, clock.y + 3, 15, 15, '#23192c61');
  ellipse(clock.x, clock.y, 15, 15, gradient(clock.x - 12, clock.y - 14, clock.x + 12, clock.y + 14, ['#f1ca93', '#8a665c']));
  ellipse(clock.x, clock.y, 12.4, 12.4, '#faead1', '#795c56');
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    ellipse(clock.x + 9.6 * Math.sin(a), clock.y - 9.6 * Math.cos(a), .72, .82, '#7b6255');
  }
  const seoul = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const minute = seoul.getUTCMinutes();
  const hourAngle = (seoul.getUTCHours() + minute / 60) * Math.PI / 6;
  const minuteAngle = minute * Math.PI / 30;
  line([[clock.x, clock.y], [clock.x + 5.8 * Math.sin(hourAngle), clock.y - 5.8 * Math.cos(hourAngle)]], '#564451', 1.7);
  line([[clock.x, clock.y], [clock.x + 8.3 * Math.sin(minuteAngle), clock.y - 8.3 * Math.cos(minuteAngle)]], '#9e5b4c', 1.3);
  ellipse(clock.x, clock.y, 1.5, 1.5, '#a7594a');

  ctx.save();
  wall('right', 208, WALL_HEIGHT - 70);
  rect(-3, 4, 77, 7, 2, '#261d3244');
  rect(-3, 0, 78, 5, 1.2, theme.trim);
  rect(-1, 5, 74, 2.1, .6, '#513a414f');
  for (const [x, w, h, color] of [[3, 5, 17, '#ab604e'], [9, 7, 22, '#417882'], [17, 5, 18, '#d8a364'], [23, 8, 26, '#786286'], [32, 5, 16, '#b47d54']]) {
    rect(x, -h, w, h, .8, color, '#483b4b58');
    line([[x + 1, -h + 4], [x + w - 1, -h + 4]], '#ffefc495');
    line([[x + 1, -2], [x + w - 1, -2]], '#ffefc459', .7);
  }
  rect(44, -24, 25, 24, 1.4, '#6c4c4a', theme.trim);
  rect(46, -22, 21, 19, 1, '#cfdecc');
  ellipse(61, -16, 2.1, 2.1, '#dca071');
  polygon([{ x: 47, y: -4 }, { x: 53, y: -15 }, { x: 59, y: -8 }, { x: 64, y: -13 }, { x: 67, y: -4 }], '#648b84');
  ctx.restore();
}

function drawFloor(theme) {
  const [left, inner, right] = theme.edge;
  glow(400, 482, 330, 83, '#080b1cd9');
  polygon([iso(0, 7), iso(7, 7), iso(7, 7, -21), iso(0, 7, -21)], gradient(99, 380, 400, 526, [left, inner]));
  polygon([iso(7, 0), iso(7, 7), iso(7, 7, -21), iso(7, 0, -21)], gradient(700, 350, 415, 526, [right, inner]));
  plane(0, 0, 7, 7, theme.wood[0]);
  for (let row = 0; row < 18; row++) {
    const y = row * 7 / 18;
    const depth = 7 / 18;
    let x = 0;
    let length = [1.45, .82, 2.18, 1.82][row % 4];
    let board = 0;
    while (x < 7) {
      const w = Math.min(length, 7 - x);
      const color = theme.wood[(board * 3 + row * 7) % theme.wood.length];
      plane(x, y, w, depth, color, '#3420392e');
      if (w > .64) {
        for (let grain = 0; grain < 3; grain++) {
          const grainX = .08 + .14 * grain;
          const grainY = y + .08 + .09 * grain;
          const a = iso(x + grainX, grainY);
          const b = iso(x + w * .54, grainY + .024);
          const c = iso(x + w - grainX, grainY);
          line([[a.x, a.y], [b.x, b.y], [c.x, c.y]], grain % 2 ? '#40243638' : '#fff0c838', .65);
        }
      }
      x += w;
      length = [2.12, 1.82, 2.43][(row + board) % 3];
      board++;
    }
  }
  const a = iso(0, 7), b = iso(7, 7), c = iso(7, 0);
  line([[a.x, a.y], [b.x, b.y], [c.x, c.y]], theme.trim, 2);
  line([[a.x + 1, a.y + 8], [b.x, b.y + 8], [c.x - 1, c.y + 8]], '#ffd4a755', 1);
  line([[a.x + 1, a.y + 18], [b.x, b.y + 18], [c.x - 1, c.y + 18]], '#170f2988', 1);

  glow(322, 277, 210, 96, theme.spill);
  for (const y of [1.03, 2.85, 4.67]) {
    const a = iso(0, y);
    const b = iso(4.65, y + .26);
    const light = gradient(a.x, a.y, b.x, b.y, [theme.spill, '#ffffff00']);
    polygon([a, b, iso(4.65, y + 1.69), iso(0, y + 1.6)], light);
  }
  for (const { x, y } of DESKS) {
    const p = iso(x + .5, y + .03);
    glow(p.x + 5, p.y + 5, 48, 23, theme.lamp);
  }
}

function drawRug(theme) {
  const x = 2.04, y = 5.02, w = 3.85, d = 1.72;
  const [edge, border, field, thread] = theme.rug;
  plane(x + .02, y + .04, w, d, '#18182f61');
  plane(x, y, w, d, edge, '#39283c');
  plane(x + .08, y + .08, w - .16, d - .16, border, thread);
  plane(x + .26, y + .23, w - .52, d - .46, field, thread + 'b0');
  for (let n = .09; n < w; n += .085) {
    const a = iso(x + n, y + d), b = iso(x + n + .012, y + d + .1);
    line([[a.x, a.y], [b.x, b.y]], thread + 'ac', .8);
  }
  for (let n = .64; n < w - .38; n += .64) {
    const midX = x + n, midY = y + d / 2;
    polygon([iso(midX - .24, midY), iso(midX, midY - .31), iso(midX + .24, midY), iso(midX, midY + .31)], border, thread + 'b4');
    plane(midX - .065, midY - .065, .13, .13, thread);
    plane(midX - .044, y + .34, .088, .088, thread + '75');
    plane(midX - .044, y + d - .428, .088, .088, thread + '75');
  }
  for (let n = .24; n < d - .14; n += .071) {
    const a = iso(x + .29, y + n), b = iso(x + w - .29, y + n);
    line([[a.x, a.y], [b.x, b.y]], '#fff7d215', .55);
  }
}

function drawCatBed() {
  const p = iso(CAT_STOPS[0].x, CAT_STOPS[0].y);
  ellipse(p.x + 1, p.y + 3, 20, 8.2, '#251e2d6e');
  ellipse(p.x, p.y + 1, 19, 8, '#81584c', '#4b3e46');
  ellipse(p.x, p.y - 2, 19, 8, '#c38a61', '#e0b07e');
  ellipse(p.x, p.y - 1.5, 15.8, 5.5, '#675068');
  ellipse(p.x, p.y - 1.3, 13.7, 4.3, '#94778d');
  for (let i = -4; i <= 4; i++) {
    const x = i * 3.8;
    const y = Math.sqrt(1 - x ** 2 / 19 ** 2) * 7;
    line([[p.x + x, p.y + y + 2], [p.x + x + 2, p.y + y - 1.5]], '#f2bc83a4', .75);
  }
}

function drawRoomBase(theme) {
  rect(0, 0, WIDTH, HEIGHT, 0, gradient(0, 0, 0, HEIGHT, theme.back));
  glow(358, 215, 360, 248, theme.atmosphere);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 255, WIDTH, HEIGHT - 255);
  ctx.clip();
  for (let n = -12; n <= 15; n++) {
    for (const [a, b] of [[iso(n, -22, -25), iso(n, 23, -25)], [iso(-22, n, -25), iso(23, n, -25)]]) {
      const ink = gradient(0, 260, 0, HEIGHT, ['#ffffff00', theme.grid, '#ffffff00']);
      line([[a.x, a.y], [b.x, b.y]], ink, .85);
    }
  }
  ctx.restore();
  drawWalls(theme);
  drawFloor(theme);
  drawWindow(theme);
  drawWallDetails(theme);
  drawRug(theme);
  drawCatBed();
}

function drawPlant(x, y, size = 1) {
  const p = iso(x, y);
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.scale(size, size);
  glow(2, 2, 25, 10, '#271d32a8');
  ellipse(0, -1, 10, 3, '#553743');
  polygon([{ x: -11, y: -15 }, { x: 11, y: -15 }, { x: 8, y: -1 }, { x: -8, y: -1 }], gradient(-11, 0, 12, 0, ['#633c46', '#dd926d', '#a65049']));
  for (const band of [-10, -7, -4]) line([[-9, band], [0, band + 2], [9, band]], '#ffe0a64d', .7);
  ellipse(0, -15, 12, 4.2, '#ebb892', '#9a5a4c');
  ellipse(0, -15.4, 9.2, 2.9, '#4e3c42');
  for (const [lx, ly, angle, color] of [[-11, -34, -.64, '#408271'], [6, -38, .48, '#357b70'], [-1, -44, -.13, '#7da481'], [15, -27, 1.02, '#46927d'], [-15, -25, -.98, '#8cb888'], [5, -25, .24, '#6ba591']]) {
    line([[0, -14], [lx, ly]], '#436e59', 1.35);
    ellipse(lx, ly, 4.65, 10.7, gradient(lx - 4, ly + 5, lx + 4, ly - 6, ['#245955', color, '#9db689']), '#36615b', angle);
    line([[lx - Math.sin(angle) * 7, ly + 5], [lx + Math.sin(angle) * 7, ly - 6]], '#d6e5ad77', .7);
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
  glow(p.x, p.y + 12, 51, 21, '#231c30ac');
  box(.19, 5.38, .91, 1.35, 0, 24, ['#5a847e', '#255357', '#35696c']);
  box(.14, 5.33, 1.02, 1.46, 24, 4, ['#e7d4b9', '#a68a7f', '#c1a695']);
  for (const x of [.26, .66]) {
    polygon([iso(x, 6.74, 20), iso(x + .36, 6.74, 20), iso(x + .36, 6.74, 4), iso(x, 6.74, 4)], '#38636a', '#203945');
    const pull = iso(x + .18, 6.74, 16);
    line([[pull.x - 3, pull.y - 1.3], [pull.x + 3, pull.y + 1.3]], '#ebc594', 1.6);
  }
  const m = iso(.38, 6.18, 28);
  ellipse(m.x + 2, m.y, 17, 5, '#64504969');
  rect(m.x - 14, m.y - 31, 30, 31, 5, gradient(m.x - 14, m.y - 31, m.x + 16, m.y, ['#dc8c73', '#944a4d', '#512f44']), '#623845');
  rect(m.x - 13, m.y - 29, 27, 7, 3, '#ce8370');
  line([[m.x - 10, m.y - 28], [m.x + 11, m.y - 28]], '#ffd1a9', .75);
  rect(m.x - 10, m.y - 19, 20, 16, 3, '#292b3e');
  rect(m.x - 4, m.y - 19, 8, 4, 1, '#b59e8e');
  rect(m.x - 11, m.y - 3, 23, 4, 1, '#d2bb9f');
  ellipse(m.x + 8, m.y - 24, 1.55, 1.55, brewing ? '#aff5bb' : '#f0c580');
  if (brewing) {
    glow(m.x + 8, m.y - 24, 7, 6, '#a4edab72');
    line([[m.x - 1, m.y - 15], [m.x - 1, m.y - 14 + (time * 27 % 5)]], '#e3a96f', 1);
  }
  drawMug(m.x, m.y - 7, '#f9dbc0', .76);
  drawSteam(m.x - 2, m.y - 12, time);
  const tray = iso(.67, 5.67, 28);
  ellipse(tray.x, tray.y, 10, 5, '#9a7467', '#89695f');
  drawMug(tray.x - 3, tray.y - 2, '#bdcfb5', .69);
  drawMug(tray.x + 4, tray.y, '#f8d695', .66);
}

function drawCouch(theme) {
  const x = 2.19, y = 5.52, w = 2.48, d = .86;
  const p = iso(x + w / 2, y + d / 2);
  const [light, dark, mid] = theme.upholstery;
  glow(p.x, p.y + 10, 68, 21, '#231b2caa');
  for (const corner of [[x + .12, y + d - .1], [x + w - .25, y + d - .1], [x + w - .18, y + .06]]) {
    box(corner[0], corner[1], .12, .11, 0, 6, ['#e3b17f', '#654449', '#936a58']);
  }
  box(x, y, w, d, 5, 13, [mid, dark, mid]);
  box(x, y + d - .2, w, .25, 17, 23, [light, mid, dark]);
  box(x, y - .04, .19, d + .07, 16, 11, [light, dark, mid]);
  box(x + w - .19, y - .04, .19, d + .07, 16, 11, [light, dark, mid]);
  const a = iso(x + .12, y + d + .041, 37), b = iso(x + w - .11, y + d + .041, 37);
  line([[a.x, a.y], [b.x, b.y]], '#e3d9ae91', .85);
  for (let i = 0; i < 3; i++) {
    const sx = x + .21 + i * .70;
    box(sx, y + .04, .66, .54, 17, 4, [light, mid, dark]);
    const seam = iso(sx + .33, y + d + .045, 29);
    ellipse(seam.x, seam.y, 1.25, .9, dark);
  }
  const cushion = iso(x + .39, y + d - .20, 33);
  ctx.save();
  ctx.translate(cushion.x, cushion.y);
  ctx.rotate(-.24);
  rect(-8, -6, 16, 12, 3, '#f2c983', '#af775c');
  line([[-5, 1], [-2, -2], [2, 2], [5, -1]], '#fff0c3', 1);
  ctx.restore();
}

function drawStool() {
  const p = iso(5.2, 5.6);
  glow(p.x, p.y + 2, 21, 8, '#30233d9f');
  rect(p.x - 13, p.y - 12, 26, 11, 5, gradient(p.x - 13, p.y, p.x + 13, p.y, ['#60465e', '#a87580', '#754c66']));
  ellipse(p.x, p.y - 12, 13, 6, '#bd918e', '#754f64');
  ellipse(p.x, p.y - 12, 9.7, 4.2, '#0000', '#edd3a885');
  ellipse(p.x, p.y - 12, 2, 1.2, '#8c656e');
}

function drawSideTable() {
  const p = iso(4.65, 6.34);
  glow(p.x, p.y + 2, 22, 8, '#613b4bbb');
  for (const x of [-10, 4, 12]) line([[p.x + x, p.y - 9], [p.x + x * .84, p.y]], '#6f4947', 2.8);
  ellipse(p.x, p.y - 11, 18, 8.5, '#85594e');
  ellipse(p.x, p.y - 13, 18, 8.5, '#e6c2a1', '#a97b65');
  ellipse(p.x, p.y - 13, 15.6, 6.7, '#0000', '#fff1c7a1');
  rect(p.x - 10, p.y - 16, 10, 6, 1, '#7d637d');
  line([[p.x - 8, p.y - 14], [p.x - 3, p.y - 14]], '#e8c8ab', .7);
  drawMug(p.x + 6, p.y - 16, '#fff1ce', .69);
}


function deskSeat(desk) {
  return { x: desk.x + .36, y: desk.y + .56, pose: 'chair' };
}

function drawChair(pos, occupied) {
  const p = iso(pos.x, pos.y);
  glow(p.x, p.y + 1, 19, 8, '#271d33a5');
  line([[p.x, p.y - 12], [p.x, p.y - 4]], '#b7947d', 2.7);
  line([[p.x - 10, p.y - 2], [p.x, p.y - 5], [p.x + 10, p.y - 2]], '#3f3a4e', 2);
  for (const x of [-10, 0, 10]) ellipse(p.x + x, p.y - 1, 2.7, 1.85, '#372f43');
  rect(p.x - 12, p.y - 16, 25, 8, 4, '#3f4561');
  ellipse(p.x, p.y - 14, 11.5, 4.8, '#647486', '#a2a39e');
  const high = occupied ? 26 : 33;
  rect(p.x - 13, p.y - high, 18, high - 15, 6, gradient(p.x - 13, p.y - high, p.x + 5, p.y - 15, ['#7c8ea1', '#48465f']), '#464254');
  line([[p.x - 10, p.y - high + 4], [p.x + 1, p.y - high + 4]], '#d2c8b27c', .85);
}

function drawDesk(desk, activity, time, index, theme) {
  const active = Boolean(activity);
  const { x, y } = desk;
  const p = iso(x, y);
  glow(p.x + 4, p.y + 5, 48, 19, '#291d33a0');
  for (const [dx, dy] of [[-.57, -.35], [.5, -.35], [-.57, .28], [.5, .28]]) {
    box(x + dx, y + dy, .1, .09, 0, 26, ['#bcb299', '#45556a', '#303b53']);
    box(x + dx, y + dy, .1, .09, 0, 4, ['#d6ac7e', '#8c6c60', '#6d5152']);
  }
  const desktop = gradient(p.x - 38, p.y - 47, p.x + 35, p.y - 16, ['#ffe0ae', theme.wood[4], '#e5b081']);
  box(x - .63, y - .41, 1.29, .83, 24, 4, [desktop, '#835547', '#b98064']);
  const mat = iso(x + .08, y + .20, 28);
  plane(x - .2, y + .045, .57, .34, '#445266', '#756268', 28);
  glow(mat.x + 5, mat.y, 28, 11, theme.spill);
  const accent = iso(x - .53, y + .35, 28);
  const edge = iso(x + .56, y + .35, 28);
  line([[accent.x, accent.y], [edge.x, edge.y]], '#fff0bc', 1.1);

  const monitor = iso(x - .17, y - .07, 28);
  const lamp = iso(x + .46, y - .28, 28);
  const k = iso(x + .15, y + .21, 28);
  ellipse(lamp.x, lamp.y, 6.3, 2.8, '#a07a66', '#74646b');
  line([[lamp.x, lamp.y - 2], [lamp.x, lamp.y - 18], [lamp.x - 5, lamp.y - 24]], '#544c60', 2.8);
  line([[lamp.x - .65, lamp.y - 3], [lamp.x - .65, lamp.y - 18]], '#e2b789', 1);
  glow(lamp.x - 7, lamp.y - 13, 23, 21, theme.lamp);
  ellipse(lamp.x - 7, lamp.y - 20, 7.2, 2.25, '#ffebb4');
  rect(lamp.x - 14, lamp.y - 25, 14, 6, [5, 5, 1, 1], index % 2 ? '#635f72' : '#a25f4c');
  line([[lamp.x - 12, lamp.y - 23], [lamp.x - 3, lamp.y - 23]], '#efd0a39c', .8);

  ellipse(monitor.x, monitor.y, 10, 3.8, '#9c786b');
  rect(monitor.x - 3.5, monitor.y - 6, 7, 6, 1.5, '#9f8a85');
  ctx.save();
  ctx.translate(monitor.x - 17, monitor.y - 31);
  ctx.transform(1, .20, 0, 1, 0, 0);
  rect(-2, 0, 38, 26, 4, '#7e6c75', '#564756');
  rect(0, 0, 35, 24, 3, gradient(0, 0, 35, 24, ['#f5e6cd', '#c9af9c']), '#77636a');
  rect(3, 3, 26, 18, 2.25, active ? '#1e4043' : '#283244', '#676473');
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
    line([[8, 13], [24, 13]], '#777f9a', .85);
    ellipse(8 + (time * 3 + index * 4) % 16, 13, 1.6, 1.6, '#c8a8bd');
  }
  polygon([{ x: 5, y: 4 }, { x: 22, y: 4 }, { x: 12, y: 19 }, { x: 5, y: 19 }], '#b6f0e91a');
  ellipse(32, 19, 1.2, 1.2, active ? '#5eab88' : '#9b777e');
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

  if (agent.id === selectedId) {
    glow(p.x, p.y + 3, 32, 14, '#ffe4a67d');
    ellipse(p.x, p.y + 3, 24, 10, '#f8c97934', '#ffe3af');
    ellipse(p.x, p.y + 3, 19, 7, '#0000', '#ffe3af64');
  }
  glow(p.x, p.y + 1, 23, 9, '#2823369b');
  if (atDesk) drawChair(actor, true);
  for (const sign of [-1, 1]) {
    const footX = x + sign * 6 + step * 2.8 * sign - (typing ? 3 : 0);
    const footY = y + sign * step * 3 - (seated ? 2 : 0);
    const leg = [[x + sign * 5, y - 14]];
    if (seated) leg.push([x + sign * 5 - 3, y - 8]);
    leg.push([footX, footY - 3]);
    line(leg, pal.shade, 5.8);
    ellipse(footX + 1, footY - 1, 5.5, 2.8, pal.eye);
    line([[footX - 1, footY - 2], [footX + 3, footY - 2]], '#fff0d093', .7);
  }

  const shoulder = y - 24;
  rect(x - 12.5, shoulder - 4, 25, 18, [8, 8, 5, 5], gradient(x - 12, shoulder + 8, x + 13, shoulder - 4, [pal.shade, pal.coat, pal.trim]), pal.shade);
  rect(x - .8, shoulder + 4, 1.6, 9, .8, pal.trim);
  polygon([{ x: x - 6, y: shoulder - 3 }, { x: x + 6, y: shoulder - 3 }, { x, y: shoulder + 5.5 }], pal.trim, pal.shade, .6);
  rect(x + 5, shoulder + 4, 4.4, 3.1, .65, '#f8dfb0', pal.shade);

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
    ellipse(handX, handY, 3.4, 2.7, pal.skin, '#a4706255');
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
  ellipse(x, head - 2, 14.9, 13.5, gradient(x - 10, head - 14, x + 11, head + 3, [pal.shade, pal.hair]), '#2a203696');
  ellipse(x - 12.5, head + 1.8, 3.3, 3.9, pal.skin);
  ellipse(x + 12.5, head + 1.8, 3.3, 3.9, pal.skin);
  ellipse(x, head + .5, 12.6, 11.6, gradient(x, head - 9, x, head + 10, [pal.skin, pal.skin, '#de9d7c']));
  if (agent.agent === 'claude') {
    ellipse(x - 6, head - 9.5, 8, 5.4, pal.hair, undefined, -.22);
    ellipse(x + 1, head - 11, 8.1, 5.9, pal.hair);
    ellipse(x + 8, head - 8, 5.6, 5, pal.hair, undefined, .48);
    ellipse(x + 10.5, head - 4, 4, 4.8, pal.hair, undefined, -.30);
    line([[x - 9, head - 10], [x - 4, head - 13], [x + 1, head - 12]], '#efa28280', .95);
  } else {
    ellipse(x - 3, head - 8, 10.4, 5.2, pal.hair, undefined, -.28);
    ellipse(x + 6, head - 9, 6.6, 4.5, pal.hair, undefined, .33);
    ellipse(x - 10, head - 4, 3.5, 4.2, pal.hair, undefined, .56);
    line([[x - 10, head - 8], [x - 5, head - 12], [x + 1, head - 11]], pal.coat + '8c', .95);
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
    glow(x, halo, 15, 8, '#ffbd867f');
    ellipse(x, halo, 8.8, 3.1, '#f1c68136', '#573e58');
    ellipse(x, halo, 7.6, 2.4, '#0000', '#ffe4a4');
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
  const fur = '#de965d';
  const stripe = '#9b5842';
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
  ellipse(-19, -11 + Math.sin(time * 3) * 3.7, 1.5, 1.5, '#efbc83');
  for (const sign of [-1, 1]) {
    const foot = sign * 7 + gait * sign * 2.8;
    ellipse(foot, curled ? -1 : -1.8 - Math.max(0, gait * sign) * 2.4, 3.7, 2, stripe);
  }
  ellipse(-3.7, curled ? -4.6 : -6.8, curled ? 10 : 10.8, curled ? 5.1 : 6, gradient(-10, -12, 2, 0, ['#f2bc7e', fur, '#b46b4d']), stripe);
  for (const x of [-8, -3, 2]) line([[x - 1, -10], [x + 1.2, -7]], '#ab65497d', 1.45);
  const head = curled ? -7.8 : -12;
  for (const x of [2, 10]) {
    polygon([{ x, y: head }, { x: x + .3, y: head - 9 }, { x: x + 5, y: head - .8 }], fur, stripe);
    line([[x + 1.4, head - 5], [x + 2.4, head - 2]], '#f0aa91', 1.25);
  }
  ellipse(8.2, head, 7.2, 5.7, '#e6a66e', stripe);
  ellipse(11.5, head + 2, 3.6, 2.3, '#f5d8ad');
  ellipse(13.3, head + .9, 1, .74, '#814844');
  line([[12.5, head + 2], [16.4, head + 1.4]], '#f5ddae', .7);
  line([[12.2, head + 3], [16.2, head + 3.4]], '#f5ddae', .7);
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
  const theme = THEMES[themeIndex];
  const scaleX = canvas.width / WIDTH;
  const scaleY = canvas.height / HEIGHT;
  if (roomDirty) {
    ctx = roomContext;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.lineJoin = ctx.lineCap = 'round';
    drawRoomBase(theme);
    ctx = sceneContext;
    roomDirty = false;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(roomLayer, 0, 0);
  ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  ctx.lineJoin = ctx.lineCap = 'round';
  if (theme.id === 'rain') drawRain(time);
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
    { depth: 8.04, draw: () => drawCouch(theme) },
    { depth: 10.35, draw: drawStool },
    { depth: cat.x + cat.y + .03, draw: () => drawCat(now, time) },
    { depth: 11, draw: drawSideTable },
    { depth: 12.87, draw: () => drawPlant(6.32, 6.55, .98) },
  ];
  DESKS.forEach((desk, index) => {
    const seated = placements.find((placement) => placement.index === index &&
      !placement.actor.walking && placement.actor.target.pose === 'chair');
    furniture.push({ depth: desk.x + desk.y, draw: () => drawDesk(desk, seated?.activity, time, index, theme) });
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
  document.body.dataset.theme = theme.id;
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
