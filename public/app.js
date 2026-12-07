import {
  DESKS, REST, REST_SLOTS, HUDDLE_SLOTS, CAT_STOPS,
  WALK_CLEARANCE, CAT_CLEARANCE, assignSlots, clearWalkStep, onApproach, planRoute,
} from './floor-plan.js';
import {
  THEMES, palette, fitView, hitTestPoint, layoutLabels,
  facingFrom, restFacing, useContext, drawRoom, drawRain, drawEntities,
} from './scene.js';
import { createTimeline } from './timeline.js';

const canvas = document.getElementById('office');
const stage = canvas.parentElement;
const labels = document.getElementById('scene-labels');
const speechFallback = document.getElementById('stage-speech-fallback') || (() => {
  const el = document.createElement('div');
  el.id = 'stage-speech-fallback';
  el.className = 'stage-speech-fallback';
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<strong class="fallback-speaker"></strong><span class="fallback-text"></span>';
  labels.appendChild(el);
  return el;
})();
const speechFallbackSpeaker = speechFallback.querySelector('.fallback-speaker');
const speechFallbackText = speechFallback.querySelector('.fallback-text');
const sceneContext = canvas.getContext('2d', { alpha: false });
const roomLayer = document.createElement('canvas');
const roomContext = roomLayer.getContext('2d', { alpha: false });

const livePill = document.getElementById('live-pill');
const clockEl = document.getElementById('clock');
const rosterEl = document.getElementById('roster');
const agentCountEl = document.getElementById('agent-count');
const inspectorEl = document.getElementById('inspector-body');
const timelineList = document.getElementById('timeline-list');
const timelineEmpty = document.getElementById('timeline-empty');
const timelineContext = document.getElementById('timeline-context');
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
const coarsePointer = matchMedia('(pointer: coarse)');

const AGENT_NAMES = { antigravity: 'Antigravity', codex: 'Codex', claude: 'Claude' };
const STATUS_NAMES = {
  working: '작업 중', done: '작업 마침', idle: '대기 중', waiting: '응답 대기', blocked: '응답 대기',
};
const TIMELINE_LABELS = {
  assigned: '작업 배정', started: '작업 시작', waiting: '응답 대기', approval: '승인 대기',
  completed: '작업 완료', failed: '작업 실패', stopped: '작업 중단', turnEnded: '응답 종료',
};
const liveTimeline = createTimeline();
const demoTimeline = createTimeline();
const timelineRows = new Map();

let state = { orcaConnected: false, agents: [], runs: [], activeLinks: [] };
let themeIndex = 0;
let demoMode = false;
let privacyMode = false;
let selectedId = null;
let currentRoom = 0;
let sceneRoom = '';
let demoStartedAt = 0;
let demoPhase = -1;
let demoCycle = -1;
let roomCount = 1;
let placements = [];
let links = [];
let hitboxes = [];
let cssWidth = 0;
let cssHeight = 0;
let view = null;
let roomDirty = true;
let lastFrame = 0;
const actors = new Map();
const cat = { ...walker(CAT_STOPS[0]), direction: -1, facing: 'W', nextStop: 1, restUntil: 3000, reactedAt: -Infinity };

function agentName(agent) {
  const type = agent.agent || 'unknown';
  return Object.hasOwn(AGENT_NAMES, type) ? AGENT_NAMES[type] : type.charAt(0).toUpperCase() + type.slice(1);
}

function petCat() {
  cat.reactedAt = performance.now();
  cat.restUntil = Math.max(cat.restUntil, cat.reactedAt + 1500);
  setText(catResponse, catResponse.textContent === '고양이가 골골거려요.' ? '고양이가 눈을 감고 하트를 보냈어요.' : '고양이가 골골거려요.');
}

function walker(slot) {
  return { x: slot.x, y: slot.y, slot, goal: slot, direction: -1, facing: restFacing(slot), walking: false };
}

function stationaryObstacles(actor, crowd) {
  return crowd.filter((other) => other !== actor && !other.walking).map((other) => {
    const radius = other === cat ? 0.10 : 0.16;
    return { x: other.x - radius, y: other.y - radius, w: radius * 2, d: radius * 2 };
  });
}

function settle(actor, slot) {
  Object.assign(actor, {
    x: slot.x,
    y: slot.y,
    slot,
    route: null,
    departure: null,
    walking: false,
    facing: restFacing(slot),
  });
}

function stepWalker(actor, now, delta, crowd, speed, clearance) {
  const { goal } = actor;
  if (actor.slot === goal) return;
  if (reducedMotion.matches) {
    settle(actor, goal);
    return;
  }
  const obstacles = stationaryObstacles(actor, crowd);
  if (!actor.route || actor.routeGoal !== goal) {
    if (actor.routeGoal === goal && now < actor.retryAt) return;
    actor.departure = [actor.slot, actor.routeGoal, actor.departure].find((slot) => onApproach(actor, slot));
    actor.route = planRoute(actor, actor.departure, goal, obstacles, clearance);
    actor.routeGoal = goal;
    actor.walking = Boolean(actor.route?.length);
    if (!actor.route) {
      actor.retryAt = now + 280;
      return;
    }
    if (!actor.route.length) {
      settle(actor, goal);
      return;
    }
    actor.slot = null;
    actor.retryAt = 0;
  }

  let distanceLeft = delta * speed;
  while (distanceLeft > 0 && actor.route.length) {
    const point = actor.route[0];
    const dx = point.x - actor.x;
    const dy = point.y - actor.y;
    const distance = Math.hypot(dx, dy);
    const ratio = distance <= distanceLeft ? 1 : distanceLeft / distance;
    const next = ratio === 1 ? point : { x: actor.x + dx * ratio, y: actor.y + dy * ratio };
    if (!clearWalkStep(actor, next, clearance, obstacles, actor.departure, goal)) {
      actor.route = null;
      actor.walking = false;
      actor.retryAt = now + 120;
      return;
    }
    actor.x = next.x;
    actor.y = next.y;
    if (distance > 1e-4) {
      actor.facing = facingFrom(dx, dy, actor.facing);
      if (Math.abs(dx) > 0.01) actor.direction = Math.sign(dx);
    }
    if (ratio === 1) actor.route.shift();
    distanceLeft -= distance;
  }
  if (!actor.route.length) settle(actor, goal);
}

function stepCat(now, delta, crowd) {
  if (reducedMotion.matches) {
    if (cat.slot !== CAT_STOPS[0] || cat.goal !== CAT_STOPS[0]) {
      settle(cat, CAT_STOPS[0]);
      cat.goal = cat.slot;
      cat.nextStop = 1;
      cat.restUntil = now + 3000;
    }
    return;
  }
  if (cat.slot === cat.goal && now >= cat.restUntil) {
    cat.goal = CAT_STOPS[cat.nextStop];
    cat.nextStop = (cat.nextStop + 1) % CAT_STOPS.length;
  }
  if (cat.slot !== cat.goal) {
    stepWalker(cat, now, delta, crowd, 1.25, CAT_CLEARANCE);
    if (cat.slot === cat.goal) {
      cat.restUntil = Math.max(cat.restUntil, now + (cat.slot.pose === 'curl' ? 5100 : 900));
    }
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
  view = fitView(cssWidth, cssHeight);
  return true;
}

function render(now, delta) {
  if (!syncCanvasSize()) return;
  const time = reducedMotion.matches ? 0 : now / 1000;
  const theme = THEMES[themeIndex];
  const scaleX = canvas.width / cssWidth;
  const scaleY = canvas.height / cssHeight;

  if (roomDirty) {
    useContext(roomContext);
    roomContext.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    roomContext.translate(view.ox, view.oy);
    roomContext.scale(view.k, view.k);
    drawRoom(theme, view);
    roomDirty = false;
  }

  useContext(sceneContext);
  sceneContext.setTransform(1, 0, 0, 1, 0, 0);
  sceneContext.drawImage(roomLayer, 0, 0);
  sceneContext.setTransform(scaleX, 0, 0, scaleY, 0, 0);
  sceneContext.translate(view.ox, view.oy);
  sceneContext.scale(view.k, view.k);
  sceneContext.lineJoin = sceneContext.lineCap = 'round';

  if (theme.id === 'rain') drawRain(time);

  const people = placements.map(({ actor }) => actor);
  const crowd = [...people, cat];
  for (const actor of people) stepWalker(actor, now, delta, crowd, 2.5, WALK_CLEARANCE);
  stepCat(now, delta, crowd);
  const brewing = people.some(({ slot }) => slot?.pose === 'brew');

  hitboxes = drawEntities({
    theme,
    now,
    time,
    reducedMotion: reducedMotion.matches,
    placements,
    cat,
    links,
    selectedId,
    brewing,
  });

  placeLabels();
}

function frame(now) {
  // Cap to roughly 60 fps on high refresh rate displays without accumulating drift.
  if (now - lastFrame >= 1000 / 63) {
    const delta = Math.min(0.075, (now - lastFrame) / 1000);
    lastFrame = now;
    if (demoMode && refreshDemo(now)) syncUi();
    render(now, delta);
  }
  requestAnimationFrame(frame);
}

const DEMO_AGENTS = [
  { id: 'demo-1', agent: 'antigravity', role: 'orchestrator', status: 'working', activity: 'supervise', title: '두 워커의 진행을 보고 있어요.' },
  { id: 'demo-2', agent: 'codex', role: 'worker', status: 'working', title: '일정 화면 코드를 작성하고 테스트 중이에요.' },
  { id: 'demo-3', agent: 'claude', role: 'worker', status: 'working', title: '참고 문서를 열람하고 조사하고 있어요.' },
  { id: 'demo-4', agent: 'codex', role: 'agent', status: 'done', title: '리뷰를 마치고 커피를 내려요.', place: REST.brew },
  { id: 'demo-5', agent: 'claude', role: 'agent', status: 'idle', title: '다음 작업을 기다리고 있어요.', place: REST.stool },
  { id: 'demo-6', agent: 'codex', role: 'agent', status: 'idle', title: '라운지에서 잠깐 쉬어요.', place: REST.sofaRight },
].map((agent) => ({ ...agent, repo: '데모 오피스', workspace: 'demo' }));

const DEMO_EVENTS = [
  [650, 3, { title: '커피를 들고 소파로 가요.', place: REST.sofaLeft }],
  [1300, 0, { title: '회의 공간에서 조사 내용을 함께 볼 준비를 해요.', place: HUDDLE_SLOTS[0] }],
  [2120, 2, { title: '회의 공간으로 이동해 조사 내용을 공유해요.', place: HUDDLE_SLOTS[1] }],
  [4200, 1, { status: 'done', title: '테스트를 마치고 커피를 마시러 가요.', place: REST.brew }],
  [5300, 1, { status: 'working', title: '추가 테스트를 위해 책상으로 돌아가요.', place: null }],
  [11300, 0, { title: '공유를 마치고 자리에서 팀 진행을 확인해요.', place: null }],
  [12200, 2, { title: '공유한 내용을 자리에서 정리하고 있어요.', place: null }],
  [16200, 1, { status: 'done', title: '추가 테스트를 마치고 커피를 내려요.', place: REST.brew }],
];
const DEMO_LINKS = ['demo-2', 'demo-3'].map((to) => ({ from: 'demo-1', to, active: true }));
const DEMO_RUNS = [{ id: 'demo-run', objective: '팀 일정 화면 만들기' }];

const rosterButtons = new Map();
let speechDirty = true;
let inspectorKey = '';
let runsKey = '';

function refreshDemo(now) {
  const elapsed = Math.max(0, now - demoStartedAt);
  const cycle = Math.floor(elapsed / 23500);
  const phase = DEMO_EVENTS.findLastIndex(([at]) => elapsed % 23500 >= at);
  if (cycle === demoCycle && phase === demoPhase) return false;
  if (cycle !== demoCycle) demoTimeline.rebaseline();
  demoCycle = cycle;
  demoPhase = phase;
  if (!privacyMode) observeDemo();
  return true;
}

function observeDemo() {
  demoTimeline.observe({
    orcaConnected: true,
    fetchedAt: Date.now(),
    agents: effectiveAgents().map(({ id, agent, status }) => ({ id, agent, agentState: status })),
  });
}

function effectiveAgents() {
  if (!demoMode) return state.agents.filter((agent) => agent.id);
  const agents = [...DEMO_AGENTS];
  for (let i = 0; i <= demoPhase; i++) {
    const [, agentIndex, update] = DEMO_EVENTS[i];
    agents[agentIndex] = { ...agents[agentIndex], ...update };
  }
  return agents;
}

function effectiveLinks() {
  return demoMode ? DEMO_LINKS : state.activeLinks;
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
  return { ...walker(target), name, speech };
}

function syncScene(agents) {
  const roomKey = (demoMode ? 'demo' : 'live') + currentRoom;
  const stageLinks = effectiveLinks();
  const workingIds = new Set(agents.filter((agent) => agent.status === 'working').map((agent) => agent.id));
  const supervising = new Set(stageLinks.filter((link) => link.active && workingIds.has(link.to)).map((link) => link.from));
  const first = currentRoom * DESKS.length;
  const onStage = agents.slice(first, first + DESKS.length);
  const present = new Set(onStage.map((agent) => agent.id));
  for (const [id, actor] of actors) {
    if (roomKey === sceneRoom && present.has(id)) continue;
    actor.name.remove();
    actor.speech.remove();
    actors.delete(id);
  }
  sceneRoom = roomKey;
  const desks = assignSlots(onStage.map(({ id }) => ({
    id, current: actors.get(id)?.desk, choices: DESKS,
  })));
  const requests = onStage.map((agent) => {
    const desk = desks.get(agent.id);
    const index = DESKS.indexOf(desk);
    const deskSlot = desk.seat;
    const working = agent.status === 'working';
    const rest = [...REST_SLOTS.slice(index), ...REST_SLOTS.slice(0, index)];
    const preferred = agent.place || (working ? deskSlot : null);
    const fallback = working ? [...HUDDLE_SLOTS, deskSlot] : rest;
    const choices = preferred === deskSlot ? [deskSlot] : preferred ? [preferred, ...fallback] : rest;
    const actor = actors.get(agent.id);
    const current = actor?.preferred === preferred ? actor.goal : null;
    return { id: agent.id, agent, desk, index, choices, current, preferred };
  });
  const destinations = assignSlots(requests);

  placements = requests.map(({ agent, index, desk, preferred }) => {
    const target = destinations.get(agent.id);
    const working = agent.status === 'working';
    const activity = working ? workActivity(agent, supervising.has(agent.id)) : null;
    let actor = actors.get(agent.id);
    if (!actor) {
      actor = createActor(agent, target);
      actors.set(agent.id, actor);
      labels.append(actor.name, actor.speech);
    }
    Object.assign(actor, { goal: target, preferred, desk });
    const selected = agent.id === selectedId;
    const label = agentLabel(agent);
    setText(actor.name, label);
    actor.name.setAttribute('aria-pressed', String(selected));
    actor.name.setAttribute('aria-label', label + ' 작업 기록');
    actor.name.style.setProperty('--agent-color', palette(agent).trim);
    setText(actor.speech.firstElementChild, privacyMode ? '' : shortMessage(agent));
    actor.speech.classList.toggle('selected', selected);
    return { agent, index, actor, activity, selected, wantsBubble: !privacyMode && (working || selected) };
  });

  const positions = new Map(placements.map(({ agent, actor }) => [agent.id, actor]));
  links = stageLinks
    .filter((link) => positions.has(link.from) && (positions.has(link.to) || link.active))
    .map((link) => ({ from: positions.get(link.from), to: positions.get(link.to), active: link.active }));
  speechDirty = true;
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
  if (!view) return;
  if (speechDirty) measureLabels();
  const entries = placements.map(({ agent, actor, anchor, selected, wantsBubble }) => ({
    id: agent.id,
    selected,
    working: agent.status === 'working',
    wantsBubble,
    anchor,
    nameSize: actor.nameSize || { w: 0, h: 0 },
    speechSize: actor.speechSize || { w: 0, h: 0 },
  }));
  const { results, fallback } = layoutLabels({
    entries,
    hitboxes,
    view,
    cssWidth,
    cssHeight,
  });

  for (const { agent, actor } of placements) {
    const placed = results.get(agent.id);
    const namePos = placed?.name || null;
    const nameVis = namePos ? 'visible' : 'hidden';
    if (actor.name.style.visibility !== nameVis) actor.name.style.visibility = nameVis;
    if (namePos) positionLabel(actor.name, namePos);

    const speechPos = placed?.speech || null;
    const speechVis = speechPos ? 'visible' : 'hidden';
    if (actor.speech.style.visibility !== speechVis) actor.speech.style.visibility = speechVis;
    if (speechPos) {
      positionLabel(actor.speech, speechPos);
      if (actor.speech.dataset.tail !== speechPos.tail) actor.speech.dataset.tail = speechPos.tail;
      const tail = speechPos.tailPos + 'px';
      if (actor.speech.style.getPropertyValue('--tail') !== tail) actor.speech.style.setProperty('--tail', tail);
    }
  }

  const fallbackTarget = !privacyMode && fallback
    ? placements.find(({ agent, wantsBubble }) => agent.id === fallback.id && wantsBubble)
    : null;
  if (fallbackTarget) {
    speechFallback.hidden = false;
    speechFallbackSpeaker.style.setProperty('--agent-color', palette(fallbackTarget.agent).trim);
    setText(speechFallbackSpeaker, agentLabel(fallbackTarget.agent));
    setText(speechFallbackText, shortMessage(fallbackTarget.agent));
  } else {
    speechFallback.hidden = true;
    setText(speechFallbackSpeaker, '');
    setText(speechFallbackText, '');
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

const timelineDateFormat = new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'medium',
});

function renderTimeline(agents) {
  const entries = privacyMode ? [] : (demoMode ? demoTimeline : liveTimeline).entries;
  const currentAgents = new Set(agents.map((agent) => agent.id));
  const visibleKeys = new Set(entries.map((entry) => entry.key));
  setText(timelineContext, demoMode ? '데모 · KST' : 'KST');
  timelineList.hidden = entries.length === 0;
  timelineEmpty.hidden = entries.length > 0;
  setText(timelineEmpty, privacyMode ? '🔒 작업 타임라인 숨김' :
    demoMode ? '데모가 진행되면 작업 변화가 표시돼요.' :
    state.orcaConnected ? '이 페이지에서 관찰한 작업 변화가 표시돼요.' :
    'Orca에 연결되면 작업 변화를 관찰해요.');

  for (const [key, { element }] of timelineRows) {
    if (visibleKeys.has(key)) continue;
    element.remove();
    timelineRows.delete(key);
  }
  entries.forEach((entry, index) => {
    let row = timelineRows.get(entry.key);
    if (!row) {
      row = { element: document.createElement('li'), agentId: null };
      timelineRows.set(entry.key, row);
    }
    const available = (demoMode || state.orcaConnected) && currentAgents.has(entry.agentId);
    let item = row.element.firstElementChild;
    if (!item || (item.tagName === 'BUTTON') !== available || row.agentId !== entry.agentId) {
      item = document.createElement(available ? 'button' : 'div');
      item.className = 'timeline-item';
      item.innerHTML = '<span class="timeline-description"></span><time></time>';
      const time = item.lastElementChild;
      time.dateTime = new Date(entry.at).toISOString();
      time.textContent = clockFormat.format(entry.at);
      time.title = timelineDateFormat.format(entry.at) + ' KST';
      item.firstElementChild.textContent = agentName(entry) + ' · ' + TIMELINE_LABELS[entry.kind];
      if (available) {
        item.type = 'button';
        item.addEventListener('click', () => selectAgent(entry.agentId));
      } else {
        item.insertAdjacentHTML('beforeend', '<span class="timeline-unavailable">선택할 수 없음</span>');
      }
      row.agentId = entry.agentId;
      row.element.replaceChildren(item);
    }
    if (available) item.setAttribute('aria-pressed', String(entry.agentId === selectedId));
    if (timelineList.children[index] !== row.element) {
      timelineList.insertBefore(row.element, timelineList.children[index] || null);
    }
  });
}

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

  const liveCount = state.agents.filter((agent) => agent.id && agent.status === 'working').length;
  livePill.classList.toggle('live', state.orcaConnected);
  livePill.classList.toggle('offline', !state.orcaConnected);
  setText(livePill, demoMode ? '데모 · 작업 ' + agents.filter((agent) => agent.status === 'working').length :
    state.orcaConnected ? '연결됨 · 작업 ' + liveCount : '연결 끊김');
  setText(agentCountEl, String(agents.length));
  syncRoster(agents);
  renderInspector(selected);
  renderTimeline(agents);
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
  if (!privacyMode) liveTimeline.observe(state);
  syncUi();
  setTimeout(fetchState, 3000);
}

function hitTest(event) {
  if (!view) return null;
  return hitTestPoint({
    clientX: event.clientX,
    clientY: event.clientY,
    bounds: canvas.getBoundingClientRect(),
    view,
    hitboxes,
    coarse: coarsePointer.matches || event.pointerType === 'touch',
  });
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
  if (privacyMode) {
    liveTimeline.clear();
    demoTimeline.clear();
  } else {
    liveTimeline.observe(state);
    if (demoMode) observeDemo();
  }
  btnPrivacy.setAttribute('aria-pressed', String(privacyMode));
  syncUi();
});
btnDemo.addEventListener('click', () => {
  demoMode = !demoMode;
  demoTimeline.clear();
  timelineRows.clear();
  timelineList.replaceChildren();
  if (demoMode) {
    demoStartedAt = performance.now();
    demoCycle = -1;
    refreshDemo(demoStartedAt);
  }
  btnDemo.setAttribute('aria-pressed', String(demoMode));
  syncUi();
});
roomPrev.addEventListener('click', () => changeRoom(-1));
roomNext.addEventListener('click', () => changeRoom(1));
new ResizeObserver(([entry]) => {
  cssWidth = entry.contentRect.width;
  cssHeight = entry.contentRect.height;
  roomDirty = true;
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
