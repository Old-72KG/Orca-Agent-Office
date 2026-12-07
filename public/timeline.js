export const TIMELINE_LIMIT = 24;

const agentStates = new Map([
  ['working', 'working'],
  ['waiting', 'waiting'],
  ['blocked', 'waiting'],
  ['done', 'done'],
  ['idle', 'idle'],
]);

export function createTimeline() {
  let agents = null;
  let workers = null;
  let lastPoll = null;
  let history = [];
  let serial = 0;

  function rebaseline() {
    agents = null;
    workers = null;
  }

  function clear() {
    rebaseline();
    lastPoll = null;
    history = [];
  }

  function observe(snapshot) {
    if (!snapshot.orcaConnected) {
      rebaseline();
      return;
    }
    const at = snapshot.fetchedAt;
    if (!Number.isFinite(at) || at <= 0 || at === lastPoll) return;
    if (at < lastPoll) rebaseline();
    lastPoll = at;

    const newEvents = [];
    function add(kind, agent, agentId, dispatchId = null) {
      newEvents.push({ key: ++serial, kind, agent, agentId, dispatchId, at });
    }

    const workerEvents = new Map();
    const nextWorkers = Array.isArray(snapshot.timelineWorkers) ? new Map() : null;
    for (const worker of nextWorkers ? snapshot.timelineWorkers : []) {
      const { dispatchId, phase, attention, agent } = worker;
      const previous = workers?.get(dispatchId);
      const agentId = worker.agentId || previous?.agentId || null;
      const started = phase === 'started' || Boolean(previous?.started);
      nextWorkers.set(dispatchId, { phase, attention, started, agentId });

      if (worker.agentId && !previous?.agentId) {
        history = history.map((entry) => entry.dispatchId === dispatchId && !entry.agentId
          ? { ...entry, agentId: worker.agentId } : entry);
      }
      if (!workers) continue;

      const kinds = [];
      if (!previous && (phase === 'assigned' || phase === 'started')) kinds.push('assigned');
      if (previous && phase === 'started' && !previous.started) kinds.push('started');
      if (previous && phase !== previous.phase && ['completed', 'failed', 'stopped'].includes(phase)) {
        kinds.push(phase);
      }
      if (attention && previous?.attention !== attention) kinds.push(attention);
      for (const kind of kinds) add(kind, agent, agentId, dispatchId);
      if (agentId && kinds.length) {
        workerEvents.set(agentId, [...(workerEvents.get(agentId) || []), ...kinds]);
      }
    }
    workers = nextWorkers;

    const nextAgents = new Map();
    for (const { id, agent, agentState } of snapshot.agents) {
      if (!id) continue;
      const status = agentStates.get(agentState);
      const previous = agents?.get(id);
      nextAgents.set(id, status);
      if (!previous || previous === status) continue;

      const dispatchEvents = workerEvents.get(id) || [];
      if (status === 'working' && !dispatchEvents.includes('started')) add('started', agent, id);
      if (status === 'waiting' && !dispatchEvents.some((kind) => kind === 'waiting' || kind === 'approval')) {
        add('waiting', agent, id);
      }
      if (status === 'done' && (previous === 'working' || previous === 'waiting') &&
          !dispatchEvents.some((kind) => ['completed', 'failed', 'stopped'].includes(kind))) {
        add('turnEnded', agent, id);
      }
    }
    agents = nextAgents;

    if (newEvents.length) {
      history = [...newEvents.reverse(), ...history].slice(0, TIMELINE_LIMIT);
    }
  }

  return { observe, clear, rebaseline, get entries() { return history; } };
}
