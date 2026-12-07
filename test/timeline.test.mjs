import assert from 'node:assert/strict';
import test from 'node:test';
import { projectWorkers } from '../orca-worker-state.mjs';
import { createTimeline, TIMELINE_LIMIT } from '../public/timeline.js';

const agent = (agentState, id = 'sample-agent') => ({ id, agent: 'codex', agentState });
const worker = (phase, extra = {}) => ({
  dispatchId: 'sample-dispatch', agent: 'codex', agentId: 'sample-agent', phase, ...extra,
});
const state = (fetchedAt, agents = [], timelineWorkers = []) => ({
  orcaConnected: true, fetchedAt, agents, timelineWorkers,
});
const kinds = (timeline) => timeline.entries.map(({ kind }) => kind);

test('worker projection uses actual activity, ownership, and explicit attention', () => {
  const agents = [
    { orcaSessionId: 'sample-agent', agent: 'codex', worktreeId: 'shared', paneKey: 'sample-pane' },
    { orcaSessionId: 'another-agent', agent: 'codex', worktreeId: 'shared', paneKey: 'other-pane' },
  ];
  const record = {
    dispatchId: 'sample-dispatch',
    dispatchStatus: 'dispatched',
    workerState: 'ready',
    resource: { ownerDispatchId: 'sample-dispatch', endpointIncarnation: 'structured:sample-agent' },
    projection: {
      workspace: { id: 'shared' },
      stage: { detail: 'input_accepted', activity: 'unknown' },
      liveness: { verdict: 'live' },
      attention: { categories: ['approval'], requiresAction: false },
    },
  };
  const [queued] = projectWorkers([record], agents);
  assert.equal(queued.phase, 'assigned');
  assert.equal(queued.agentId, 'sample-agent');
  assert.equal(queued.attention, null);

  record.projection.stage.activity = 'working';
  record.projection.attention.requiresAction = true;
  const [started] = projectWorkers([record], agents);
  assert.equal(started.phase, 'started');
  assert.equal(started.attention, 'approval');

  record.dispatchStatus = 'pending';
  assert.equal(projectWorkers([record], agents)[0].phase, 'assigned');
  record.dispatchStatus = 'dispatched';
  record.projection.liveness.verdict = 'unverifiable';
  record.resource.ownerDispatchId = 'follow-up';
  const [unverified] = projectWorkers([record], agents);
  assert.equal(unverified.phase, 'assigned');
  assert.equal(unverified.agentId, null);

  record.dispatchStatus = 'failed';
  record.workerState = 'stopped';
  const [stopped] = projectWorkers([record], agents);
  assert.equal(stopped.phase, 'stopped');
  assert.equal(stopped.attention, null);
  record.workerState = 'failed';
  assert.equal(projectWorkers([record], agents)[0].phase, 'failed');
});

test('initial, repeated, and newly visible agent states are baselines', () => {
  const timeline = createTimeline();
  timeline.observe(state(1, [agent('working')], [worker('started')]));
  timeline.observe(state(1, [agent('done')], [worker('completed')]));
  timeline.observe(state(2, [agent('working'), agent('waiting', 'new-agent')], [worker('started')]));
  assert.deepEqual(timeline.entries, []);

  timeline.observe(state(3, [agent('waiting')], [worker('started')]));
  timeline.observe(state(4, [agent('blocked')], [worker('started')]));
  timeline.observe(state(5, [agent('done')], [worker('started')]));
  assert.deepEqual(kinds(timeline), ['turnEnded', 'waiting']);
});

test('records explicit assignment, start, approval, and result once', () => {
  const timeline = createTimeline();
  timeline.observe(state(1, [agent('idle')]));
  timeline.observe(state(2, [agent('idle')], [worker('assigned', { agentId: null })]));
  timeline.observe(state(3, [agent('working')], [worker('started')]));
  assert.equal(timeline.entries[1].agentId, 'sample-agent');
  assert.deepEqual(kinds(timeline), ['started', 'assigned']);

  const awaitingApproval = [worker('assigned', { attention: 'approval' })];
  timeline.observe(state(4, [agent('blocked')], awaitingApproval));
  timeline.observe(state(5, [agent('waiting')], awaitingApproval));
  timeline.observe(state(6, [agent('done')], [worker('completed')]));
  timeline.observe(state(7, [agent('done')], [worker('completed'), worker('failed', { dispatchId: 'old' })]));
  assert.deepEqual(kinds(timeline), ['completed', 'approval', 'started', 'assigned']);
});

test('a disconnect or missing worker inventory creates a new baseline', () => {
  const timeline = createTimeline();
  timeline.observe(state(1, [agent('working')], [worker('started')]));
  timeline.observe(state(2, [agent('waiting')], [worker('started')]));
  timeline.observe({ orcaConnected: false });
  timeline.observe(state(2, [agent('waiting')], [worker('started')]));
  timeline.observe(state(3, [agent('done')], [worker('completed')]));
  timeline.observe(state(4, [], null));
  timeline.observe(state(5, [agent('working')], [worker('assigned', { dispatchId: 'unseen' })]));
  assert.deepEqual(kinds(timeline), ['waiting']);

  timeline.observe(state(6, [agent('done')], [worker('failed', { dispatchId: 'unseen' })]));
  assert.deepEqual(kinds(timeline), ['failed', 'waiting']);
});

test('retains only the newest events and clears the baseline with private history', () => {
  const timeline = createTimeline();
  timeline.observe(state(1, [agent('idle')]));
  const finalPoll = TIMELINE_LIMIT + 8;
  for (let poll = 2; poll <= finalPoll; poll++) {
    timeline.observe(state(poll, [{
      ...agent(poll % 2 === 0 ? 'working' : 'done'),
      title: 'private title', lastMessage: 'approval requested', repo: 'private repo',
    }]));
  }
  assert.equal(timeline.entries.length, TIMELINE_LIMIT);
  assert.equal(timeline.entries[0].at, finalPoll);
  assert.equal(timeline.entries.at(-1).at, finalPoll - TIMELINE_LIMIT + 1);
  assert.doesNotMatch(JSON.stringify(timeline.entries), /private|approval requested/);
  timeline.clear();
  timeline.observe(state(finalPoll, [agent('done')]));
  assert.deepEqual(timeline.entries, []);
  timeline.observe(state(finalPoll + 1, [agent('working')]));
  assert.deepEqual(kinds(timeline), ['started']);
});
