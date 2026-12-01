import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  CAT_CLEARANCE, CAT_STOPS, DESKS, FURNITURE, HUDDLE_SLOTS, REST_SLOTS,
  WALK_CLEARANCE, ZONES, assignSlots, clearSegment, clearWalkStep, planRoute,
} from '../public/floor-plan.js';

const people = [...DESKS.map(({ seat }) => seat), ...REST_SLOTS, ...HUDDLE_SLOTS];
const footprint = ({ x, y }) => ({ x: x - .16, y: y - .16, w: .32, d: .32 });

function verify(origin, from, to, occupied = [], clearance = WALK_CLEARANCE) {
  const route = planRoute(origin, from, to, occupied, clearance);
  assert.ok(route?.length, from?.id + ' → ' + to.id);
  assert.deepEqual(route.at(-1), to);
  for (let i = 0; i < route.length; i++) {
    assert.ok(clearWalkStep(i ? route[i - 1] : origin, route[i], clearance, occupied, from, to),
      from?.id + ' → ' + to.id + ' crosses an obstacle at step ' + i);
  }
  return route;
}

test('every desk, lounge and huddle seat remains reachable around occupied seats', () => {
  for (const from of people) {
    for (const to of people) {
      if (from === to) continue;
      const occupied = people.filter((slot) => slot !== from && slot !== to).map(footprint);
      verify(from, from, to);
      verify(from, from, to, occupied);
    }
  }
});

test('central entrance stays open and paths cannot cut through furniture', () => {
  const { x, y, w, d } = ZONES.entry;
  const entry = { x: x + w / 2, y: y + d - .2 };
  assert.ok(clearSegment(entry, { x: entry.x, y: 1 }, WALK_CLEARANCE));
  for (const to of people) verify(entry, null, to);

  for (const { x, y, w, d } of [FURNITURE.couch, FURNITURE.divider, FURNITURE.huddleTable]) {
    assert.equal(clearSegment({ x: x + w / 2, y: y - .3 },
      { x: x + w / 2, y: y + d + .3 }, WALK_CLEARANCE), false);
  }
});

test('a reversal uses the current position, including during the seat approach', () => {
  const from = DESKS[1].seat;
  const to = REST_SLOTS[1];
  const outbound = verify(from, from, to);
  const midway = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const walking = midway(outbound[0], outbound[1]);
  const reversal = verify(walking, null, from);
  assert.deepEqual(planRoute(walking, null, from), reversal);
  assert.ok(!reversal.includes(to));
  const docking = midway(to.access, to);
  assert.deepEqual(verify(docking, to, from)[0], to.access);
});

test('contending requests keep reservations and fill unique fallback seats', () => {
  const requests = people.slice(0, 6).map(({ id }) => ({ id, choices: REST_SLOTS }));
  const booked = assignSlots(requests);
  assert.deepEqual([...booked.values()], REST_SLOTS);
  const repeat = assignSlots([...requests].reverse().map((request) => ({
    ...request, current: booked.get(request.id),
  })));
  for (const { id } of requests) assert.equal(repeat.get(id), booked.get(id));

  const shared = HUDDLE_SLOTS[0];
  const first = assignSlots([{ id: 'a', choices: HUDDLE_SLOTS, current: shared },
    { id: 'b', choices: HUDDLE_SLOTS }]);
  assert.equal(first.get('a'), shared);
  assert.equal(first.get('b'), HUDDLE_SLOTS[1]);
  assert.equal(planRoute(REST_SLOTS[0], null, shared, [footprint(shared)]), null);
});

test('a walker can leave the clearance of a person who just stopped nearby', () => {
  const occupant = footprint({ x: 4.5, y: 6 });
  const overlap = { x: 4.48, y: 5.85 };
  const toward = { x: 4.50, y: 6.36 };
  const away = { x: 4.45, y: 5.50 };
  assert.ok(!clearSegment(overlap, toward, WALK_CLEARANCE, [occupant]));
  assert.ok(clearSegment(overlap, away, WALK_CLEARANCE, [occupant]));
  verify(overlap, null, DESKS[0].seat, [occupant]);
});

test('cat can reach each stop with every human position occupied', () => {
  const occupied = people.map(footprint);
  for (const from of CAT_STOPS) {
    for (const to of CAT_STOPS) {
      if (from !== to) verify(from, from, to, occupied, CAT_CLEARANCE);
    }
  }
});
