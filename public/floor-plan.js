export const FLOOR_SIZE = 8.4;
const rect = (x, y, w, d) => ({ x, y, w, d });
const point = (x, y) => ({ x, y });
const center = ({ x, y, w, d }) => point(x + w / 2, y + d / 2);
const centered = (x, y, w, d = w) => rect(x - w / 2, y - d / 2, w, d);
const slot = (id, x, y, pose, obstacle, access) => ({ id, x, y, pose, obstacle, access });

function workstation(id, x, y, facing = 'y') {
  const local = (u, v) => facing === 'y' ? point(x + u, y + v) : point(x + v, y + u);
  const a = local(-.63, -.41);
  const seat = local(0, .94);
  const approach = local(0, 1.38);
  return {
    x, y, facing,
    top: facing === 'y' ? rect(a.x, a.y, 1.29, .83) : rect(a.x, a.y, .83, 1.29),
    chair: centered(seat.x, seat.y, .43),
    seat: slot(id, seat.x, seat.y, 'chair', id, approach),
  };
}

export const DESKS = [
  workstation('desk-1', 1.03, 1.16), workstation('desk-5', 6.28, 1.15, 'x'),
  workstation('desk-3', 1.03, 3.22), workstation('desk-2', 2.68, 1.16),
  workstation('desk-6', 6.28, 3.09, 'x'), workstation('desk-4', 2.68, 3.22),
];

export const ZONES = {
  studio: rect(.23, .46, 3.25, 4.18),
  windowDesks: rect(5.53, .44, 2.51, 3.55),
  passage: rect(3.65, .24, 1.72, 8.16),
  entry: rect(3.65, 7.48, 1.72, .92),
  huddle: rect(5.58, 4.55, 2.59, 2.60),
  kitchenette: rect(.20, 5.10, 1.44, 1.68),
  lounge: rect(.23, 6.00, 3.23, 2.20),
};

export const FURNITURE = {
  counter: rect(.20, 5.31, 1.04, 1.46),
  couch: rect(1.28, 6.77, 2.03, .91),
  stool: centered(3.12, 5.56, .51),
  sideTable: centered(.58, 7.20, .52),
  catBed: centered(.96, 7.87, .66, .50),
  huddleTable: rect(6.45, 5.34, 1.08, 1.38),
  board: rect(6.01, 4.46, 1.86, .25),
  divider: rect(5.56, 4.11, 2.51, .16),
  entryLeft: rect(3.45, 8.03, .20, .35),
  entryRight: rect(5.37, 8.03, .20, .35),
  planters: [centered(3.46, .44, .48), centered(7.84, .65, .56), centered(7.77, 7.71, .65)],
};

const stool = center(FURNITURE.stool);
const bed = center(FURNITURE.catBed);
const sofaSeat = (id, offset) => {
  const x = FURNITURE.couch.x + offset;
  const y = FURNITURE.couch.y;
  return slot(id, x, y + .26, 'couch', 'couch', point(x, y - .47));
};

export const REST = {
  brew: slot('brew', 1.62, 5.70, 'brew'),
  sofaLeft: sofaSeat('sofa-1', .50),
  sofaRight: sofaSeat('sofa-2', 1.43),
  coffee: slot('coffee', .60, 4.96, 'coffee'),
  stool: slot('stool', stool.x, stool.y, 'stool', 'stool', point(stool.x + .54, stool.y)),
  lounge: slot('lounge', 2.37, 5.24, 'coffee'),
};
export const REST_SLOTS = Object.values(REST);

export const HUDDLE_SLOTS = [
  slot('huddle-1', 6.01, 5.88, 'huddle', 'huddle-1', point(5.53, 5.88)),
  slot('huddle-2', 7.95, 6.12, 'huddle', 'huddle-2', point(7.95, 6.63)),
];

export const CAT_STOPS = [
  slot('cat-bed', bed.x, bed.y, 'curl', 'catBed', point(bed.x + .46, bed.y)),
  slot('cat-lounge', 2.94, 7.98, 'pause'),
  slot('cat-entry', 4.90, 7.43, 'pause'),
  slot('cat-plant', 7.08, 7.71, 'curl'),
  slot('cat-passage', 4.70, 5.14, 'pause'),
  slot('cat-kitchen', 1.78, 6.21, 'pause'),
];

export const OBSTACLES = [
  ...Object.entries(FURNITURE).filter(([name]) => name !== 'planters')
    .map(([id, footprint]) => ({ ...footprint, id })),
  ...FURNITURE.planters,
  ...DESKS.flatMap(({ top, chair, seat }) => [top, { ...chair, id: seat.id }]),
  ...HUDDLE_SLOTS.map(({ x, y, id }) => ({ ...centered(x, y, .46), id })),
];

const GRID = .2;
const GRID_SIZE = Math.round(FLOOR_SIZE / GRID);
const CELL_COUNT = GRID_SIZE ** 2;
export const WALK_CLEARANCE = .15;
export const CAT_CLEARANCE = .085;
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
const distance = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

// Clip the segment against the expanded rectangular footprint.
function hits(a, b, box, clearance) {
  let enter = 0;
  let leave = 1;
  for (const [axis, size] of [['x', 'w'], ['y', 'd']]) {
    const low = box[axis] - clearance;
    const high = box[axis] + box[size] + clearance;
    const delta = b[axis] - a[axis];
    if (Math.abs(delta) < 1e-9) {
      if (a[axis] < low || a[axis] > high) return false;
      continue;
    }
    const t1 = (low - a[axis]) / delta;
    const t2 = (high - a[axis]) / delta;
    enter = Math.max(enter, Math.min(t1, t2));
    leave = Math.min(leave, Math.max(t1, t2));
    if (enter > leave) return false;
  }
  return true;
}

export function onApproach(point, slot) {
  if (!slot?.access) return false;
  const { access } = slot;
  const length = Math.sqrt(distance(slot, access));
  return Math.sqrt(distance(point, slot)) + Math.sqrt(distance(point, access)) <= length + 1e-6;
}

function blocksWalker(a, b, occupant, clearance) {
  if (!hits(a, b, occupant, clearance)) return false;
  if (!hits(a, a, occupant, clearance) || near(a, b)) return true;
  // Two walkers can briefly cross. If one stops there, the other must be able to move away.
  const at = center(occupant);
  return (a.x - at.x) * (b.x - a.x) + (a.y - at.y) * (b.y - a.y) < 0;
}

export function clearSegment(a, b, clearance, occupied = [], except) {
  const inside = ({ x, y }) => Math.min(x, y, FLOOR_SIZE - x, FLOOR_SIZE - y) >= clearance;
  return inside(a) && inside(b) &&
    !OBSTACLES.some((item) => (!except || item.id !== except) && hits(a, b, item, clearance)) &&
    !occupied.some((item) => blocksWalker(a, b, item, clearance));
}

export function clearWalkStep(a, b, clearance, occupied, from, to) {
  const approach = [from, to].find((slot) => onApproach(a, slot) && onApproach(b, slot));
  return clearSegment(a, b, clearance, occupied, approach?.obstacle);
}

function cellPoint(index) {
  return point((index % GRID_SIZE + .5) * GRID, (Math.floor(index / GRID_SIZE) + .5) * GRID);
}

function adjacent(index) {
  const x = index % GRID_SIZE;
  const y = Math.floor(index / GRID_SIZE);
  return [
    x + 1 < GRID_SIZE ? index + 1 : -1,
    y + 1 < GRID_SIZE ? index + GRID_SIZE : -1,
    x > 0 ? index - 1 : -1,
    y > 0 ? index - GRID_SIZE : -1,
  ];
}

function accessCells(p, clear) {
  const x = Math.floor(p.x / GRID), y = Math.floor(p.y / GRID);
  const result = [];
  for (let row = Math.max(0, y - 2); row <= Math.min(GRID_SIZE - 1, y + 2); row++) {
    for (let col = Math.max(0, x - 2); col <= Math.min(GRID_SIZE - 1, x + 2); col++) {
      const i = row * GRID_SIZE + col;
      if (clear(p, cellPoint(i))) result.push(i);
    }
  }
  return result.sort((a, b) => distance(p, cellPoint(a)) - distance(p, cellPoint(b)));
}

function findWalk(start, end, clear) {
  if (clear(start, end)) return [end];
  const queue = accessCells(start, clear);
  const exits = new Set(accessCells(end, clear));
  const parents = new Int16Array(CELL_COUNT).fill(-2);
  for (const index of queue) parents[index] = -1;
  for (let i = 0; i < queue.length && exits.size; i++) {
    const index = queue[i];
    if (exits.has(index)) {
      const points = [end];
      for (let cell = index; cell !== -1; cell = parents[cell]) points.push(cellPoint(cell));
      points.reverse();
      // Keep the same free space while removing the visible grid stair-step.
      const walk = [];
      let at = start;
      for (let j = 0; j < points.length;) {
        let next = points.length - 1;
        while (next > j && !clear(at, points[next])) next--;
        at = points[next];
        walk.push(at);
        j = next + 1;
      }
      return walk;
    }
    for (const next of adjacent(index)) {
      if (next < 0 || parents[next] !== -2 || !clear(cellPoint(index), cellPoint(next))) continue;
      parents[next] = index;
      queue.push(next);
    }
  }
  return null;
}

export function planRoute(position, from, to, occupied = [], clearance = WALK_CLEARANCE) {
  const exit = onApproach(position, from) ? from.access : position;
  const entry = to.access || to;
  if (!clearSegment(to, to, clearance, occupied, to.obstacle) ||
      (!near(position, exit) && !clearWalkStep(position, exit, clearance, occupied, from)) ||
      !clearWalkStep(entry, to, clearance, occupied, to)) return null;
  const walk = findWalk(exit, entry, (a, b) => clearSegment(a, b, clearance, occupied));
  if (!walk) return null;
  return [exit, ...walk, to].filter((p, i, points) => !near(p, i ? points[i - 1] : position));
}

// Existing eligible reservations win. New requests use stable caller order and preferences.
export function assignSlots(requests) {
  const claimed = new Set();
  const assigned = new Map();
  for (const { id, current, choices } of requests) {
    if (!choices.includes(current) || claimed.has(current)) continue;
    claimed.add(current);
    assigned.set(id, current);
  }
  for (const { id, choices } of requests) {
    if (assigned.has(id)) continue;
    const choice = choices.find((slot) => !claimed.has(slot));
    if (!choice) continue;
    claimed.add(choice);
    assigned.set(id, choice);
  }
  return assigned;
}
