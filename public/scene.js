// Nearly-overhead orthographic 2D colony-sim renderer for Orca Agent Office.
// Floor coordinates (x, y) map rectilinearly onto screen space with mild
// orthographic foreshortening (SY / SX = 0.875) while height lifts geometry
// strictly upward (-Y). Depth is conveyed through cutaway wall sections,
// south-facing furniture extrusions, soft contact shadows, and Y-sorted layering.
import { FLOOR_SIZE, ZONES, FURNITURE, DESKS, REST, HUDDLE_SLOTS } from './floor-plan.js';

export const SX = 64;
export const SY = 56;
export const FLOOR_W = FLOOR_SIZE * SX;
export const FLOOR_H = FLOOR_SIZE * SY;
export const WALL = 14;
export const NORTH_H = 92;
export const SOUTH_H = 11;

export const BOUNDS = {
  x: -WALL - 8,
  y: -NORTH_H - WALL - 8,
  w: FLOOR_W + WALL * 2 + 16,
  h: FLOOR_H + NORTH_H + WALL * 2 + SOUTH_H + 16,
};

// ---------------------------------------------------------------------------
// Pure projection, view fitting, facing & depth-sort helpers (exported for tests)
// ---------------------------------------------------------------------------
export function planPoint(x, y, z = 0) {
  return { x: x * SX, y: y * SY - z };
}

export function planRect(r) {
  return { x: r.x * SX, y: r.y * SY, w: r.w * SX, h: r.d * SY };
}

export function fitView(width, height) {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const compact = safeW <= 440;
  const margin = compact
    ? Math.max(2, Math.min(4, Math.min(safeW, safeH) * 0.008))
    : Math.max(4, Math.min(14, Math.min(safeW, safeH) * 0.022));
  const k = Math.max(0.05, Math.min((safeW - margin * 2) / BOUNDS.w, (safeH - margin * 2) / BOUNDS.h));
  return {
    width: safeW,
    height: safeH,
    k,
    ox: (safeW - BOUNDS.w * k) / 2 - BOUNDS.x * k,
    oy: (safeH - BOUNDS.h * k) / 2 - BOUNDS.y * k,
  };
}

export function clientToLogical(clientX, clientY, bounds, logicalWidth, logicalHeight) {
  if (!bounds || !(bounds.width > 0) || !(bounds.height > 0)) return null;
  return {
    x: ((clientX - bounds.left) * logicalWidth) / bounds.width,
    y: ((clientY - bounds.top) * logicalHeight) / bounds.height,
  };
}

export function hitTestPoint({ clientX, clientY, bounds, view, hitboxes, coarse = false, tolerance = 22 }) {
  if (!view || !hitboxes?.length) return null;
  const logical = clientToLogical(clientX, clientY, bounds, view.width, view.height);
  if (!logical) return null;
  const pt = toScene(view, logical.x, logical.y);
  const exact = hitboxes.findLast((b) => pt.x >= b.x && pt.x <= b.x + b.w && pt.y >= b.y && pt.y <= b.y + b.h);
  if (exact || !coarse) return exact || null;
  const nearby = hitboxes.map((b) => {
    const screenBox = rectToScreen(view, b);
    return {
      box: b,
      distance: Math.hypot(logical.x - (screenBox.x + screenBox.w / 2), logical.y - (screenBox.y + screenBox.h / 2)),
    };
  }).filter(({ distance }) => distance <= tolerance).sort((a, b) => a.distance - b.distance);
  return nearby[0]?.box || null;
}

export function toScreen(view, p) {
  return { x: view.ox + p.x * view.k, y: view.oy + p.y * view.k };
}

export function toScene(view, x, y) {
  return { x: (x - view.ox) / view.k, y: (y - view.oy) / view.k };
}

export function rectToScreen(view, box) {
  return {
    x: view.ox + box.x * view.k,
    y: view.oy + box.y * view.k,
    w: box.w * view.k,
    h: box.h * view.k,
  };
}

// Four-way facing with hysteresis so diagonal walking never flickers between axes.
export function facingFrom(dx, dy, previous = 'S') {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax < 1e-6 && ay < 1e-6) return previous;
  const horizontal = previous === 'E' || previous === 'W';
  const chooseHorizontal = horizontal ? !(ay > ax * 1.28) : ax > ay * 1.28;
  return chooseHorizontal ? (dx < 0 ? 'W' : 'E') : (dy < 0 ? 'N' : 'S');
}

// Canonical rest/work facing derived directly from floor-plan slot geometry.
export function restFacing(slot) {
  if (!slot) return 'S';
  const desk = DESKS.find(({ seat }) => seat === slot);
  if (desk) return desk.facing === 'x' ? 'W' : 'N';
  switch (slot.pose) {
    case 'couch': return 'N';
    case 'brew': return 'W';
    case 'stool': return 'W';
    case 'coffee': return 'S';
    case 'huddle': return slot === HUDDLE_SLOTS[0] ? 'E' : 'W';
    default: return 'S';
  }
}

const SEAT_LIFT = { chair: 9, couch: 3.5, stool: 9, huddle: 7 };
export function seatLift(slot) {
  return SEAT_LIFT[slot?.pose] || 0;
}

export function deskSeatOffset(desk) {
  return desk.facing === 'x' ? { x: -22, y: 0 } : { x: 0, y: -15 };
}

export function seatOffset(actor) {
  let bestWeight = 0;
  let best = { x: 0, y: 0 };
  for (const slot of [actor.slot, actor.goal, actor.departure]) {
    const desk = DESKS.find(({ seat }) => seat === slot);
    if (!desk) continue;
    const dist = Math.hypot(actor.x - slot.x, actor.y - slot.y);
    const w = Math.max(0, Math.min(1, 1 - dist / 0.34));
    if (w > bestWeight) {
      bestWeight = w;
      const off = deskSeatOffset(desk);
      best = { x: off.x * w, y: off.y * w };
    }
  }
  return best;
}

export function seatBlend(actor) {
  let best = 0;
  for (const slot of [actor.slot, actor.goal, actor.departure]) {
    const lift = seatLift(slot);
    if (!lift) continue;
    const dist = Math.hypot(actor.x - slot.x, actor.y - slot.y);
    best = Math.max(best, lift * Math.max(0, Math.min(1, 1 - dist / 0.34)));
  }
  return best;
}

export function catDirection(cat) {
  if (cat?.facing === 'W') return -1;
  if (cat?.facing === 'E') return 1;
  return cat?.direction < 0 ? -1 : 1;
}

// Depth keys used by painter's order (exported for deterministic occlusion tests).
export function itemDepth(kind, target) {
  switch (kind) {
    case 'desk':
      return target.top.y + target.top.d;
    case 'deskHands':
      return target.top.y + target.top.d + 0.005;
    case 'chairBase':
      return target.y - 0.04;
    case 'chairBack': {
      const desk = target?.facing ? target : DESKS.find((d) => d.seat === target);
      const y = desk ? desk.seat.y : target.y;
      return desk?.facing === 'x' ? y - 0.02 : y + 0.06;
    }
    case 'counter':
      return target.y + 0.28;
    case 'couchBase':
      return target.y + 0.14;
    case 'couchBack':
      return target.y + target.d;
    case 'huddleTable':
      return target.y + 0.45;
    case 'catBed':
      return target.y + target.d / 2 - 0.12;
    case 'stool':
      return target.y - 0.05;
    case 'actor':
      return target.y + 0.01;
    case 'cat':
      return target.y + 0.04;
    case 'southWall':
      return FLOOR_SIZE + 0.25;
    default:
      return target.y + (target.d || 0);
  }
}

function boxesOverlap(a, b, padX = 3, padY = 2) {
  return a.x < b.x + b.w + padX && a.x + a.w + padX > b.x &&
    a.y < b.y + b.h + padY && a.y + a.h + padY > b.y;
}

function clampCoord(value, size, limit, pad = 4) {
  return Math.max(pad, Math.min(Math.max(pad, limit - size - pad), value));
}

function boxDistanceToPoint(box, px, py) {
  const dx = Math.max(0, box.x - px, px - (box.x + box.w));
  const dy = Math.max(0, box.y - py, py - (box.y + box.h));
  return Math.hypot(dx, dy);
}

// Pure label & speech solver: prioritizes selected identity + selected speech,
// keeps labels tightly anchored to their character, avoids obscuring any
// character hitbox, and signals an in-stage fallback if selected speech cannot fit.
export function layoutLabels({ entries, hitboxes, view, cssWidth, cssHeight, compactThreshold = 460 }) {
  const results = new Map();
  if (!view || !entries?.length) return { results, fallback: null };

  const charBoxes = hitboxes.map((box) => ({ id: box.id, kind: box.kind, ...rectToScreen(view, box) }));
  const charById = new Map(charBoxes.filter((b) => b.id).map((b) => [b.id, b]));
  const placedBlockers = [];

  const sorted = [...entries].sort((a, b) =>
    Number(b.selected) - Number(a.selected) || Number(b.working) - Number(a.working)
  );
  const selectedEntry = sorted.find((e) => e.selected) || null;
  const unselectedEntries = sorted.filter((e) => !e.selected);

  for (const entry of entries) {
    results.set(entry.id, { name: null, speech: null });
  }

  function placeNameplate(entry) {
    if (!entry.anchor) return null;
    const { w, h } = entry.nameSize;
    if (!(w > 0) || !(h > 0)) return null;
    const pt = toScreen(view, { x: entry.anchor.x, y: entry.anchor.labelY });
    const charBox = charById.get(entry.id) || null;
    const charCx = charBox ? charBox.x + charBox.w / 2 : pt.x;
    const charCy = charBox ? charBox.y + charBox.h / 2 : pt.y - 12;
    const center = clampCoord(pt.x - w / 2, w, cssWidth);
    const y = pt.y;
    const rightFlank = charBox ? charBox.x + charBox.w + 4 : pt.x + 12;
    const leftFlank = charBox ? charBox.x - w - 4 : pt.x - w - 12;
    const midY = charBox ? charBox.y + charBox.h - h : y - h;
    const aboveY = charBox ? charBox.y - h - 4 : y - h - 24;
    const raw = [
      [center, y],
      [pt.x - w * 0.78, y],
      [pt.x - w * 0.22, y],
      [center, y + h * 0.65],
      [pt.x - w * 0.78, y + h * 0.65],
      [pt.x - w * 0.22, y + h * 0.65],
      [rightFlank, midY],
      [leftFlank, midY],
      [rightFlank, y - 2],
      [leftFlank, y - 2],
      [center, aboveY],
      [pt.x - w * 0.78, aboveY],
      [pt.x - w * 0.22, aboveY],
      [center, y + h + 3],
      [pt.x - w * 0.85, y + h + 3],
      [pt.x - w * 0.15, y + h + 3],
    ];
    const maxDist = Math.max(38, Math.min(64, w * 0.62));
    const candidates = raw.map(([x, top]) => ({
      x: clampCoord(x, w, cssWidth),
      y: clampCoord(top, h, cssHeight),
      w,
      h,
    })).filter((box) => boxDistanceToPoint(box, charCx, charCy) <= maxDist);

    const pos = candidates.find(
      (box) => !charBoxes.some((other) => boxesOverlap(box, other, 2, 2)) &&
        !placedBlockers.some((other) => boxesOverlap(box, other, 3, 2))
    ) || null;
    if (pos) {
      results.get(entry.id).name = pos;
      placedBlockers.push(pos);
    }
    return pos;
  }

  function placeSpeech(entry) {
    if (!entry.anchor || !entry.wantsBubble) return null;
    if (!entry.selected && cssWidth < compactThreshold) return null;
    const { w, h } = entry.speechSize;
    if (!(w > 0) || !(h > 0)) return null;
    const sp = toScreen(view, { x: entry.anchor.x, y: entry.anchor.speechY });
    const charBox = charById.get(entry.id) || null;
    const nameBox = results.get(entry.id)?.name || null;
    const cx = sp.x;
    const top = sp.y - h;
    const topHigh = top - Math.min(18, h * 0.45);
    const charCy = charBox ? charBox.y + charBox.h * 0.42 : sp.y + 8;
    const candidates = [];

    // 1. Above speaker (tail on bottom pointing down)
    for (const [x, y] of [
      [cx - w / 2, top],
      [cx - w * 0.78, top],
      [cx - w * 0.22, top],
      [cx - w + 14, top],
      [cx - 14, top],
      [cx - w / 2, topHigh],
      [cx - w * 0.78, topHigh],
      [cx - w * 0.22, topHigh],
    ]) {
      const bx = clampCoord(x, w, cssWidth);
      const by = clampCoord(y, h, cssHeight);
      if (by + h <= (charBox ? charBox.y + 2 : sp.y + 6)) {
        candidates.push({
          x: bx,
          y: by,
          w,
          h,
          tail: 'bottom',
          tailPos: Math.round(Math.max(8, Math.min(w - 16, cx - bx - 4))),
        });
      }
    }

    // 2. Right / Left flank beside speaker (tail on left / right pointing horizontally)
    const rx = (charBox ? charBox.x + charBox.w : cx + 10) + 7;
    if (rx + w <= cssWidth - 4) {
      for (const y of [charCy - h * 0.5, sp.y - h * 0.75, charBox ? charBox.y - 4 : sp.y - 4]) {
        const by = clampCoord(y, h, cssHeight);
        candidates.push({
          x: rx,
          y: by,
          w,
          h,
          tail: 'left',
          tailPos: Math.round(Math.max(8, Math.min(h - 14, charCy - by - 4))),
        });
      }
    }
    const lx = (charBox ? charBox.x : cx - 10) - w - 7;
    if (lx >= 4) {
      for (const y of [charCy - h * 0.5, sp.y - h * 0.75, charBox ? charBox.y - 4 : sp.y - 4]) {
        const by = clampCoord(y, h, cssHeight);
        candidates.push({
          x: lx,
          y: by,
          w,
          h,
          tail: 'right',
          tailPos: Math.round(Math.max(8, Math.min(h - 14, charCy - by - 4))),
        });
      }
    }

    // 3. Below speaker / nameplate (tail on top pointing up)
    const belowY = (nameBox && nameBox.y >= (charBox ? charBox.y : sp.y)
      ? nameBox.y + nameBox.h + 7
      : (charBox ? charBox.y + charBox.h + 8 : sp.y + 34));
    if (belowY + h <= cssHeight - 4) {
      for (const x of [cx - w / 2, cx - w * 0.78, cx - w * 0.22, cx - w + 14, cx - 14]) {
        const bx = clampCoord(x, w, cssWidth);
        candidates.push({
          x: bx,
          y: belowY,
          w,
          h,
          tail: 'top',
          tailPos: Math.round(Math.max(8, Math.min(w - 16, cx - bx - 4))),
        });
      }
    }

    const pos = candidates.find(
      (box) => !charBoxes.some((other) => boxesOverlap(box, other, 3, 2)) &&
        !placedBlockers.some((other) => boxesOverlap(box, other, 4, 3))
    ) || null;
    if (pos) {
      results.get(entry.id).speech = pos;
      placedBlockers.push(pos);
    }
    return pos;
  }

  // Pass 1 & 2: Selected identity and selected speech always get first choice
  let fallback = null;
  if (selectedEntry) {
    placeNameplate(selectedEntry);
    const selectedSpeech = placeSpeech(selectedEntry);
    if (selectedEntry.wantsBubble && !selectedSpeech) {
      fallback = { id: selectedEntry.id };
    }
  }

  // Pass 3: Remaining nameplates stay closely associated around their characters
  for (const entry of unselectedEntries) {
    placeNameplate(entry);
  }

  // Pass 4: Remaining working speech bubbles on desktop-width stages
  for (const entry of unselectedEntries) {
    placeSpeech(entry);
  }

  return { results, fallback };
}

// ---------------------------------------------------------------------------
// Colour helpers
// ---------------------------------------------------------------------------
function rgb(color) {
  let c = color.slice(1, 7);
  if (c.length === 3) c = [...c].map((v) => v + v).join('');
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
}

export function mix(a, b, t) {
  const A = rgb(a);
  const B = rgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}

const light = (c, t = 0.25) => mix(c, '#ffffff', t);
const dark = (c, t = 0.25) => mix(c, '#000000', t);
const alpha = (c, a) => c.slice(0, 7) + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
const hash = (n) => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

// ---------------------------------------------------------------------------
// Themes (Seoul rainy night, sunset, daylight) & Character Palettes
// ---------------------------------------------------------------------------
export const THEMES = [
  {
    id: 'rain', icon: '☂', name: '서울 빗밤', night: true,
    ground: ['#132238', '#0c1628'], paver: '#6080a820', paverTint: '#8cb2df',
    curb: '#354962', leaf: ['#20464b', '#2f655f', '#17343b'], puddle: '#69a2d6',
    shadow: '#050a18',
    wall: ['#415d78', '#304963', '#23384f'], panel: '#1d3144', rail: '#8aa0b0',
    cap: '#7e93a4', capCore: '#3a4c5e', trim: '#bda488', baseboard: '#142231',
    wood: ['#77513e', '#865a43', '#996747', '#8f5f43', '#a3714d'],
    carpet: ['#476574', '#4e6f7f'], carpetSeam: '#1e303e70',
    passage: ['#bd9776', '#b38e71', '#c49f7e'],
    huddle: ['#5b7376', '#61797b', '#69807e', '#556c73'],
    kitchen: ['#9f8472', '#ab917d', '#b79f87'],
    desk: ['#e2b887', '#d1a070'], deskEdge: '#734a41', metal: '#4f5c72',
    spill: '#74c8ff4e', lamp: '#ffb75c78',
    sky: ['#162640', '#345279', '#9f6e8a'], ridge: ['#506180', '#293f5a'],
    buildings: ['#3b4c6a', '#24354e', '#15273e'], glass: '#b5dcff', lit: '#ffc785',
    upholstery: ['#468b8c', '#254e61', '#326770'],
    rug: ['#234151', '#2e6168', '#367776', '#e7b175'],
  },
  {
    id: 'sunset', icon: '◒', name: '노을', night: false,
    ground: ['#593b4d', '#3a283a'], paver: '#e5a38e22', paverTint: '#ffd0ad',
    curb: '#7b5463', leaf: ['#666f4b', '#938c4e', '#47573f'], puddle: '#ffca92',
    shadow: '#24112b',
    wall: ['#ad8183', '#996a71', '#7f5467'], panel: '#624354', rail: '#eab389',
    cap: '#e6b893', capCore: '#6b4956', trim: '#e29e6f', baseboard: '#472c3c',
    wood: ['#9d5942', '#ba754e', '#cf8d5c', '#b26a4a', '#d89866'],
    carpet: ['#74697c', '#7d7284'], carpetSeam: '#35264366',
    passage: ['#daa777', '#c99069', '#e1ab7f'],
    huddle: ['#748480', '#7c8b87', '#83948b', '#6e7e80'],
    kitchen: ['#b89a81', '#c3a68c', '#ccb194'],
    desk: ['#f6cf9a', '#e6b482'], deskEdge: '#834e42', metal: '#64526f',
    spill: '#ffd0807a', lamp: '#ffcf7a5e',
    sky: ['#61507a', '#d47c80', '#ffc77e'], ridge: ['#b07584', '#72506a'],
    buildings: ['#986976', '#73546a', '#4f3a55'], glass: '#ffe4b5', lit: '#fff0a6',
    upholstery: ['#639b95', '#345a64', '#447674'],
    rug: ['#443749', '#734858', '#855464', '#ffd091'],
  },
  {
    id: 'day', icon: '☀', name: '낮', night: false,
    ground: ['#91a59d', '#7b928c'], paver: '#ffffff30', paverTint: '#ffffff',
    curb: '#b8c3b9', leaf: ['#4d8a5e', '#74ad6e', '#356a4b'], puddle: '#d8f1ff',
    shadow: '#1e3536',
    wall: ['#c5d8cc', '#b3cabf', '#9db7ae'], panel: '#719591', rail: '#f9eed3',
    cap: '#efe3ca', capCore: '#697f7c', trim: '#d5bd9d', baseboard: '#5f7c78',
    wood: ['#b58c6b', '#cba57d', '#dcb990', '#c59e79', '#e3c39b'],
    carpet: ['#799193', '#829a9a'], carpetSeam: '#273c4255',
    passage: ['#e4ca9f', '#d9be96', '#ebd3aa'],
    huddle: ['#7e9b9a', '#86a2a0', '#91aca4', '#789195'],
    kitchen: ['#cbb199', '#d4bc9f', '#dcc6ab'],
    desk: ['#edd0a4', '#ddba8e'], deskEdge: '#8c624a', metal: '#748897',
    spill: '#fff5bc88', lamp: '#fff4bf36',
    sky: ['#4ca5cf', '#9ad1dd', '#efe9cd'], ridge: ['#92b5b3', '#51807a'],
    buildings: ['#96a9ac', '#6a8b93', '#4a6e79'], glass: '#f0fff5', lit: '#e3f2e6',
    upholstery: ['#669f95', '#3c656b', '#52847d'],
    rug: ['#41585f', '#5d7e7c', '#678e86', '#edd096'],
  },
];

export const PALETTES = {
  antigravity: {
    coat: '#9c82cf', shade: '#564583', trim: '#f4d5fa',
    hair: '#352442', hairHi: '#6c5286', skin: '#f3c59b', skinShade: '#d99e77',
    eye: '#2d2038', pants: '#342d4f', ink: '#22192f',
  },
  codex: {
    coat: '#4cb0a0', shade: '#246365', trim: '#c9f4d4',
    hair: '#22363d', hairHi: '#426670', skin: '#f5d4ad', skinShade: '#d8ab82',
    eye: '#1c3438', pants: '#273f4a', ink: '#17272c',
  },
  claude: {
    coat: '#ea8f66', shade: '#9c4e3f', trim: '#ffe1a5',
    hair: '#693530', hairHi: '#a45a4a', skin: '#f7cba4', skinShade: '#dc9f7b',
    eye: '#472822', pants: '#523435', ink: '#321c1a',
  },
  other: {
    coat: '#75a6c7', shade: '#3f587a', trim: '#d2e8ef',
    hair: '#3e334a', hairHi: '#695b7a', skin: '#dcaa88', skinShade: '#be8968',
    eye: '#2d2633', pants: '#314259', ink: '#1e2430',
  },
};

export function palette(agent) {
  return Object.hasOwn(PALETTES, agent?.agent) ? PALETTES[agent.agent] : PALETTES.other;
}

// ---------------------------------------------------------------------------
// Drawing primitives
// ---------------------------------------------------------------------------
let ctx;
export function useContext(context) {
  ctx = context;
}

function polygon(points, color, outline, weight = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath();
  if (color) {
    ctx.fillStyle = color;
    ctx.fill();
  }
  if (outline) {
    ctx.lineWidth = weight;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function rect(x, y, w, h, radius, color, outline, weight = 1) {
  ctx.beginPath();
  if (radius) ctx.roundRect(x, y, w, h, radius);
  else ctx.rect(x, y, w, h);
  if (color) {
    ctx.fillStyle = color;
    ctx.fill();
  }
  if (outline) {
    ctx.lineWidth = weight;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function ellipse(x, y, rx, ry, color, outline, tilt = 0, weight = 1) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, tilt, 0, Math.PI * 2);
  if (color) {
    ctx.fillStyle = color;
    ctx.fill();
  }
  if (outline) {
    ctx.lineWidth = weight;
    ctx.strokeStyle = outline;
    ctx.stroke();
  }
}

function line(points, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function gradient(x, y, endX, endY, colors) {
  const g = ctx.createLinearGradient(x, y, endX, endY);
  colors.forEach((color, i) => g.addColorStop(i / Math.max(1, colors.length - 1), color));
  return g;
}

function glow(x, y, rx, ry, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Soft layered contact shadow offset south-east from overhead north-west light.
function contactShadow(x, y, w, d, height, color, radius = 3) {
  const dx = Math.max(1.5, height * 0.11);
  const dy = Math.max(2, height * 0.16);
  const rx = x * SX;
  const ry = y * SY;
  const rw = w * SX;
  const rd = d * SY;
  for (const [grow, a] of [[4.5, 0.10], [2.2, 0.15], [0, 0.22]]) {
    ctx.globalAlpha = a;
    rect(rx - grow + dx, ry - grow + dy, rw + grow * 2, rd + grow * 2, radius + grow, color);
  }
  ctx.globalAlpha = 1;
}

function roundShadow(cx, cy, rx, ry, color, strength = 1) {
  for (const [grow, a] of [[3.5, 0.10], [1.6, 0.16], [0, 0.26]]) {
    ctx.globalAlpha = a * strength;
    ellipse(cx, cy, rx + grow, ry + grow * 0.72, color);
  }
  ctx.globalAlpha = 1;
}

// Orthographic extruded block: rectilinear top face shifted upward by (z0 + h),
// plus vertical south-facing front extrusion of height h.
function block(x, y, w, d, z0, h, colors, radius = 1.6) {
  const X = x * SX;
  const W = w * SX;
  const D = d * SY;
  const topY = y * SY - z0 - h;
  if (h > 0) {
    rect(X, topY + D - 1.5, W, h + 1.5, [0, 0, Math.min(2, radius), Math.min(2, radius)], colors.front);
    if (colors.base) rect(X, topY + D + h - 2, W, 2, 0, colors.base);
  }
  rect(X, topY, W, D, radius, colors.top, colors.outline, colors.weight || 1);
  if (colors.edge) {
    line([[X + radius, topY + D - 0.6], [X + W - radius, topY + D - 0.6]], colors.edge, 1);
  }
}

// ---------------------------------------------------------------------------
// North wall windows, Seoul skyline panorama & rain
// ---------------------------------------------------------------------------
const WINDOWS = [
  { x: 18, w: 206, panes: 3 },
  { x: 354, w: 160, panes: 2 },
];
const WIN_TOP = -84;
const WIN_H = 58;
const CLOCK = { x: 258, y: -59 };

export function windowGlass() {
  return WINDOWS.flatMap(({ x, w, panes }) => {
    const mullion = 4;
    const pw = (w - mullion * (panes - 1)) / panes;
    return Array.from({ length: panes }, (_, i) => ({
      x: x + i * (pw + mullion),
      y: WIN_TOP,
      w: pw,
      h: WIN_H,
    }));
  });
}

const RAINDROPS = Array.from({ length: 92 }, (_, i) => ({
  x: (i * 67) % FLOOR_W,
  y: (i * 43) % (WIN_H + 24),
  speed: 24 + (i % 7) * 11,
  len: i % 3 === 0 ? 11 : 4.5 + (i % 5),
}));

const SEOUL_TOWER = 104;
const BUILDINGS = [
  [0, 10, 22], [11, 13, 30], [24, 13, 17], [40, 14, 26], [58, 13, 18],
  [75, 11, 21], [89, 9, 13], [101, 12, 11], [117, 15, 19],
  [134, 13, 24], [149, 11, 17], [163, 18, 28], [183, 16, 23], [201, 14, 34], [220, 17, 24],
];

function drawSkylineTile(theme, withTower) {
  const w = 235;
  const day = theme.id === 'day';
  const night = theme.id === 'rain';
  polygon([
    { x: 0, y: 58 }, { x: 22, y: 48 }, { x: 42, y: 54 }, { x: 61, y: 48 },
    { x: 82, y: 60 }, { x: 129, y: 60 }, { x: 164, y: 48 }, { x: 185, y: 46 },
    { x: 204, y: 54 }, { x: 235, y: 41 }, { x: 235, y: 82 }, { x: 0, y: 82 },
  ], theme.ridge[0]);
  polygon([
    { x: 0, y: 66 }, { x: 27, y: 61 }, { x: 55, y: 66 }, { x: 82, y: 59 },
    { x: 94, y: 51 }, { x: 104, y: 47 }, { x: 116, y: 52 }, { x: 130, y: 59 },
    { x: 149, y: 63 }, { x: 176, y: 62 }, { x: 200, y: 67 }, { x: 235, y: 61 },
    { x: 235, y: 83 }, { x: 0, y: 83 },
  ], gradient(0, 48, 0, 83, [theme.ridge[1], theme.buildings[0]]));

  if (withTower) {
    const t = SEOUL_TOWER;
    if (!day) glow(t, 28, 17, 17, '#ffca997b');
    polygon([
      { x: t - 3.2, y: 52 }, { x: t - 1.4, y: 31 },
      { x: t + 1.4, y: 31 }, { x: t + 3.2, y: 52 },
    ], theme.buildings[2]);
    line([[t, 16], [t, 27]], theme.buildings[2], 1.5);
    rect(t - 5.6, 25.5, 11.2, 7, 2.4, theme.buildings[2]);
    rect(t - 4.4, 27.8, 8.8, 2.3, 1, theme.lit);
    ellipse(t, 16, 1.3, 1.3, night ? '#ff9d8f' : '#fff5cf');
  }

  for (let i = 0; i < 33; i++) {
    const x = i * 7.3;
    const height = 6 + (i * 13) % 18;
    rect(x, 77 - height, 4 + (i % 4), height, 0.4, theme.buildings[0]);
  }
  BUILDINGS.forEach(([x, width, height], i) => {
    const y = 79 - height;
    rect(x, y, width, height, 0.55, gradient(x, 0, x + width, 0, [theme.buildings[1], theme.buildings[2]]));
    rect(x + 2, y - 1.6, width - 4, 2, 0.5, theme.buildings[1]);
    if (i % 4 === 1) line([[x + width * 0.6, y], [x + width * 0.6, y - 5]], theme.buildings[2], 0.8);
    for (let col = x + 2; col < x + width - 1; col += 3.6) {
      for (let row = y + 4; row < 78; row += 4.8) {
        const lit = (Math.round(col * 3 + row * 3) + i) % 7 < 3;
        const color = day ? '#d9ebe49a' : lit ? [theme.lit, '#99d6e9', '#f8b1cd'][i % 3] : '#b6bdd13c';
        rect(col, row, 1.55, 1.65, 0.35, color);
      }
    }
  });
  // Han River shimmer & bridge
  rect(0, 79, w, 20, 0, gradient(0, 79, 0, 99, [theme.ridge[1], theme.sky[1], theme.buildings[2]]));
  for (let i = 0; i < 66; i++) {
    const x = (i * 53.7) % w;
    const y = 82 + (i * 7.3) % 16;
    line([[x, y], [x + 1.5 + (i % 9), y]], i % 4 ? alpha(theme.lit, 0.38) : alpha(theme.glass, 0.55), 0.6);
  }
  line([[0, 87], [22, 83], [42, 83], [57, 86], [73, 88]], theme.buildings[2], 1.8);
  for (const x of [16, 30, 47, 61]) {
    line([[x, 85], [x, 92]], theme.buildings[2], 1.3);
    ellipse(x, 84, 0.8, 0.8, theme.lit);
  }
}

function drawWindows(theme) {
  const panes = windowGlass();
  const night = theme.id === 'rain';
  const day = theme.id === 'day';
  const k = WIN_H / 99;

  for (const win of WINDOWS) {
    rect(win.x - 6, WIN_TOP - 5, win.w + 12, WIN_H + 12, 3, '#0b142266');
    rect(
      win.x - 4.5, WIN_TOP - 4.5, win.w + 9, WIN_H + 8, 2.5,
      gradient(win.x, WIN_TOP, win.x + win.w, WIN_TOP + WIN_H, [theme.cap, theme.trim, dark(theme.trim, 0.32)])
    );
  }

  // Render Seoul skyline strictly clipped to the window panes
  ctx.save();
  ctx.beginPath();
  for (const p of panes) ctx.rect(p.x, p.y, p.w, p.h);
  ctx.clip();

  rect(0, WIN_TOP, FLOOR_W, WIN_H, 0, gradient(0, WIN_TOP, 0, WIN_TOP + WIN_H, theme.sky));
  const [sx, sy, rad] = night ? [464, WIN_TOP + 13, 4.8] : day ? [462, WIN_TOP + 14, 7.5] : [64, WIN_TOP + 34, 11.5];
  glow(sx, sy, 42, 30, night ? '#bfd4f796' : '#fff0a2c0');
  ellipse(sx, sy, rad, rad, night ? '#e2e5f3' : '#fff1bd');
  if (night) {
    ellipse(sx + 2.1, sy - 1.1, 4.2, 4.2, '#4a6287');
    for (let i = 0; i < 42; i++) {
      const x = (i * 67 + 8) % FLOOR_W;
      const y = WIN_TOP + (i * 11 + 3) % 24;
      ellipse(x, y, i % 6 ? 0.45 : 0.9, i % 6 ? 0.45 : 0.9, '#d6e8ffb8');
    }
  }
  const clouds = night ? ['#33486da0', '#a3b5ca30'] : day ? ['#c6e3e9e0', '#fff9eadd'] : ['#9b648768', '#ffd7bdb0'];
  for (const [cx, cy, cw] of [[42, 15, 22], [174, 11, 20], [392, 17, 22], [488, 24, 18]]) {
    ellipse(cx, WIN_TOP + cy + 2, cw, 2.8, clouds[0]);
    ellipse(cx - cw * 0.27, WIN_TOP + cy, cw * 0.65, 2.2, clouds[1]);
    ellipse(cx + cw * 0.22, WIN_TOP + cy - 1.6, cw * 0.45, 2, clouds[1]);
  }

  // Left panorama centered on N Seoul Tower, right panorama continuing Seoul skyline
  const tileW = 235 * k;
  const placements = [
    { x: 18 + 38, flip: false, tower: true },
    { x: 18 + 38 - tileW, flip: true, tower: false },
    { x: 18 + 38 + tileW, flip: true, tower: false },
    { x: 350, flip: false, tower: false },
    { x: 350 + tileW, flip: true, tower: false },
  ];
  for (const { x, flip, tower } of placements) {
    ctx.save();
    ctx.translate(flip ? x + tileW : x, WIN_TOP);
    ctx.scale(flip ? -k : k, k);
    drawSkylineTile(theme, tower);
    ctx.restore();
  }

  // Subtle diagonal glass glare
  for (const p of panes) {
    rect(p.x, p.y, p.w, p.h, 0, gradient(p.x, p.y, p.x + p.w * 0.6, p.y + p.h, ['#eef9ff26', '#9accf700', '#c6ecff16']));
    polygon([
      { x: p.x + 8, y: p.y }, { x: p.x + 15, y: p.y },
      { x: p.x + 15 + p.h * 0.45, y: p.y + p.h }, { x: p.x + 8 + p.h * 0.45, y: p.y + p.h },
    ], alpha(theme.glass, 0.13));
  }
  ctx.restore();

  // Mullions, crisp inner borders, sills & tiny sill plants
  for (const p of panes) {
    rect(p.x, p.y, p.w, p.h, 0, undefined, '#1a2c3c88', 1);
  }
  for (const win of WINDOWS) {
    const pw = (win.w - 4 * (win.panes - 1)) / win.panes;
    for (let i = 1; i < win.panes; i++) {
      const mx = win.x + i * (pw + 4) - 4;
      rect(mx, WIN_TOP, 4, WIN_H, 0, '#263748');
      rect(mx, WIN_TOP, 1.2, WIN_H, 0, theme.trim);
    }
    rect(win.x - 6, WIN_TOP + WIN_H, win.w + 12, 3.6, 1, theme.cap);
    rect(win.x - 6, WIN_TOP + WIN_H + 3.6, win.w + 12, 2.8, 1, theme.trim);
  }
  const sill = WIN_TOP + WIN_H;
  for (const [px, pot] of [[38, '#b66d6c'], [196, '#c58a5e'], [382, '#b66d6c']]) {
    rect(px - 4.5, sill - 7, 9, 7, 1.5, pot, '#5a343b');
    ellipse(px, sill - 10.5, 4, 5.6, '#488869');
    ellipse(px - 2.6, sill - 9.5, 2.4, 4, '#73a980', undefined, -0.38);
    ellipse(px + 2.6, sill - 9.5, 2.4, 4, '#629d75', undefined, 0.38);
  }
}

export function drawRain(time) {
  ctx.save();
  ctx.beginPath();
  for (const p of windowGlass()) ctx.rect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
  ctx.clip();
  RAINDROPS.forEach((drop, i) => {
    const y = WIN_TOP - 8 + ((drop.y + time * drop.speed) % (WIN_H + 18));
    const x = drop.x + 10 - (y - WIN_TOP) * 0.16;
    line(
      [[x + drop.len * 0.2, y - drop.len], [x, y]],
      i % 3 ? '#d4efff42' : '#e4f5ff8c',
      i % 4 ? 0.7 : 1.15
    );
    if (i % 8 === 0) ellipse(x, y, 0.85, 1.45, '#e8f5ffad');
  });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Static Room: mature architectural terrace, floor plan, north wall & cutaways
// ---------------------------------------------------------------------------
function visibleRect(view) {
  return {
    x: -view.ox / view.k,
    y: -view.oy / view.k,
    w: view.width / view.k,
    h: view.height / view.k,
  };
}

function drawTerraceBed(x, y, w, h, theme, seed) {
  rect(x + 2, y + 3, w, h, 4, alpha(theme.shadow, 0.35));
  rect(x, y, w, h, 4, alpha(theme.curb, 0.62), alpha(theme.cap, 0.42), 1.1);
  rect(x + 3.5, y + 3.5, w - 7, h - 7, 2.5, alpha(dark(theme.leaf[2], 0.35), 0.85));
  const steps = Math.max(3, Math.floor(h / 26));
  for (let i = 0; i < steps; i++) {
    const cy = y + 14 + (i * (h - 28)) / Math.max(1, steps - 1);
    const jitter = (hash(seed + i * 7.3) - 0.5) * 6;
    const r = 10 + hash(seed + i * 13.1) * 5.5;
    const cx = x + w / 2 + jitter;
    ellipse(cx + 2, cy + 2.5, r, r * 0.86, alpha(theme.shadow, 0.25));
    ellipse(cx, cy, r, r * 0.88, theme.leaf[2]);
    ellipse(cx - r * 0.16, cy - r * 0.14, r * 0.72, r * 0.64, i % 2 ? theme.leaf[0] : theme.leaf[1]);
    ellipse(cx - r * 0.28, cy - r * 0.24, r * 0.3, r * 0.24, alpha(light(theme.leaf[1], 0.35), 0.48));
  }
}

export function terraceLayout() {
  const left = -WALL;
  const right = FLOOR_W + WALL;
  const flankL = left - 54;
  const flankR = right + 26;
  const entry = planRect(ZONES.entry);
  const walkY = FLOOR_H + WALL;
  return {
    beds: [
      { x: flankL, y: -24, w: 28, h: 184, side: 'L', seed: 1.2 },
      { x: flankL, y: 212, w: 28, h: 224, side: 'L', seed: 5.7 },
      { x: flankR, y: -12, w: 28, h: 196, side: 'R', seed: 9.4 },
      { x: flankR, y: 232, w: 28, h: 204, side: 'R', seed: 14.1 },
    ],
    puddles: [
      { x: left - 102, y: 96, rx: 18, ry: 9 },
      { x: right + 104, y: 128, rx: 20, ry: 9.5 },
      { x: left - 96, y: 368, rx: 16, ry: 8 },
      { x: right + 100, y: 392, rx: 19, ry: 9 },
      { x: entry.x + 26, y: walkY + 30, rx: 18, ry: 6 },
    ],
  };
}

function drawSurround(theme, view) {
  const v = visibleRect(view);
  rect(v.x - 4, v.y - 4, v.w + 8, v.h + 8, 0, gradient(0, v.y, 0, v.y + v.h, theme.ground));

  // Architectural rooftop/courtyard stone paver grid
  ctx.save();
  ctx.beginPath();
  ctx.rect(v.x, v.y, v.w, v.h);
  ctx.clip();

  const tile = 48;
  const xStart = Math.floor(v.x / tile) * tile;
  const yStart = Math.floor(v.y / tile) * tile;
  for (let x = xStart; x < v.x + v.w; x += tile) line([[x, v.y], [x, v.y + v.h]], theme.paver, 1);
  for (let y = yStart; y < v.y + v.h; y += tile) line([[v.x, y], [v.x + v.w, y]], theme.paver, 1);
  for (let gx = Math.floor(v.x / tile); gx < (v.x + v.w) / tile; gx++) {
    for (let gy = Math.floor(v.y / tile); gy < (v.y + v.h) / tile; gy++) {
      const h = hash(gx * 31 + gy * 17);
      if (h > 0.72) {
        rect(gx * tile + 1, gy * tile + 1, tile - 2, tile - 2, 0, alpha(theme.paverTint, 0.03 + h * 0.025));
      }
    }
  }

  // Subtle exterior coping apron around the building perimeter
  const pad = 26;
  const left = -WALL;
  const right = FLOOR_W + WALL;
  const top = -NORTH_H - WALL;
  const bottom = FLOOR_H + WALL + SOUTH_H;
  rect(left - pad, top - 16, right - left + pad * 2, bottom - top + 34, 8, undefined, alpha(theme.curb, 0.45), 1.5);

  // South approach walkway aligned with central entry doorway
  const entry = planRect(ZONES.entry);
  const walkY = FLOOR_H + WALL;
  const walkH = Math.max(40, v.y + v.h - walkY + 8);
  rect(entry.x - 6, walkY, entry.w + 12, walkH, 0, alpha(theme.curb, 0.55));
  rect(entry.x, walkY, entry.w, walkH, 0, gradient(0, walkY, 0, walkY + 100, [theme.passage[0], theme.passage[1]]));
  for (let y = walkY + 20; y < walkY + walkH; y += 22) {
    line([[entry.x, y], [entry.x + entry.w, y]], '#3f2c3035', 1);
  }
  line([[entry.x + entry.w / 2, walkY], [entry.x + entry.w / 2, walkY + walkH]], '#3f2c3024', 1);

  // Subtle low architectural entrance bollard lights
  for (const bx of [entry.x - 14, entry.x + entry.w + 14]) {
    if (theme.night) glow(bx, walkY + 18, 22, 18, '#ffcf8648');
    ellipse(bx, walkY + 18, 4.5, 4.5, theme.capCore, theme.trim, 0, 1);
    ellipse(bx, walkY + 18, 2, 2, theme.night ? '#ffe4a8' : '#fff7dc');
  }

  // Mature linear architectural terrace planter troughs & subtle deck uplights
  const { beds, puddles } = terraceLayout();
  const flankL = left - 54;
  const flankR = right + 26;
  if (v.x < flankL + 28) {
    for (const bed of beds.filter((b) => b.side === 'L')) drawTerraceBed(bed.x, bed.y, bed.w, bed.h, theme, bed.seed);
    if (theme.night) {
      glow(flankL + 14, 186, 26, 22, '#ffcf8634');
      ellipse(flankL + 14, 186, 3.2, 3.2, '#ffe4a8');
    }
  }
  if (v.x + v.w > flankR) {
    for (const bed of beds.filter((b) => b.side === 'R')) drawTerraceBed(bed.x, bed.y, bed.w, bed.h, theme, bed.seed);
    if (theme.night) {
      glow(flankR + 14, 208, 26, 22, '#ffcf8634');
      ellipse(flankR + 14, 208, 3.2, 3.2, '#ffe4a8');
    }
  }

  // Subtle rain puddles & night skylight reflections strictly on open exterior pavers
  if (theme.id === 'rain') {
    for (const { x: px, y: py, rx, ry } of puddles) {
      ellipse(px, py, rx, ry, alpha(theme.puddle, 0.28));
      ellipse(px - rx * 0.2, py - ry * 0.22, rx * 0.42, ry * 0.28, '#ffffff26');
    }
  }

  // Subtle north glow behind the Seoul skyline windows
  if (theme.night) {
    glow(FLOOR_W * 0.5, -NORTH_H - 12, 320, 110, '#5a94c824');
  }
  ctx.restore();

  // Grounded building drop shadow cast south-east onto the courtyard
  for (const [grow, a] of [[9, 0.08], [4, 0.14], [0, 0.24]]) {
    ctx.globalAlpha = a;
    rect(
      left + 8 - grow,
      top + 10 - grow,
      right - left + grow * 2,
      bottom - top + grow * 2,
      5,
      theme.shadow
    );
  }
  ctx.globalAlpha = 1;
}

function drawWoodFloor(theme) {
  const rowH = 16;
  for (let row = 0, y = 0; y < FLOOR_H; row++, y += rowH) {
    const h = Math.min(rowH, FLOOR_H - y);
    let x = -((row * 41) % 64);
    let board = 0;
    let length = [88, 56, 134, 112][row % 4];
    while (x < FLOOR_W) {
      const x0 = Math.max(0, x);
      const x1 = Math.min(FLOOR_W, x + length);
      if (x1 > x0) {
        const color = theme.wood[(board * 3 + row * 7) % theme.wood.length];
        rect(x0, y, x1 - x0, h, 0, color);
        line([[x1, y], [x1, y + h]], '#2b192934', 1);
        if (x1 - x0 > 38) {
          line(
            [[x0 + 8, y + h * 0.38], [x0 + (x1 - x0) * 0.52, y + h * 0.42], [x1 - 8, y + h * 0.35]],
            board % 2 ? '#3a1f2b28' : '#fff0c824',
            0.7
          );
        }
      }
      x += length;
      length = [128, 110, 148][(row + board) % 3];
      board++;
    }
    line([[0, y + h], [FLOOR_W, y + h]], '#2b19293c', 0.9);
  }
}

function drawTileGrid(area, cols, rows, colors, seam) {
  const { x, y, w, h } = planRect(area);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      rect(
        x + (col * w) / cols,
        y + (row * h) / rows,
        w / cols,
        h / rows,
        0,
        colors[(row * 3 + col) % colors.length],
        seam,
        0.8
      );
    }
  }
}

function drawCarpetZone(zone, theme) {
  const { x, y, w, h } = planRect(zone);
  rect(x + 2, y + 2.5, w, h, 3, '#10122244');
  rect(x, y, w, h, 2.5, theme.carpet[0]);
  const tw = SX * 0.5;
  const th = SY * 0.5;
  for (let ty = 0; ty < Math.ceil(h / th); ty++) {
    for (let tx = 0; tx < Math.ceil(w / tw); tx++) {
      if ((tx + ty) % 2) {
        rect(x + tx * tw, y + ty * th, Math.min(tw, w - tx * tw), Math.min(th, h - ty * th), 0, theme.carpet[1]);
      }
    }
  }
  for (let tx = 1; tx < Math.ceil(w / tw); tx++) line([[x + tx * tw, y], [x + tx * tw, y + h]], theme.carpetSeam, 0.75);
  for (let ty = 1; ty < Math.ceil(h / th); ty++) line([[x, y + ty * th], [x + w, y + ty * th]], theme.carpetSeam, 0.75);
  rect(x + 3, y + 3, w - 6, h - 6, 1.5, undefined, alpha(light(theme.carpet[1], 0.35), 0.45), 1);
  rect(x, y, w, h, 2.5, undefined, alpha(dark(theme.carpet[0], 0.48), 0.78), 1.3);
}

function drawLoungeRug(theme) {
  const { x, y, w, h } = planRect(ZONES.lounge);
  const [edge, border, field, thread] = theme.rug;
  rect(x + 2, y + 2.5, w, h, 3, '#1414284e');
  rect(x, y, w, h, 2.5, edge, '#312236', 1.1);
  rect(x + 5, y + 5, w - 10, h - 10, 2, border, alpha(thread, 0.78), 1);
  rect(x + 14, y + 13, w - 28, h - 26, 1.5, field, alpha(thread, 0.68), 0.9);
  for (let n = 6; n < w - 4; n += 5.5) {
    line([[x + n, y], [x + n, y - 4.2]], alpha(thread, 0.65), 0.8);
    line([[x + n, y + h], [x + n, y + h + 4.2]], alpha(thread, 0.65), 0.8);
  }
  for (let n = 40; n < w - 24; n += 42) {
    const mx = x + n;
    const my = y + h / 2;
    polygon([
      { x: mx - 14, y: my }, { x: mx, y: my - 16 },
      { x: mx + 14, y: my }, { x: mx, y: my + 16 },
    ], border, alpha(thread, 0.75), 0.9);
    ellipse(mx, my, 3, 2.6, thread);
    ellipse(mx, y + 21, 2.2, 2, alpha(thread, 0.5));
    ellipse(mx, y + h - 21, 2.2, 2, alpha(thread, 0.5));
  }
  for (let n = 15; n < h - 10; n += 4.6) {
    line([[x + 15, y + n], [x + w - 15, y + n]], '#fff7d210', 0.55);
  }
}

function drawEntryMat(theme) {
  const { x, y, w, h } = planRect(ZONES.entry);
  rect(x + 8, y + 6, w - 16, h - 12, 3, '#2d3746', '#69575d', 1.1);
  for (let off = 13; off < w - 12; off += 5) {
    line([[x + off, y + 10], [x + off, y + h - 10]], '#d1b39085', 0.8);
  }
  // Brass/timber door threshold
  rect(x - 4, FLOOR_H - 3, w + 8, 6, 1, theme.trim, dark(theme.trim, 0.35), 1);
  rect(x - 4, FLOOR_H - 3, w + 8, 2, 0, light(theme.trim, 0.45));
  // Subtle architectural double-door inward swing arcs
  ctx.save();
  ctx.strokeStyle = '#ffffff22';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 4]);
  ctx.beginPath();
  ctx.arc(x, FLOOR_H - 2, w * 0.48, -Math.PI / 2, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x + w, FLOOR_H - 2, w * 0.48, Math.PI, Math.PI * 1.5);
  ctx.stroke();
  ctx.restore();
}

function drawFloor(theme) {
  drawWoodFloor(theme);
  drawCarpetZone(ZONES.studio, theme);
  drawCarpetZone(ZONES.windowDesks, theme);

  // Central corridor runner
  const pas = planRect(ZONES.passage);
  drawTileGrid(ZONES.passage, 2, 15, theme.passage, '#59414b34');
  rect(pas.x, pas.y, pas.w, pas.h, 0, undefined, '#4b363e5c', 1.4);
  line([[pas.x + pas.w / 2, pas.y + 6], [pas.x + pas.w / 2, pas.y + pas.h - 6]], '#5a404a20', 1);
  for (let cy = pas.y + 82; cy < pas.y + pas.h - 95; cy += 88) {
    const cx = pas.x + pas.w / 2;
    polygon([
      { x: cx - 8, y: cy + 5 }, { x: cx, y: cy },
      { x: cx + 8, y: cy + 5 }, { x: cx, y: cy + 2.5 },
    ], '#6244492c');
  }

  // Collaboration / Huddle zone
  drawTileGrid(ZONES.huddle, 5, 5, theme.huddle, '#26394538');
  const hud = planRect(ZONES.huddle);
  rect(hud.x, hud.y, hud.w, hud.h, 0, undefined, '#1d2e3a52', 1.4);
  const hRug = { x: hud.x + 22, y: hud.y + 42, w: hud.w - 44, h: hud.h - 64 };
  rect(hRug.x + 2, hRug.y + 2.5, hRug.w, hRug.h, 8, '#10162a3d');
  rect(hRug.x, hRug.y, hRug.w, hRug.h, 8, mix(theme.huddle[3], '#16353d', 0.42), alpha(theme.trim, 0.52), 1.1);
  rect(hRug.x + 5, hRug.y + 5, hRug.w - 10, hRug.h - 10, 6, undefined, alpha(theme.trim, 0.3), 0.9);

  // Lounge rug drawn before kitchenette ceramic tiles so counter sits cleanly on tile
  drawLoungeRug(theme);
  drawTileGrid(ZONES.kitchenette, 3, 4, theme.kitchen, '#654b5538');
  const kit = planRect(ZONES.kitchenette);
  rect(kit.x, kit.y, kit.w, kit.h, 0, undefined, '#4a344048', 1.3);

  drawEntryMat(theme);

  // Interior perimeter ambient occlusion
  const ao = alpha(theme.shadow, 0.46);
  const clear = alpha(theme.shadow, 0);
  rect(0, 0, FLOOR_W, 24, 0, gradient(0, 0, 0, 24, [ao, clear]));
  rect(0, 0, 16, FLOOR_H, 0, gradient(0, 0, 16, 0, [ao, clear]));
  rect(FLOOR_W - 16, 0, 16, FLOOR_H, 0, gradient(FLOOR_W - 16, 0, FLOOR_W, 0, [clear, ao]));
  rect(0, FLOOR_H - 12, FLOOR_W, 12, 0, gradient(0, FLOOR_H - 12, 0, FLOOR_H, [clear, ao]));

  // Seoul window light pools across the northern floor
  const strength = theme.id === 'rain' ? 0.11 : theme.id === 'sunset' ? 0.26 : 0.21;
  const slant = theme.id === 'sunset' ? 58 : theme.id === 'day' ? 28 : 16;
  const reach = theme.id === 'sunset' ? 175 : 138;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, FLOOR_W, FLOOR_H);
  ctx.clip();
  for (const pane of windowGlass()) {
    const g = ctx.createLinearGradient(0, 0, 0, reach);
    g.addColorStop(0, alpha(theme.glass, strength));
    g.addColorStop(1, alpha(theme.glass, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(pane.x, 0);
    ctx.lineTo(pane.x + pane.w, 0);
    ctx.lineTo(pane.x + pane.w + slant, reach);
    ctx.lineTo(pane.x + slant, reach);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  glow(FLOOR_W * 0.42, 62, 200, 62, theme.spill);
  for (const { x, y } of DESKS) {
    const p = planPoint(x, y + 0.2);
    glow(p.x, p.y, 54, 38, theme.lamp);
  }
}

function drawClock() {
  const { x, y } = CLOCK;
  ellipse(x + 1.5, y + 2.2, 15.5, 15.5, '#1d15275c');
  ellipse(x, y, 15, 15, gradient(x - 12, y - 14, x + 12, y + 14, ['#f1ca93', '#846257']));
  ellipse(x, y, 12.4, 12.4, '#faead1', '#745852', 0, 1);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ellipse(x + 9.6 * Math.sin(a), y - 9.6 * Math.cos(a), 0.72, 0.78, '#755d52');
  }
  const seoul = new Date(Date.now() + 9 * 60 * 60 * 1000);
  const minute = seoul.getUTCMinutes();
  const hourAngle = ((seoul.getUTCHours() + minute / 60) * Math.PI) / 6;
  const minuteAngle = (minute * Math.PI) / 30;
  line([[x, y], [x + 5.8 * Math.sin(hourAngle), y - 5.8 * Math.cos(hourAngle)]], '#4f3e4b', 1.8);
  line([[x, y], [x + 8.3 * Math.sin(minuteAngle), y - 8.3 * Math.cos(minuteAngle)]], '#9a5648', 1.35);
  ellipse(x, y, 1.5, 1.5, '#a25546');
}

function drawNorthWall(theme) {
  const x0 = -WALL;
  const w = FLOOR_W + WALL * 2;
  rect(x0, -NORTH_H, w, NORTH_H, 0, gradient(0, -NORTH_H, 0, 0, theme.wall));
  for (let x = 14; x < FLOOR_W; x += 28) {
    line([[x, -NORTH_H + 5], [x, -30]], '#ffffff0b', 0.8);
  }
  // Wainscot paneling & baseboard
  rect(x0, -29, w, 29, 0, gradient(0, -29, 0, 0, [theme.panel, dark(theme.panel, 0.24)]));
  for (let x = 10; x < FLOOR_W - 18; x += 36) {
    rect(x, -23, 28, 16, 1.5, '#00000014', '#ffffff16', 0.8);
  }
  rect(x0, -31, w, 2.8, 0, theme.rail);
  rect(x0, -28.2, w, 1, 0, '#0000002d');
  rect(x0, -5, w, 5, 0, theme.baseboard);
  rect(x0, -5, w, 1, 0, '#ffffff20');

  drawWindows(theme);

  // Central corridor wall pier: KST clock, compact Kanban pinboard & wall light
  drawClock();

  // Compact Kanban / cork pinboard right of clock
  const bx = 281;
  const by = -76;
  const bw = 60;
  const bh = 38;
  rect(bx + 1.5, by + 2.5, bw, bh, 2.5, '#13182954');
  rect(bx, by, bw, bh, 2.5, gradient(bx, by, bx + bw, by + bh, ['#b88258', '#5c4147']), '#2a1e3050', 1);
  rect(bx + 3, by + 3, bw - 6, bh - 6, 1.5, gradient(bx, by, bx + bw, by + bh, ['#fbe6bc', '#e6c39a']));
  line([[bx + 7, by + 9], [bx + 21, by + 9]], '#615657', 1.6);
  for (let i = 0; i < 3; i++) {
    rect(bx + 7, by + 13 + i * 5.2, 2, 2, 0.5, i < 2 ? '#68917b' : '#bc7763');
    line([[bx + 11, by + 14 + i * 5.2], [bx + 21 - (i % 2) * 3, by + 14 + i * 5.2]], '#8a726c', 0.9);
  }
  for (const [nx, ny, c] of [[26, 7, '#f2ac64'], [41, 8, '#8dba9d'], [28, 20, '#96b5cb'], [42, 20, '#d69292']]) {
    rect(bx + nx + 0.8, by + ny + 1, 11, 9, 0.8, '#6c4d4444');
    rect(bx + nx, by + ny, 11, 9, 0.8, c);
    line([[bx + nx + 2, by + ny + 4], [bx + nx + 8.5, by + ny + 4]], '#5a464e88', 0.7);
  }
  rect(bx + 18, by + bh - 3, 28, 2.5, 0.8, '#a67a5f');

  // Overhead corridor wall light
  rect(266, -89, 44, 3, 1.2, '#4a3a46');
  rect(270, -87, 36, 2.6, 1.2, '#684a4e');
  rect(273, -85, 30, 1.5, 0.6, '#ffe2a6');
  glow(288, -80, 40, 20, theme.lamp);
}

function drawWallSectionCap(x, y, w, h, theme) {
  rect(x, y, w, h, 0, gradient(x, y, x + w, y + h, [light(theme.capCore, 0.14), theme.capCore, dark(theme.capCore, 0.14)]));
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  const span = w + h;
  for (let n = -h; n < span; n += 6) {
    line([[x + n, y + h], [x + n + h, y]], alpha(theme.cap, 0.22), 0.85);
  }
  ctx.restore();
  rect(x, y, w, h, 0, undefined, alpha(theme.cap, 0.72), 1.1);
}

function drawShellWallsBack(theme) {
  // North cutaway wall cap
  drawWallSectionCap(-WALL, -NORTH_H - WALL, FLOOR_W + WALL * 2, WALL, theme);
  // West & East cutaway walls (lower cutaway profile so plan stays completely open)
  const sideTop = -NORTH_H;
  const sideH = FLOOR_H + NORTH_H + WALL;
  for (const x of [-WALL, FLOOR_W]) {
    drawWallSectionCap(x, sideTop, WALL, sideH, theme);
    rect(x, FLOOR_H + WALL, WALL, SOUTH_H, 0, gradient(0, FLOOR_H + WALL, 0, FLOOR_H + WALL + SOUTH_H, [theme.panel, dark(theme.panel, 0.36)]));
  }
  // Crisp interior trim lines
  line([[0, 0], [0, FLOOR_H]], theme.trim, 1.8);
  line([[FLOOR_W, 0], [FLOOR_W, FLOOR_H]], theme.trim, 1.8);
}

function drawSouthCutawayWall(theme) {
  const entry = planRect(ZONES.entry);
  const gapL = entry.x;
  const gapR = entry.x + entry.w;
  for (const [a, b] of [[-WALL, gapL], [gapR, FLOOR_W + WALL]]) {
    // South extruded wall face
    rect(a, FLOOR_H + WALL, b - a, SOUTH_H, 0, gradient(0, FLOOR_H + WALL, 0, FLOOR_H + WALL + SOUTH_H, [theme.panel, dark(theme.panel, 0.42)]));
    // Cutaway wall section cap sitting strictly outside interior floor (y >= FLOOR_H)
    drawWallSectionCap(a, FLOOR_H, b - a, WALL, theme);
  }
  // Crisp inner south trim on left & right of entry + propped-open glass door leaves
  line([[0, FLOOR_H], [gapL, FLOOR_H]], theme.trim, 1.8);
  line([[gapR, FLOOR_H], [FLOOR_W, FLOOR_H]], theme.trim, 1.8);
  const leafLen = Math.min(28, entry.w * 0.28);
  for (const [hx, dx] of [[gapL + 2, 1], [gapR - 2, -1]]) {
    line([[hx, FLOOR_H + 1], [hx + dx * 4, FLOOR_H - leafLen]], alpha(theme.glass, 0.65), 3);
    line([[hx, FLOOR_H + 1], [hx + dx * 4, FLOOR_H - leafLen]], theme.trim, 1);
  }
}

export function drawRoom(theme, view) {
  ctx.lineJoin = ctx.lineCap = 'round';
  drawSurround(theme, view);
  drawFloor(theme);
  drawNorthWall(theme);
  drawShellWallsBack(theme);
}

// ---------------------------------------------------------------------------
// Props & Furniture (orthographic top + south faces + contact shadows)
// ---------------------------------------------------------------------------
function drawMug(x, y, color = '#fff0d4', size = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ellipse(3.6, 0.6, 2.3, 2, '#0000', color, 0, 1.2);
  rect(-4, -2.5, 7.6, 6.6, [1, 1, 2.2, 2.2], color, '#4e3c4255', 0.7);
  ellipse(-0.2, -2.4, 3.8, 1.6, '#f4cda8');
  ellipse(-0.2, -2.4, 2.7, 1.0, '#6a4542');
  ctx.restore();
}

function drawSteam(x, y, time, count = 2) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const t = (time * 0.75 + i / count) % 1;
    ctx.globalAlpha = (1 - t) * 0.68;
    const sx = x + Math.sin(t * Math.PI * 1.8 + i) * 2.5 + i * 2.5;
    const sy = y - t * 11;
    ctx.beginPath();
    ctx.moveTo(sx + 0.8, sy);
    ctx.quadraticCurveTo(sx - 2.6, sy - 2.8, sx + 0.8, sy - 5.5);
    ctx.strokeStyle = '#fff2dc';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawPlanter(footprint, size, theme) {
  const cx = (footprint.x + footprint.w / 2) * SX;
  const cy = (footprint.y + footprint.d / 2) * SY;
  const r = Math.min(footprint.w * SX, footprint.d * SY) * 0.44 * size;
  roundShadow(cx + 2.5, cy + 3, r * 1.25, r * 0.96, theme.shadow, 1.15);
  // Terracotta pot with south cylindrical side
  ellipse(cx, cy + 2, r * 0.88, r * 0.74, '#8a4a43');
  rect(cx - r * 0.88, cy - 8, r * 1.76, 10, 0, gradient(cx - r, cy, cx + r, cy, ['#6b3b42', '#d28664', '#9e4c45']));
  ellipse(cx, cy - 8, r * 0.92, r * 0.76, '#e6b48e', '#8e5144', 0, 1);
  ellipse(cx, cy - 8, r * 0.72, r * 0.56, '#47363c');
  // Overhead rosette of layered leaves
  const leaves = [
    [-0.9, -0.5, -0.7, '#3c7e6c'], [0.9, -0.45, 0.72, '#347468'],
    [-0.7, 0.55, -2.3, '#579678'], [0.72, 0.52, 2.2, '#498b74'],
    [0, -0.95, 0, '#72a37d'], [0.08, 0.15, 0.25, '#86b586'],
  ];
  for (const [dx, dy, ang, col] of leaves) {
    const lx = cx + dx * r * 0.92;
    const ly = cy - 11 + dy * r * 0.72;
    ellipse(lx, ly, r * 0.34, r * 0.62, gradient(lx - 3, ly + 4, lx + 3, ly - 5, ['#21514d', col, '#9ec28d']), '#254a45', ang, 0.8);
  }
}

function drawCatBed(theme) {
  const { x, y, w, d } = FURNITURE.catBed;
  const cx = (x + w / 2) * SX;
  const cy = (y + d / 2) * SY;
  const rx = (w * SX) * 0.48;
  const ry = (d * SY) * 0.46;
  roundShadow(cx + 1.5, cy + 2.5, rx + 2, ry + 1.5, theme.shadow, 1.0);
  ellipse(cx, cy + 1.5, rx, ry, '#7c5549', '#453740', 0, 1);
  ellipse(cx, cy - 1.5, rx, ry, '#c48c64', '#dfb07f', 0, 1);
  ellipse(cx, cy - 1.2, rx * 0.8, ry * 0.74, '#665067');
  ellipse(cx, cy - 1, rx * 0.68, ry * 0.6, '#93778c');
}

function drawCoffeeBar(time, brewing, theme) {
  const { x, y, w, d } = FURNITURE.counter;
  contactShadow(x, y, w, d, 22, theme.shadow, 3);
  block(x + 0.03, y + 0.03, w - 0.06, d - 0.06, 0, 18, {
    top: '#4c7672', front: '#264d52', base: '#18333a', outline: '#1e3940',
  }, 2);
  // Cabinet front doors on south face
  const sx = x * SX;
  const frontY = (y + d) * SY - 16;
  const cw = (w * SX - 12) / 2;
  for (let i = 0; i < 2; i++) {
    const dx = sx + 5 + i * (cw + 2);
    rect(dx, frontY + 1, cw, 12, 1, '#346066', '#1c3742', 0.8);
    line([[dx + cw * 0.32, frontY + 5], [dx + cw * 0.68, frontY + 5]], '#e8c393', 1.4);
  }
  // Countertop slab
  block(x, y, w, d, 18, 4, {
    top: gradient(x * SX, y * SY - 22, (x + w) * SX, (y + d) * SY - 22, ['#ecdbc2', '#d7c1a5']),
    front: '#a4897c', edge: '#fff2dc77', outline: '#6e574e',
  }, 2);

  // Espresso machine on north half (facing East toward REST.brew)
  const mx = (x + 0.46) * SX;
  const my = (y + 0.42) * SY - 22;
  roundShadow(mx + 2, my + 4, 17, 11, theme.shadow, 0.85);
  rect(mx - 15, my - 19, 30, 26, 3.5, gradient(mx - 15, my - 19, mx + 15, my + 7, ['#dc8b72', '#974c4f', '#5a3245']), '#4e2c3b', 1);
  rect(mx - 13, my - 17, 26, 10, 2.5, '#cf8370');
  rect(mx - 10, my - 15, 19, 6, 1.5, '#e8d5bd', '#92786d', 0.7); // top cup warmer tray
  rect(mx + 4, my - 5, 10, 10, 1.8, '#26293b'); // east-facing brew bay
  rect(mx + 12, my - 2, 4, 5, 1, '#cbb59c'); // drip tray lip
  ellipse(mx - 7, my - 2, 2, 2, brewing ? '#9cf5b0' : '#f0c580');
  if (brewing) {
    glow(mx - 7, my - 2, 8, 8, '#95edaa72');
    line([[mx + 10, my - 1], [mx + 10, my + 2 + (time * 18 % 3)]], '#e3a96f', 1.2);
  }
  drawMug(mx + 12, my + 2, '#f9dbc0', 0.75);
  drawSteam(mx + 11, my - 3, time, 2);

  // Recessed stainless sink on south half
  const sinkX = (x + 0.52) * SX;
  const sinkY = (y + 1.06) * SY - 22;
  rect(sinkX - 16, sinkY - 12, 32, 22, 4, '#cad5ca', '#6f666c', 1);
  rect(sinkX - 12, sinkY - 9, 24, 16, 3, '#57737d', '#d5dcd0', 0.9);
  ellipse(sinkX, sinkY, 2.2, 1.8, '#dfe0d0');
  // Gooseneck faucet on west rim
  ellipse(sinkX - 13, sinkY - 1, 2.4, 2.4, '#e6e6d8', '#68646a', 0, 0.8);
  line([[sinkX - 13, sinkY - 1], [sinkX - 10, sinkY - 8], [sinkX - 4, sinkY - 6]], '#eaeadc', 2.2);
}

function drawCouchBase(theme) {
  const { x, y, w, d } = FURNITURE.couch;
  const [lightU, darkU, midU] = theme.upholstery;
  contactShadow(x, y, w, d, 16, theme.shadow, 5);
  // Wooden legs
  for (const [lx, ly] of [[x + 0.08, y + d - 0.12], [x + w - 0.20, y + d - 0.12]]) {
    block(lx, ly, 0.11, 0.10, 0, 4, { top: '#cfa073', front: '#614246' }, 1);
  }
  // Main seat frame & deck
  block(x, y, w, d, 4, 10, {
    top: midU, front: darkU, base: dark(darkU, 0.35), outline: dark(darkU, 0.3),
  }, 4);
  // Two plush seat cushions (occupying the north 72% of couch depth)
  const cw = (w - 0.44) / 2;
  for (let i = 0; i < 2; i++) {
    block(x + 0.21 + i * (cw + 0.02), y + 0.05, cw, d - 0.28, 12, 4, {
      top: lightU, front: midU, edge: alpha('#ffffff', 0.25), outline: darkU,
    }, 3.5);
  }
  // West & East armrests
  for (const ax of [x, x + w - 0.19]) {
    block(ax, y - 0.02, 0.19, d + 0.02, 12, 9, {
      top: light(lightU, 0.08), front: darkU, edge: alpha('#fff6e0', 0.22), outline: dark(darkU, 0.25),
    }, 3.5);
  }
}

function drawCouchBack(theme) {
  const { x, y, w, d } = FURNITURE.couch;
  const [lightU, darkU, midU] = theme.upholstery;
  // Contoured south backrest (drawn after seated characters so they sit snugly inside)
  block(x + 0.03, y + d - 0.23, w - 0.06, 0.23, 13, 14, {
    top: light(lightU, 0.1), front: midU, base: darkU, edge: alpha('#fff5dc', 0.26), outline: dark(darkU, 0.28),
  }, 4);
  // Tufted seam accents on south backrest
  const midY = (y + d - 0.11) * SY - 22;
  for (let i = 0; i < 2; i++) {
    const sx = (x + 0.56 + i * 0.88) * SX;
    ellipse(sx, midY + 9, 1.4, 1.2, darkU);
  }
  // Warm accent throw pillow tucked at left corner
  const px = (x + 0.34) * SX;
  const py = (y + d - 0.24) * SY - 19;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(-0.18);
  rect(-7.5, -5.5, 15, 11, 3, '#f2c882', '#a87158', 1);
  line([[-4.5, 0.5], [-1.5, -2], [1.5, 1.8], [4.5, -0.8]], '#fff2c8', 1);
  ctx.restore();
}

function drawStool(pos, meeting, theme) {
  const cx = pos.x * SX;
  const cy = pos.y * SY;
  const rx = 13.5;
  const ry = 11.5;
  roundShadow(cx + 1.5, cy + 2.5, rx + 1.5, ry + 1, theme.shadow, 0.95);
  // Side cylinder
  ellipse(cx, cy, rx, ry, meeting ? '#665b4a' : '#65445f');
  rect(cx - rx, cy - 10, rx * 2, 10, 0, gradient(cx - rx, cy, cx + rx, cy, meeting ? ['#5c5848', '#b08f67', '#6c5f47'] : ['#5d435b', '#a6747f', '#704962']));
  // Stitched cushion top
  ellipse(cx, cy - 10, rx, ry, meeting ? '#dfc08e' : '#bc908d', meeting ? '#6c5a47' : '#6a475d', 0, 1);
  ellipse(cx, cy - 10, rx * 0.72, ry * 0.7, '#0000', '#f4dcaf80', 0, 0.9);
  ellipse(cx, cy - 10, 2, 1.7, meeting ? '#947857' : '#855f69');
}

function drawSideTable(theme) {
  const { x, y, w, d } = FURNITURE.sideTable;
  const cx = (x + w / 2) * SX;
  const cy = (y + d / 2) * SY;
  const rx = (w * SX) * 0.48;
  const ry = (d * SY) * 0.46;
  roundShadow(cx + 2, cy + 3, rx + 2, ry + 1.5, theme.shadow, 1.0);
  for (const lx of [-8, 0, 8]) line([[cx + lx, cy - 10], [cx + lx * 0.85, cy + 1]], '#6a4645', 2.4);
  ellipse(cx, cy - 10, rx, ry, '#84594d');
  ellipse(cx, cy - 12.5, rx, ry, '#e5c1a0', '#9f735e', 0, 1);
  ellipse(cx, cy - 12.5, rx * 0.84, ry * 0.8, '#0000', '#fff1c78c', 0, 0.85);
  rect(cx - 9, cy - 16, 9, 7, 1, '#79607a', '#4d3c52', 0.7);
  line([[cx - 7, cy - 13.5], [cx - 2.5, cy - 13.5]], '#e8c8ab', 0.7);
  drawMug(cx + 5.5, cy - 14.5, '#fff1ce', 0.68);
}

function drawDivider(theme) {
  const { x, y, w, d } = FURNITURE.divider;
  contactShadow(x, y, w, d, 20, theme.shadow, 2);
  block(x, y, w, d, 0, 20, {
    top: theme.trim, front: theme.panel, base: theme.baseboard, outline: dark(theme.panel, 0.35),
  }, 1.5);
  block(x, y, w, d, 20, 2.5, {
    top: '#e2c398', front: '#a6826d', edge: '#fff2d866',
  }, 1.5);
  // Acoustic timber slats on south face
  const frontY = (y + d) * SY;
  for (let off = 0.14; off < w - 0.08; off += 0.18) {
    const sx = (x + off) * SX;
    line([[sx, frontY - 18], [sx, frontY - 2]], '#ebd2b468', 1.1);
  }
}

function drawHuddleBoard(theme) {
  const { x, y, w, d } = FURNITURE.board;
  contactShadow(x, y, w, d, 30, theme.shadow, 2);
  const bx = x * SX;
  const by = (y + d) * SY;
  const bw = w * SX;
  // Support legs
  for (const lx of [bx + 10, bx + bw - 14]) {
    rect(lx, by - 40, 4.5, 40, 1, '#8c695a', '#4c383a', 0.8);
  }
  // Whiteboard panel facing south into the huddle area
  const topY = by - 46;
  rect(bx, topY, bw, 34, 2.5, theme.trim, '#344852', 1.2);
  rect(bx + 3, topY + 3, bw - 6, 27, 1.5, '#eef3dc', '#a9aa96', 0.8);
  // Crisp diagram cards & connector arrows
  rect(bx + 12, topY + 7, 26, 8, 1.5, '#d5e6be', '#5f8d7e', 0.8);
  rect(bx + 54, topY + 7, 28, 8, 1.5, '#f5db9c', '#b78262', 0.8);
  rect(bx + 38, topY + 19, 28, 8, 1.5, '#dfc0bf', '#aa7580', 0.8);
  line([[bx + 38, topY + 11], [bx + 54, topY + 11]], '#658678', 1.3);
  line([[bx + 25, topY + 15], [bx + 25, topY + 23], [bx + 38, topY + 23]], '#658678', 1.2);
  line([[bx + 68, topY + 15], [bx + 68, topY + 23], [bx + 66, topY + 23]], '#b78262', 1.2);
  // Marker tray
  rect(bx + 26, topY + 31, bw - 52, 3, 1, '#a9836c');
  rect(bx + 62, topY + 29.5, 11, 2, 0.8, '#5f8b80');
}

function drawHuddleTable(theme) {
  const { x, y, w, d } = FURNITURE.huddleTable;
  contactShadow(x, y, w, d, 20, theme.shadow, 4);
  block(x + 0.16, y + 0.2, w - 0.32, d - 0.4, 0, 16, {
    top: '#6e5752', front: '#4f3e44', base: '#342730',
  }, 2);
  block(x, y, w, d, 16, 4.5, {
    top: gradient(x * SX, y * SY - 20, (x + w) * SX, (y + d) * SY - 20, [light(theme.wood[4], 0.12), theme.wood[4], dark(theme.wood[4], 0.08)]),
    front: '#7d5048', edge: '#fff0ce66', outline: '#613c37',
  }, 3.5);
  // Shared documents, blueprint & mug on tabletop
  const tx = x * SX;
  const ty = y * SY - 20.5;
  rect(tx + 12, ty + 14, 24, 18, 1.2, '#f4e6ca', '#947e6f', 0.8);
  line([[tx + 16, ty + 19], [tx + 32, ty + 19]], '#a18c7e', 1);
  line([[tx + 16, ty + 23], [tx + 28, ty + 23]], '#a18c7e', 0.9);
  rect(tx + 28, ty + 38, 25, 19, 1.5, '#7f9393', '#49636b', 0.9);
  rect(tx + 31, ty + 41, 19, 13, 1, '#a8c2bf');
  drawMug(tx + 18, ty + 56, '#f4d59f', 0.72);
}

function drawEntryPillar(footprint, theme) {
  const { x, y, w, d } = footprint;
  contactShadow(x, y, w, d, 18, theme.shadow, 2);
  block(x, y, w, d, 0, 18, {
    top: theme.capCore, front: theme.panel, base: theme.baseboard, outline: dark(theme.capCore, 0.3),
  }, 1.5);
  block(x - 0.02, y - 0.02, w + 0.04, d + 0.04, 18, 3, {
    top: theme.trim, front: '#a7826b', edge: '#fff2d866',
  }, 1.5);
}

// Office chair split into base (always under character) and backrest (layered with facing)
function drawChairBase(desk, theme) {
  const off = deskSeatOffset(desk);
  const cx = desk.seat.x * SX + off.x;
  const cy = desk.seat.y * SY + off.y;
  roundShadow(cx + 1.5, cy + 2, 13.5, 11, theme.shadow, 0.95);
  // 5-star caster legs
  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
    const fx = cx + Math.cos(a) * 10.5;
    const fy = cy + Math.sin(a) * 8.2;
    line([[cx, cy], [fx, fy]], '#3b374b', 2);
    ellipse(fx, fy, 2, 1.6, '#282334');
  }
  // Pneumatic column & seat pan
  rect(cx - 2, cy - 9, 4, 9, 1, '#8c7d78');
  ellipse(cx, cy - 8, 12.2, 9.8, '#39415a');
  ellipse(cx, cy - 10, 12.2, 9.5, '#5b6d80', '#353d52', 0, 1);
  ellipse(cx, cy - 10.5, 9.2, 6.8, '#697b8e');
}

function drawChairBack(desk, occupied) {
  const off = deskSeatOffset(desk);
  const cx = desk.seat.x * SX + off.x;
  const cy = desk.seat.y * SY + off.y;
  if (desk.facing === 'x') {
    // Desk is to the West -> backrest sits cleanly behind the worker on the East rim
    const h = occupied ? 17 : 19;
    rect(cx + 7.5, cy - 11 - h * 0.78, 6.2, h, 3, gradient(cx + 7.5, cy - 24, cx + 13.5, cy - 7, ['#7c8fa3', '#494962']), '#343548', 1);
    line([[cx + 9.8, cy - 9 - h * 0.62], [cx + 9.8, cy - 11 + h * 0.08]], '#dbe0d666', 0.9);
  } else {
    // Desk is to the North -> backrest sits on the South rim of chair
    const h = occupied ? 13 : 19;
    rect(cx - 11.5, cy - 7 - h * 0.52, 23, h * 0.78, 4, gradient(cx - 11, cy - 16, cx + 11, cy - 4, ['#7a8da1', '#484861']), '#343548', 1);
    line([[cx - 8, cy - 5 - h * 0.4], [cx + 8, cy - 5 - h * 0.4]], '#dbe0d666', 0.9);
  }
}

function drawDesk(desk, activity, time, index, theme) {
  const active = Boolean(activity);
  const { x, y, w, d } = desk.top;
  contactShadow(x, y, w, d, 19, theme.shadow, 3);

  // Steel desk legs under corners
  const legOffsets = [[x + 0.05, y + d - 0.10], [x + w - 0.13, y + d - 0.10]];
  for (const [lx, ly] of legOffsets) {
    block(lx, ly, 0.08, 0.08, 0, 15, { top: theme.metal, front: dark(theme.metal, 0.35) }, 1);
    block(lx, ly, 0.08, 0.08, 0, 3, { top: '#cfa67a', front: '#75574e' }, 0.8);
  }

  // Extruded wooden desktop slab
  const tx = x * SX;
  const ty = y * SY - 18;
  const tw = w * SX;
  const th = d * SY;
  block(x, y, w, d, 14, 4, {
    top: gradient(tx, ty, tx + tw, ty + th, [theme.desk[0], theme.desk[1]]),
    front: theme.deskEdge,
    base: dark(theme.deskEdge, 0.32),
    edge: '#fff2cc72',
    outline: dark(theme.deskEdge, 0.25),
  }, 2.4);

  if (desk.facing === 'y') {
    // Studio workstation: agent sits South facing North
    // Desk mat & keyboard positioned near south edge so seated hands rest directly on keys
    rect(tx + tw * 0.21, ty + th * 0.50, tw * 0.58, th * 0.43, 2, '#3d4b5e', '#6d5e66', 0.8);
    rect(tx + tw * 0.31, ty + th * 0.70, tw * 0.36, th * 0.18, 1.5, '#efe2d2', '#9d8274', 0.7);
    for (let kx = tx + tw * 0.35; kx < tx + tw * 0.65; kx += 4.2) {
      line([[kx, ty + th * 0.74], [kx, ty + th * 0.84]], '#a69084', 0.9);
    }
    ellipse(tx + tw * 0.73, ty + th * 0.78, 2.3, 3.2, '#e6dacb', '#8d7a72', 0, 0.7); // mouse

    // Wide retro-modern monitor near north edge facing South
    const mx = tx + tw * 0.5;
    const my = ty + th * 0.28;
    rect(mx - 8, my - 3, 16, 6, 1.5, '#7e6f74'); // stand base
    rect(mx - 3, my - 8, 6, 6, 1, '#998883'); // neck
    rect(mx - 19, my - 23, 38, 18, 3, gradient(mx - 19, my - 23, mx + 19, my - 5, ['#f3e4cb', '#c6ad9a']), '#5f4f58', 1);
    rect(mx - 16, my - 20.5, 32, 13, 1.8, active ? '#1a3f43' : '#263042', '#5b5b6b', 0.8);
    if (active) {
      glow(mx, my - 8, 28, 18, '#8bf2c03d');
      if (activity === 'supervise') {
        for (let i = 0; i < 4; i++) {
          rect(mx - 11 + i * 6, my - 10 - (i + 1) * 1.8, 3.2, (i + 1) * 1.8, 0.5, '#8fd6d1');
        }
        ellipse(mx - 10 + (time * 9 % 20), my - 17, 1.3, 1.3, '#ffe1a0');
      } else {
        for (let i = 0; i < 3; i++) {
          const lw = activity === 'read'
            ? 20 - (i % 2) * 5
            : 8 + ((Math.floor(time * 2.4) + i * 3 + index) % 5) * 3.4;
          line([[mx - 13 + (i % 2), my - 17.5 + i * 3.2], [mx - 13 + lw, my - 17.5 + i * 3.2]], ['#b0e4bf', '#edc981', '#8fd6d1'][i % 3], 1.25);
        }
      }
    } else {
      line([[mx - 8, my - 14], [mx + 8, my - 14]], '#6e7692', 0.85);
      ellipse(mx - 8 + ((time * 3 + index * 4) % 16), my - 14, 1.4, 1.4, '#c4a4b9');
    }
    ellipse(mx + 14, my - 9.5, 1.1, 1.1, active ? '#63c492' : '#9b777e');

    // Desk lamp at top-right corner
    const lx = tx + tw - 11;
    const ly = ty + 11;
    ellipse(lx, ly, 4.8, 4, '#9a7462', '#64545c', 0, 0.8);
    line([[lx, ly], [lx - 4, ly - 10]], '#4e4659', 2.2);
    glow(lx - 6, ly - 4, 22, 18, theme.lamp);
    ellipse(lx - 6, ly - 11, 6, 4.5, index % 2 ? '#5e5b6e' : '#9f5d4b', '#413540', 0, 0.9);
    ellipse(lx - 6, ly - 9.5, 3.6, 2.2, '#ffebb4');

    // Personal mug + notebook/mini plant
    drawMug(tx + tw - 11, ty + th - 11, index % 2 ? '#d2a9b4' : '#e8eada', 0.68);
    if (active) drawSteam(tx + tw - 12, ty + th - 15, time + index * 0.25, 2);
    if (index % 2) {
      rect(tx + 7, ty + th - 19, 11, 13, 1.2, '#a77285', '#6e4a5e', 0.8);
      line([[tx + 9, ty + th - 15], [tx + 15, ty + th - 15]], '#f5d9ba', 0.8);
    } else {
      ellipse(tx + 11, ty + th - 12, 4.2, 3.8, '#b66d6c', '#6e3f43', 0, 0.8);
      ellipse(tx + 11, ty + th - 14, 3.2, 3.6, '#5f9a7d');
      ellipse(tx + 9.2, ty + th - 14.5, 2, 2.6, '#87b48d');
    }
  } else {
    // Window workstation (facing === 'x'): agent sits East facing West
    // Desk mat & keyboard along East rim so seated hands rest directly on keys
    rect(tx + tw * 0.50, ty + th * 0.22, tw * 0.44, th * 0.56, 2, '#3d4b5e', '#6d5e66', 0.8);
    rect(tx + tw * 0.64, ty + th * 0.30, tw * 0.22, th * 0.36, 1.5, '#efe2d2', '#9d8274', 0.7);
    for (let ky = ty + th * 0.35; ky < ty + th * 0.63; ky += 4.5) {
      line([[tx + tw * 0.68, ky], [tx + tw * 0.82, ky]], '#a69084', 0.9);
    }
    ellipse(tx + tw * 0.74, ty + th * 0.73, 3, 2.2, '#e6dacb', '#8d7a72', 0, 0.7);

    // Side-viewed monitor along West side facing East toward agent
    const mx = tx + tw * 0.24;
    const my = ty + th * 0.48;
    rect(mx - 4, my - 8, 8, 16, 1.5, '#7e6f74');
    // Monitor back/top housing + slightly angled glowing screen edge facing East
    rect(mx - 7, my - 19, 11, 34, 2.5, gradient(mx - 7, my - 19, mx + 4, my + 15, ['#d5bca8', '#96827c']), '#574852', 1);
    rect(mx + 2, my - 16, 5.5, 28, 1.4, active ? '#1b4347' : '#263042', '#5b5b6b', 0.8);
    if (active) {
      glow(mx + 14, my, 26, 26, '#8bf2c04e');
      polygon([
        { x: mx + 7, y: my - 15 }, { x: mx + 24, y: my - 20 },
        { x: mx + 24, y: my + 16 }, { x: mx + 7, y: my + 12 },
      ], '#9ef6ce1e');
      for (let i = 0; i < 4; i++) {
        const sy = my - 11 + i * 6.2;
        line([[mx + 3.5, sy], [mx + 6.5, sy]], ['#b0e4bf', '#edc981', '#8fd6d1'][i % 3], 1.4);
      }
    }
    ellipse(mx + 4.5, my + 10.5, 1.1, 1.1, active ? '#63c492' : '#9b777e');

    // Lamp at North-West corner
    const lx = tx + 11;
    const ly = ty + 10;
    ellipse(lx, ly, 4.5, 3.8, '#9a7462', '#64545c', 0, 0.8);
    line([[lx, ly], [lx + 4, ly - 9]], '#4e4659', 2.2);
    glow(lx + 6, ly - 2, 22, 18, theme.lamp);
    ellipse(lx + 5, ly - 10, 5.6, 4.4, index % 2 ? '#5e5b6e' : '#9f5d4b', '#413540', 0, 0.9);
    ellipse(lx + 5, ly - 8.5, 3.2, 2, '#ffebb4');

    // Mug & notebook at South edge
    drawMug(tx + tw - 11, ty + th - 11, index % 2 ? '#d2a9b4' : '#e8eada', 0.68);
    if (active) drawSteam(tx + tw - 12, ty + th - 15, time + index * 0.25, 2);
    rect(tx + 7, ty + th - 18, 13, 11, 1.2, '#a77285', '#6e4a5e', 0.8);
    line([[tx + 9, ty + th - 14], [tx + 17, ty + th - 14]], '#f5d9ba', 0.8);
  }
}

// ---------------------------------------------------------------------------
// Original Procedural Overhead Colony-Sim Office Characters
// Prominent readable head, compact tunic torso, distinct hair/clothing,
// 4-way directional facing (N/S/E/W) and purposeful walking/work poses.
// ---------------------------------------------------------------------------
function drawCodeParticles(x, y, time, index) {
  ctx.save();
  ctx.font = '700 8.5px Consolas, monospace';
  for (const [i, symbol] of ['{ }', '~', '</>'].entries()) {
    const progress = (time * 0.82 + index * 0.17 + i / 3) % 1;
    ctx.globalAlpha = Math.sin(progress * Math.PI) * 0.92;
    ctx.fillStyle = i % 2 ? '#fff4bc' : '#dbffdd';
    ctx.shadowColor = '#124a44';
    ctx.shadowBlur = 3;
    ctx.fillText(symbol, x + 13 + progress * 6 + i * 3.5, y - 6 - progress * 20);
  }
  ctx.restore();
}

function drawStatusBadge(x, y, icon) {
  ellipse(x, y, 8.8, 8.2, '#ffefd9', '#99716d', 0, 1.1);
  ctx.save();
  ctx.font = '10px system-ui, "Segoe UI Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(icon, x, y + 0.5);
  ctx.restore();
}

function actorPose(placement, time) {
  const { agent, actor } = placement;
  const p = planPoint(actor.x, actor.y);
  const off = seatOffset(actor);
  const pal = palette(agent);
  const pose = actor.walking ? 'walk' : actor.slot?.pose || 'stand';
  const atDesk = pose === 'chair';
  const typing = atDesk && placement.activity === 'code';
  const reading = atDesk && placement.activity === 'read';
  const supervising = atDesk && placement.activity === 'supervise';
  const asleep = pose === 'couch' && (time + placement.index * 1.5) % 8 > 3;
  const drinking = pose === 'coffee' || pose === 'stool';
  const brewing = pose === 'brew';
  const huddle = pose === 'huddle';
  const seated = atDesk || huddle || pose === 'couch' || pose === 'stool';
  const facing = actor.walking ? (actor.facing || 'S') : restFacing(actor.slot);
  const phase = time * 11.5 + placement.index * 1.3;
  const step = pose === 'walk' ? Math.sin(phase) : 0;
  const bob = pose === 'walk'
    ? Math.abs(step) * 2.2
    : asleep
      ? Math.sin(time * 1.4 + placement.index) * 0.75
      : Math.sin(time * 2.2 + placement.index) * 0.55;
  const sway = pose === 'walk' ? step * 0.075 : 0;
  const lift = seatBlend(actor);
  const baseX = p.x + off.x;
  const baseY = p.y + off.y;
  const x = baseX;
  const y = baseY - lift - bob;
  const tap = typing ? Math.sin(phase * 1.8) * 1.8 : 0;
  const gesture = (huddle || supervising || brewing) ? Math.sin(time * 3.4 + placement.index) * 2.5 : 0;
  const sip = drinking ? Math.max(0, Math.sin(time * 1.7 + placement.index)) * 4.2 : 0;
  return {
    agent, actor, p, off, baseX, baseY, pal, pose, atDesk, typing, reading,
    supervising, asleep, drinking, brewing, huddle, seated, facing, phase,
    step, bob, sway, lift, x, y, tap, gesture, sip, torsoY: -15.5, headY: -23.5,
  };
}

// Desktop-layer forearms, hands, and open reading document for facing === 'x'
// window desks, drawn right after the desk top so hands visibly meet the keyboard.
function drawDeskHands(placement, time) {
  const st = actorPose(placement, time);
  if (!st.atDesk || st.facing !== 'W') return;
  const { pal, x, y, torsoY, typing, reading, supervising, tap, gesture } = st;
  ctx.save();
  ctx.translate(x, y);

  if (reading) {
    // Open two-page reference book on the east rim of the window desk
    rect(-25.5, torsoY - 1.5, 13.5, 15, 1.8, '#fff4dd', '#8f7067', 0.95);
    line([[-18.8, torsoY - 0.5], [-18.8, torsoY + 12.5]], '#9a7872', 0.9);
    for (const ly of [torsoY + 2.5, torsoY + 6.5, torsoY + 10]) {
      line([[-23.5, ly], [-20.5, ly]], '#b79c8e', 0.8);
      line([[-17, ly], [-14, ly]], '#b79c8e', 0.8);
    }
    line([[-3.5, torsoY + 2.5], [-15.5, torsoY + 1.8]], pal.coat, 4.4);
    ellipse(-16, torsoY + 1.8, 3.1, 2.6, pal.skin, pal.ink, 0, 1);
    line([[-2.5, torsoY + 6.2], [-15.5, torsoY + 9.8]], pal.coat, 4.8);
    ellipse(-16, torsoY + 9.8, 3.2, 2.7, pal.skin, pal.ink, 0, 1);
  } else if (typing) {
    // Both forearms & hands reaching directly onto the window-desk keyboard
    line([[-4.2, torsoY + 2.5], [-21.2, torsoY + 1.5 - tap]], pal.coat, 4.4);
    ellipse(-21.6, torsoY + 1.5 - tap, 3.1, 2.6, pal.skin, pal.ink, 0, 1);
    line([[-2.5, torsoY + 5.8], [-19.4, torsoY + 6.8 + tap]], pal.coat, 4.8);
    ellipse(-19.8, torsoY + 6.8 + tap, 3.2, 2.7, pal.skin, pal.ink, 0, 1.05);
  } else if (supervising) {
    line([[-4, torsoY + 2.5], [-18.5, torsoY + 2]], pal.coat, 4.4);
    ellipse(-18.8, torsoY + 2, 3.1, 2.6, pal.skin, pal.ink, 0, 1);
    line([[-2.5, torsoY + 5.5], [-15.5, torsoY + 5.5 - gesture]], pal.coat, 4.8);
    ellipse(-16, torsoY + 5.5 - gesture, 3.2, 2.7, pal.skin, pal.ink, 0, 1.05);
  } else {
    line([[-3, torsoY + 5], [-15.5, torsoY + 5.5]], pal.coat, 4.8);
    ellipse(-16, torsoY + 5.5, 3.2, 2.7, pal.skin, pal.ink, 0, 1);
  }
  ctx.restore();
}

function drawCharacter(placement, time, selectedId, theme, hitboxes) {
  const st = actorPose(placement, time);
  const {
    agent, baseX, baseY, pal, pose, atDesk, typing, reading, supervising,
    asleep, drinking, brewing, huddle, seated, facing, step, sway,
    x, y, tap, gesture, sip, torsoY, headY,
  } = st;
  const deferWindowDeskHands = atDesk && facing === 'W';

  // Selection highlight ring on floor
  if (agent.id === selectedId) {
    const pulse = 1 + Math.sin(time * 4) * 0.04;
    glow(baseX, baseY + 1, 24 * pulse, 15 * pulse, '#ffe3a27a');
    ellipse(baseX, baseY + 1, 18.5 * pulse, 11.5 * pulse, '#f8c9792c', '#ffe4ad', 0, 1.5);
    ellipse(baseX, baseY + 1, 14.5, 8.8, '#0000', '#ffe4ad66', 0, 0.9);
  }

  // Ground contact shadow (only full shadow when standing/walking; seated shadows come from chair/couch)
  if (!seated) {
    roundShadow(baseX + 1.2, baseY + 1.5, 11.5, 6.2, theme.shadow, 1.05);
  }

  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(sway);

  // Compact feet/shoes (tucked neatly underneath colony-sim capsule body)
  if (!seated) {
    if (facing === 'E' || facing === 'W') {
      const dir = facing === 'E' ? 1 : -1;
      for (const s of [-1, 1]) {
        const fx = s * step * 4.2 * dir + dir * 0.8;
        const fy = s * 1.4 - Math.max(0, s * step) * 1.8;
        ellipse(fx, fy - 1.5, 4.3, 2.5, pal.pants, pal.ink, 0, 1);
      }
    } else {
      for (const s of [-1, 1]) {
        const fx = s * 4.5;
        const fy = s * step * 2.6 - Math.max(0, -s * step) * 1.4;
        ellipse(fx, fy - 1.5, 3.6, 2.4, pal.pants, pal.ink, 0, 1);
      }
    }
  } else if (pose === 'couch' || pose === 'stool' || huddle) {
    // Subtle seated knees/shoe tips
    if (facing === 'E' || facing === 'W') {
      const dir = facing === 'E' ? 1 : -1;
      ellipse(dir * 5.2, -1.2, 4, 2.4, pal.pants, pal.ink, 0, 0.9);
    } else {
      ellipse(-4.4, -1.8, 3.2, 2.1, pal.pants, pal.ink, 0, 0.9);
      ellipse(4.4, -1.8, 3.2, 2.1, pal.pants, pal.ink, 0, 0.9);
    }
  }

  // Far-side arm for side profiles (drawn behind torso; window desk hands defer to desktop pass)
  const dirX = facing === 'E' ? 1 : facing === 'W' ? -1 : 0;

  if (dirX !== 0 && !deferWindowDeskHands) {
    // Far hand behind torso when typing/reaching
    const farX = dirX * (typing ? 11.5 : brewing ? 11 : huddle ? 9.5 : 4.5 - step * 3.2);
    const farY = torsoY + (typing ? 3.2 - tap : brewing ? 3 : 6.5);
    ellipse(farX, farY, 3.1, 2.7, pal.skin, pal.ink, 0, 1);
  }

  // Compact colony-sim torso (rounded tapered capsule coat/sweater)
  const torsoW = dirX !== 0 ? 15.2 : 19.2;
  const torsoH = 14.5;
  rect(
    -torsoW / 2, torsoY - 1, torsoW, torsoH,
    [7.5, 7.5, 4.5, 4.5],
    gradient(-torsoW / 2, torsoY + torsoH, torsoW / 2, torsoY, [pal.shade, pal.coat, light(pal.coat, 0.14)]),
    pal.ink,
    1.35
  );

  // Clothing details per agent & facing
  if (facing === 'S') {
    if (agent.agent === 'antigravity') {
      // Structured blazer V-lapel & gold orchestrator badge
      polygon([{ x: -4.6, y: torsoY }, { x: 4.6, y: torsoY }, { x: 0, y: torsoY + 6.5 }], pal.trim, pal.shade, 0.7);
      line([[0, torsoY + 6.5], [0, torsoY + 12]], pal.shade, 1.1);
      ellipse(4.4, torsoY + 5.2, 1.7, 1.7, '#ffe29c', pal.shade, 0, 0.6);
    } else if (agent.agent === 'codex') {
      // Tech hoodie zip & contrast trim
      line([[0, torsoY + 1], [0, torsoY + 12.2]], pal.trim, 1.3);
      rect(-6.5, torsoY + 8, 4.5, 3.2, 1, alpha(pal.shade, 0.55));
      rect(2, torsoY + 8, 4.5, 3.2, 1, alpha(pal.shade, 0.55));
    } else if (agent.agent === 'claude') {
      // Cozy layered sweater with rounded cream collar
      ellipse(0, torsoY + 1.5, 4.8, 2.8, pal.trim, pal.shade, 0, 0.75);
      line([[-7, torsoY + 10.5], [7, torsoY + 10.5]], alpha(pal.trim, 0.65), 1.2);
    } else {
      polygon([{ x: -3.8, y: torsoY }, { x: 3.8, y: torsoY }, { x: 0, y: torsoY + 5 }], pal.trim, pal.shade, 0.7);
      line([[0, torsoY + 5], [0, torsoY + 12]], pal.shade, 0.9);
    }
  } else if (facing === 'N') {
    // Back of outfit: collar fold / hood / back seam
    if (agent.agent === 'codex') {
      rect(-5.5, torsoY, 11, 4.2, 2.2, pal.shade, pal.ink, 0.8); // hoodie hood on back
    } else if (agent.agent === 'antigravity') {
      line([[0, torsoY + 3], [0, torsoY + 12]], alpha(pal.shade, 0.7), 1.1);
      rect(-6, torsoY - 0.5, 12, 2.5, 1.2, pal.trim);
    } else {
      line([[-6.5, torsoY + 10.5], [6.5, torsoY + 10.5]], alpha(pal.trim, 0.55), 1.1);
    }
  } else {
    // Side-profile seam & collar edge
    line([[dirX * 3.2, torsoY + 1], [dirX * 3.2, torsoY + 11.8]], alpha(pal.trim, 0.72), 1.1);
    if (agent.agent === 'codex') {
      rect(-dirX * 6.5, torsoY + 0.5, 4.2, 4.5, 1.5, pal.shade, pal.ink, 0.7);
    }
  }

  // Arms & hands (front / north / near-side)
  if (facing === 'N') {
    if (atDesk && reading) {
      // Open two-page reference book resting directly on the studio desk in front of worker
      rect(-14, torsoY - 22.5, 28, 11, 1.8, '#fff4dd', '#8f7067', 0.95);
      line([[0, torsoY - 21.5], [0, torsoY - 12.5]], '#9a7872', 0.9);
      for (const ly of [torsoY - 19.2, torsoY - 16.4, torsoY - 13.8]) {
        line([[-11.2, ly], [-2.5, ly]], '#b79c8e', 0.8);
        line([[2.5, ly], [11.2, ly]], '#b79c8e', 0.8);
      }
      for (const s of [-1, 1]) {
        const hx = s * 11.2;
        const hy = torsoY - 14.5;
        line([[s * 8.6, torsoY + 1.5], [hx, hy]], pal.coat, 4.6);
        ellipse(hx, hy, 3.2, 2.7, pal.skin, pal.ink, 0, 1);
      }
    } else if (atDesk && typing) {
      // Forearms & hands reaching forward directly onto the studio desk keyboard
      for (const s of [-1, 1]) {
        const hx = s * 10.5;
        const hy = torsoY - 16 + (s > 0 ? tap : -tap);
        line([[s * 8.6, torsoY + 1.5], [hx, hy]], pal.coat, 4.6);
        ellipse(hx, hy, 3.2, 2.7, pal.skin, pal.ink, 0, 1);
      }
    } else if (atDesk && supervising) {
      // Left hand resting on desk edge, right hand gesturing outward
      line([[-8.6, torsoY + 1.5], [-10.5, torsoY - 14.5]], pal.coat, 4.6);
      ellipse(-10.5, torsoY - 14.5, 3.2, 2.7, pal.skin, pal.ink, 0, 1);
      line([[8.6, torsoY + 1.5], [11.8, torsoY - 10 - gesture * 0.6]], pal.coat, 4.6);
      ellipse(11.8, torsoY - 10 - gesture * 0.6, 3.2, 2.7, pal.skin, pal.ink, 0, 1);
    } else if (atDesk) {
      for (const s of [-1, 1]) {
        const hx = s * 10.2;
        const hy = torsoY - 12.5;
        line([[s * 8.6, torsoY + 1.5], [hx, hy]], pal.coat, 4.6);
        ellipse(hx, hy, 3.2, 2.7, pal.skin, pal.ink, 0, 1);
      }
    } else {
      for (const s of [-1, 1]) {
        const hx = s * (asleep ? 7.6 : 9.8);
        const hy = torsoY + (asleep ? 6.8 : 5.8 + s * step * 2.2);
        ellipse(hx, hy, 3.2, 2.8, pal.skin, pal.ink, 0, 1);
      }
    }
  } else if (facing === 'S') {
    for (const s of [-1, 1]) {
      const raiseMug = drinking && s === 1 ? sip : 0;
      const hx = s * (reading ? 5.2 : 10.2);
      const hy = torsoY + (reading ? 7 : 6.2 - s * step * 2.2) - raiseMug;
      ellipse(hx, hy, 3.2, 2.8, pal.skin, pal.ink, 0, 1);
    }
    if (drinking) {
      drawMug(11, torsoY + 4.5 - sip, pal.trim, 0.82);
      drawSteam(10, torsoY - 0.5 - sip, time, 2);
    } else if (reading) {
      rect(-7.5, torsoY + 4.5, 15, 8.2, 1.5, '#fff3dc', '#9a7872', 0.9);
      line([[0, torsoY + 5.2], [0, torsoY + 11.8]], '#9a7872', 0.8);
    }
  } else if (!deferWindowDeskHands) {
    // East / West near arm + held item
    const raiseMug = drinking ? sip : 0;
    const armX = dirX * (typing ? 9.5 : brewing ? 10.5 : huddle ? 9.5 : supervising ? 9 : reading ? 7.5 : 3 + step * 3.8);
    const armY = torsoY + (typing ? 4.2 + tap : brewing ? 3.5 + gesture * 0.4 : (huddle || supervising) ? 3.2 - gesture : 6.2) - raiseMug;
    line([[dirX * 1.5, torsoY + 4.5], [armX, armY]], pal.coat, 5.2);
    ellipse(armX, armY, 3.3, 2.8, pal.skin, pal.ink, 0, 1.05);
    if (drinking) {
      drawMug(armX + dirX * 3.2, armY - 1, pal.trim, 0.78);
      drawSteam(armX + dirX * 2.5, armY - 6, time, 2);
    } else if (reading) {
      rect(armX + (dirX > 0 ? -2 : -9), armY - 4, 11, 7.5, 1.3, '#fff3dc', '#9a7872', 0.85);
    }
  }

  // Prominent readable colony-sim head (rx ~9.8, ry ~9.1)
  const hrX = dirX !== 0 ? 9.4 : 10.0;
  const hrY = 9.1;
  const northSleepTilt = facing === 'N' && asleep ? (placement.index % 2 ? 1 : -1) : 0;

  ctx.save();
  if (northSleepTilt) {
    ctx.translate(northSleepTilt * 1.6, 1.0);
    ctx.rotate(northSleepTilt * 0.24);
  }

  // Back hair halo for voluminous hair (Claude) before face
  if (agent.agent === 'claude') {
    ellipse(0, headY - 0.8, hrX + 2.4, hrY + 1.8, pal.hair, pal.ink, 0, 1.3);
  }

  // Ears
  if (dirX === 0) {
    ellipse(-hrX + 0.5, headY + 0.8, 2.3, 2.8, pal.skin, pal.ink, 0, 1);
    ellipse(hrX - 0.5, headY + 0.8, 2.3, 2.8, pal.skin, pal.ink, 0, 1);
  } else {
    ellipse(-dirX * (hrX - 2.8), headY + 1.2, 2.2, 2.7, pal.skin, pal.ink, 0, 1);
  }

  // Head base sphere
  ellipse(
    0, headY, hrX, hrY,
    facing === 'N'
      ? gradient(-hrX, headY - hrY, hrX, headY + hrY, [pal.hairHi, pal.hair, dark(pal.hair, 0.25)])
      : gradient(0, headY - hrY, 0, headY + hrY, [pal.skin, pal.skin, pal.skinShade]),
    pal.ink,
    0,
    1.4
  );

  // Directional hair styling & character-specific accessories
  if (facing === 'N') {
    // Full back hair crown with distinct per-agent silhouette
    if (agent.agent === 'claude') {
      ellipse(-5, headY + 4, 4.5, 4.2, pal.hair, pal.ink, -0.2, 1.1);
      ellipse(5, headY + 4, 4.5, 4.2, pal.hair, pal.ink, 0.2, 1.1);
      ellipse(0, headY + 4.8, 6.2, 3.8, pal.hair);
      line([[-6, headY - 4], [0, headY - 6.5], [6, headY - 4]], pal.hairHi, 1.3);
      // Signature golden clip visible on right side from behind
      ellipse(6.8, headY - 2.5, 2.2, 2.2, '#ffe2a4', pal.ink, 0, 0.7);
    } else if (agent.agent === 'codex') {
      // Layered tapered nape + glasses temple hints
      ellipse(-3, headY - 4.5, 6.5, 4.2, pal.hair);
      ellipse(4, headY - 5, 5.2, 3.8, pal.hair);
      line([[-6.5, headY - 3], [-1, headY - 6.5], [4.5, headY - 5]], pal.hairHi, 1.2);
      line([[-hrX - 0.5, headY + 0.5], [-hrX + 2.5, headY + 0.5]], pal.eye, 1.3);
      line([[hrX - 2.5, headY + 0.5], [hrX + 0.5, headY + 0.5]], pal.eye, 1.3);
    } else {
      // Sleek neat crown (Antigravity / other)
      ellipse(0, headY - 1.5, hrX - 0.3, hrY - 1, pal.hair);
      line([[-6.5, headY - 4], [0, headY - 6.8], [6, headY - 4.5]], pal.hairHi, 1.25);
    }
    if (northSleepTilt) {
      // Cozy resting side-turned cheek & closed sleeping eye peeking past the crown
      const sx = northSleepTilt;
      ellipse(sx * 6.4, headY + 1.5, 3.8, 4.3, pal.skin, pal.ink, 0, 1);
      ellipse(sx * 7.2, headY + 3.0, 1.5, 0.9, '#d876767a');
      line([[sx * 4.8, headY + 0.8], [sx * 6.4, headY + 1.7], [sx * 8.1, headY + 0.8]], pal.eye, 1.25);
    }
  } else if (facing === 'S') {
    // Front hair crown + bangs
    if (agent.agent === 'claude') {
      ellipse(-4.6, headY - 6.8, 6.2, 4.4, pal.hair, undefined, -0.22);
      ellipse(1.5, headY - 7.8, 6.4, 4.6, pal.hair);
      ellipse(6.8, headY - 5.2, 4.6, 4.2, pal.hair, undefined, 0.45);
      line([[-6.5, headY - 7.5], [-1, headY - 9.5], [4, headY - 8.5]], pal.hairHi, 1.15);
      // Warm hair pin
      ellipse(7.2, headY - 4.8, 2.3, 2.3, '#ffe2a6', pal.ink, 0, 0.7);
    } else if (agent.agent === 'codex') {
      ellipse(-2.5, headY - 6.6, 8.2, 4.4, pal.hair, undefined, -0.24);
      ellipse(5.2, headY - 6.8, 5.2, 3.8, pal.hair, undefined, 0.32);
      ellipse(-7.5, headY - 3.2, 2.8, 3.6, pal.hair, undefined, 0.4);
      line([[-6.5, headY - 7.2], [-1, headY - 9.2], [4, headY - 8.2]], pal.hairHi, 1.15);
    } else {
      ellipse(-3, headY - 6.5, 7.8, 4.2, pal.hair, undefined, -0.24);
      ellipse(5, headY - 6.6, 5.6, 4.0, pal.hair, undefined, 0.28);
      line([[-6.8, headY - 6.8], [-1, headY - 9], [4.5, headY - 8]], pal.hairHi, 1.15);
    }

    // Face features (South view)
    ellipse(-5.6, headY + 2.8, 2.1, 1.1, '#d876767a');
    ellipse(5.6, headY + 2.8, 2.1, 1.1, '#d876767a');

    const eyesClosed = asleep || (time + placement.index * 0.86) % 4.9 > 4.74;
    for (const s of [-1, 1]) {
      const ex = s * 3.6;
      if (eyesClosed) {
        line([[ex - 1.5, headY + 0.4], [ex, headY + 1.1], [ex + 1.5, headY + 0.4]], pal.eye, 1.25);
      } else {
        ellipse(ex, headY + 0.4, 1.45, 1.85, pal.eye);
        ellipse(ex + 0.4, headY - 0.3, 0.5, 0.5, '#fff6e4');
      }
    }
    ctx.beginPath();
    ctx.moveTo(-1.3, headY + 4.1);
    ctx.quadraticCurveTo(0, headY + 5.6, 1.3, headY + 4.1);
    ctx.strokeStyle = '#924c45';
    ctx.lineWidth = 1.05;
    ctx.stroke();

    if (agent.agent === 'codex') {
      rect(-7.4, headY - 2.3, 6.4, 5.1, 1.6, '#d4f5e32a', pal.eye, 1.1);
      rect(1.0, headY - 2.3, 6.4, 5.1, 1.6, '#d4f5e32a', pal.eye, 1.1);
      line([[-1, headY], [1, headY]], pal.eye, 1.05);
    }
  } else {
    // East / West 3/4 side profile
    // Hair swept toward the back (-dirX)
    ellipse(-dirX * 2.2, headY - 5.2, 8.2, 5.2, pal.hair, undefined, -dirX * 0.25);
    ellipse(-dirX * 6.5, headY - 1.2, 4.2, 6.4, pal.hair, undefined, dirX * 0.15);
    if (agent.agent === 'claude') {
      ellipse(-dirX * 6.5, headY + 3.2, 4.4, 4.4, pal.hair);
      if (dirX > 0) ellipse(-2.5, headY - 4.2, 2.1, 2.1, '#ffe2a6', pal.ink, 0, 0.7);
    }
    line([[-dirX * 6, headY - 6.5], [-dirX * 1.5, headY - 8.6], [dirX * 3, headY - 7.4]], pal.hairHi, 1.15);

    // Profile eye & warm cheek
    const eyesClosed = asleep || (time + placement.index * 0.86) % 4.9 > 4.74;
    const ex = dirX * 4.4;
    ellipse(dirX * 4.8, headY + 2.8, 1.8, 1.0, '#d876767a');
    if (eyesClosed) {
      line([[ex - 1.4, headY + 0.4], [ex, headY + 1.1], [ex + 1.4, headY + 0.4]], pal.eye, 1.25);
    } else {
      ellipse(ex, headY + 0.3, 1.4, 1.85, pal.eye);
      ellipse(ex + dirX * 0.35, headY - 0.3, 0.5, 0.5, '#fff6e4');
    }
    if (agent.agent === 'codex') {
      rect(dirX > 0 ? 1.4 : -7.6, headY - 2.3, 6.2, 5.0, 1.5, '#d4f5e32a', pal.eye, 1.1);
      line([[dirX > 0 ? 1.4 : -1.4, headY], [-dirX * 2.5, headY + 0.4]], pal.eye, 1.05);
    }
  }

  // Antigravity signature floating golden halo (visible from all 4 directions!)
  if (agent.agent === 'antigravity') {
    const haloY = headY - 12.6;
    glow(0, haloY, 12, 6, '#ffbd8670');
    ellipse(0, haloY, 7.6, 2.7, '#f1c68132', '#523b55', 0, 1.1);
    ellipse(0, haloY, 6.4, 2.0, '#0000', '#ffe6a6', 0, 1.1);
  }

  ctx.restore();
  ctx.restore();

  // Floating activity & sleep indicators (unrotated in scene space)
  const topHeadY = y + headY;
  if (asleep) {
    const floatY = Math.sin(time * 1.6 + placement.index) * 2.2;
    ctx.save();
    ctx.font = '700 10.5px system-ui, sans-serif';
    ctx.strokeStyle = '#5e425c';
    ctx.lineWidth = 2.6;
    ctx.strokeText('zZz', x + 9, topHeadY - 8 + floatY);
    ctx.fillStyle = '#fff0cd';
    ctx.fillText('zZz', x + 9, topHeadY - 8 + floatY);
    ctx.restore();
  }
  if (typing) drawCodeParticles(x, y + torsoY, time, placement.index);
  if (reading || supervising || huddle || brewing) {
    const icon = reading ? '🔎' : supervising ? '👀' : huddle ? '📋' : '☕';
    drawStatusBadge(x + 15, topHeadY - 11 + Math.sin(time * 3) * 1.4, icon);
  }

  // Synchronized scene-space hitbox & overlay anchor
  hitboxes.push({
    id: agent.id,
    x: x - 13,
    y: topHeadY - 12,
    w: 26,
    h: (y + 3) - (topHeadY - 12),
  });
  placement.anchor = {
    x,
    labelY: baseY + 5,
    speechY: topHeadY - 17,
  };
}

// ---------------------------------------------------------------------------
// Overhead Orthographic Office Cat
// ---------------------------------------------------------------------------
function drawCat(cat, now, time, reducedMotion, theme, hitboxes) {
  const p = planPoint(cat.x, cat.y);
  const curled = !cat.walking && cat.slot?.pose === 'curl';
  const gait = cat.walking ? Math.sin(time * 17) : 0;
  const reacting = now - cat.reactedAt < 1500;
  const fur = '#de955b';
  const stripe = '#93503b';
  const ink = '#422520';

  roundShadow(p.x + 1, p.y + 2, curled ? 12.5 : 13, curled ? 9 : 7.5, theme.shadow, 0.95);

  ctx.save();
  ctx.translate(p.x, p.y - Math.abs(gait) * 1.1);

  if (curled) {
    // Cozy overhead curled tabby ball
    ellipse(0, -3.5, 11, 8.2, gradient(-8, -10, 6, 4, ['#f2bc7e', fur, '#b56a4b']), ink, 0, 1.15);
    // Tail curled around front
    ctx.beginPath();
    ctx.arc(0, -2.5, 9.2, 0.35, 2.35);
    ctx.strokeStyle = stripe;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    // Tabby back stripes
    for (const sx of [-5, -1, 3]) line([[sx - 1, -8], [sx + 1, -4.5]], stripe, 1.4);
    // Tucked head with pointed ears
    const hx = 5.5;
    const hy = -5.5;
    polygon([{ x: hx - 3.5, y: hy - 2 }, { x: hx - 2.5, y: hy - 8 }, { x: hx + 0.5, y: hy - 3 }], fur, ink, 0.9);
    polygon([{ x: hx + 1.5, y: hy - 2.5 }, { x: hx + 4.5, y: hy - 7.5 }, { x: hx + 5, y: hy - 1.5 }], fur, ink, 0.9);
    ellipse(hx + 0.5, hy, 5.4, 4.6, '#e7a76e', ink, 0, 1.05);
    line([[hx - 1.5, hy + 0.2], [hx + 0.2, hy + (reacting ? -1 : 0.9)], [hx + 1.8, hy + 0.2]], '#473338', 1.05);
  } else {
    const dir = catDirection(cat);
    ctx.scale(dir, 1);
    // Swaying striped tail
    const sway = Math.sin(time * 3.5) * 3.4;
    ctx.beginPath();
    ctx.moveTo(-6, -5);
    ctx.quadraticCurveTo(-14, -4, -16, -9 + sway);
    ctx.strokeStyle = stripe;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ellipse(-16, -9 + sway, 1.4, 1.4, '#f0be86');
    // Paws
    for (const s of [-1, 1]) {
      const fx = s * 6 + gait * s * 2.5;
      ellipse(fx, -1.2 - Math.max(0, gait * s) * 2, 3.1, 1.8, stripe, ink, 0, 0.7);
    }
    // Body
    ellipse(-2, -5.5, 9.6, 5.4, gradient(-9, -10, 4, 0, ['#f2bc7e', fur, '#b56b4d']), ink, 0, 1.1);
    for (const sx of [-6, -2, 2]) line([[sx - 0.8, -8.8], [sx + 1, -5.2]], stripe, 1.35);
    // Head & ears
    const hy = -10;
    for (const ex of [2.2, 8.2]) {
      polygon([{ x: ex, y: hy - 1 }, { x: ex + 0.6, y: hy - 7.5 }, { x: ex + 4.2, y: hy - 1.5 }], fur, ink, 0.95);
      line([[ex + 1.3, hy - 4.8], [ex + 2.1, hy - 2.2]], '#f0aa91', 1.1);
    }
    ellipse(6.8, hy, 6.2, 5.0, '#e8a870', ink, 0, 1.1);
    ellipse(9.8, hy + 1.6, 3.0, 2.0, '#f5d8ad');
    ellipse(11.3, hy + 0.8, 0.9, 0.7, '#7c4440');
    line([[10.5, hy + 1.5], [14, hy + 1.0]], '#f5ddae', 0.7);
    line([[10.4, hy + 2.5], [13.8, hy + 2.9]], '#f5ddae', 0.7);
    if (reacting) {
      line([[4.6, hy], [6.4, hy - 1.1], [8, hy]], '#473338', 1.1);
    } else {
      ellipse(6.3, hy - 0.2, 1.0, 1.35, '#473338');
    }
  }
  ctx.restore();

  if (reacting) {
    const progress = reducedMotion ? 0 : (now - cat.reactedAt) / 1500;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - progress) * 2.8);
    const hy = p.y - 24 - progress * 13;
    glow(p.x, hy, 11, 11, '#ffd9cfbb');
    ctx.textAlign = 'center';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillStyle = '#d55072';
    ctx.fillText('♥', p.x, hy + 3);
    ctx.restore();
  }

  hitboxes.push({ kind: 'cat', x: p.x - 16, y: p.y - 18, w: 32, h: 24 });
}

// ---------------------------------------------------------------------------
// Active Orchestration Links & Envelopes
// ---------------------------------------------------------------------------
function drawEnvelope(x, y, tilt) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  glow(0, 0, 18, 12, '#ffe4ac8a');
  rect(-7.5, -5.2, 15, 10.4, 2.2, '#ffebc2', '#9d5e4e', 1.1);
  line([[-6.5, -3.4], [0, 1], [6.5, -3.4]], '#b67d6a', 1.1);
  ellipse(0, 0.7, 1.6, 1.4, '#d88978');
  ctx.restore();
}

export function drawLinks(links, time, packets, hitboxes) {
  for (const link of links) {
    const aOff = seatOffset(link.from);
    const aRaw = planPoint(link.from.x, link.from.y, 14);
    const a = { x: aRaw.x + aOff.x, y: aRaw.y + aOff.y };
    const b = link.to ? (() => {
      const bOff = seatOffset(link.to);
      const bRaw = planPoint(link.to.x, link.to.y, 14);
      return { x: bRaw.x + bOff.x, y: bRaw.y + bOff.y };
    })() : { x: FLOOR_W - 16, y: a.y - 12 };
    if (!packets) {
      ctx.save();
      ctx.setLineDash([4, 5]);
      line([[a.x, a.y], [b.x, b.y]], link.active ? '#fff2bea6' : '#72596966', 1.6);
      ctx.restore();
    } else if (link.active) {
      for (const offset of [0.16, 0.65]) {
        const u = (time * 0.45 + offset) % 1;
        const x = a.x + (b.x - a.x) * u;
        const y = a.y + (b.y - a.y) * u - Math.sin(u * Math.PI) * 30;
        const blocked = hitboxes.some(
          (box) => x + 8 > box.x && x - 8 < box.x + box.w && y + 6 > box.y && y - 6 < box.y + box.h
        );
        if (!blocked) drawEnvelope(x, y, Math.sin(u * Math.PI * 2) * 0.16);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Complete Y-Sorted Dynamic Foreground Scene Pass
// ---------------------------------------------------------------------------
export function drawEntities({
  theme, now, time, reducedMotion, placements, cat, links, selectedId, brewing,
}) {
  const hitboxes = [];
  drawLinks(links, time, false, hitboxes);

  const items = [
    ...FURNITURE.planters.map((fp, i) => ({
      depth: itemDepth('prop', fp),
      draw: () => drawPlanter(fp, [0.92, 0.96, 1.04][i], theme),
    })),
    { depth: itemDepth('counter', FURNITURE.counter), draw: () => drawCoffeeBar(time, brewing, theme) },
    { depth: itemDepth('couchBase', FURNITURE.couch), draw: () => drawCouchBase(theme) },
    { depth: itemDepth('couchBack', FURNITURE.couch), draw: () => drawCouchBack(theme) },
    { depth: itemDepth('stool', REST.stool), draw: () => drawStool(REST.stool, false, theme) },
    { depth: itemDepth('catBed', FURNITURE.catBed), draw: () => drawCatBed(theme) },
    { depth: itemDepth('cat', cat), draw: () => drawCat(cat, now, time, reducedMotion, theme, hitboxes) },
    { depth: itemDepth('prop', FURNITURE.sideTable), draw: () => drawSideTable(theme) },
    { depth: itemDepth('prop', FURNITURE.divider), draw: () => drawDivider(theme) },
    { depth: itemDepth('prop', FURNITURE.board), draw: () => drawHuddleBoard(theme) },
    { depth: itemDepth('huddleTable', FURNITURE.huddleTable), draw: () => drawHuddleTable(theme) },
    ...HUDDLE_SLOTS.map((slot) => ({
      depth: itemDepth('stool', slot),
      draw: () => drawStool(slot, true, theme),
    })),
    ...[FURNITURE.entryLeft, FURNITURE.entryRight].map((fp) => ({
      depth: itemDepth('prop', fp),
      draw: () => drawEntryPillar(fp, theme),
    })),
    { depth: itemDepth('southWall'), draw: () => drawSouthCutawayWall(theme) },
  ];

  DESKS.forEach((desk, index) => {
    const seated = placements.find(({ actor }) => actor.slot === desk.seat);
    items.push({
      depth: itemDepth('desk', desk),
      draw: () => drawDesk(desk, seated?.activity, time, index, theme),
    });
    if (seated && desk.facing === 'x') {
      items.push({
        depth: itemDepth('deskHands', desk),
        draw: () => drawDeskHands(seated, time),
      });
    }
    items.push({
      depth: itemDepth('chairBase', desk.seat),
      draw: () => drawChairBase(desk, theme),
    });
    items.push({
      depth: itemDepth('chairBack', desk.seat),
      draw: () => drawChairBack(desk, Boolean(seated)),
    });
  });

  for (const placement of placements) {
    items.push({
      depth: itemDepth('actor', placement.actor),
      draw: () => drawCharacter(placement, time, selectedId, theme, hitboxes),
    });
  }

  items.sort((a, b) => a.depth - b.depth);
  for (const item of items) item.draw();

  drawLinks(links, time, true, hitboxes);
  return hitboxes;
}
