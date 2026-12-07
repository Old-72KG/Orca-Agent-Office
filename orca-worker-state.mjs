export function projectWorkers(workers, agents) {
  const bySession = new Map(agents.filter((agent) => agent.orcaSessionId)
    .map((agent) => [agent.orcaSessionId, agent]));
  const byPane = new Map(agents.filter((agent) => agent.orcaSessionId && agent.paneKey)
    .map((agent) => [agent.paneKey, agent]));

  return workers.filter((worker) => worker.dispatchId && worker.workerState !== 'unsupervised')
    .map((worker) => {
      const { projection, resource, workerState, dispatchStatus } = worker;
      // The resource can belong to a follow-up dispatch using the same terminal.
      const ownedResource = resource?.ownerDispatchId === worker.dispatchId ? resource : null;
      const structuredSession = ownedResource?.endpointIncarnation?.match(/^structured:(.+)$/)?.[1];
      const active = dispatchStatus === 'pending' || dispatchStatus === 'dispatched';
      const reportedLive = projection?.liveness?.verdict === 'live';
      const agent = structuredSession ? bySession.get(structuredSession) :
        reportedLive ? byPane.get(worker.paneKey || ownedResource?.paneKey) : null;
      const activity = reportedLive ? projection.stage?.activity : null;
      let phase = null;
      if (active) phase = dispatchStatus === 'dispatched' && activity === 'working' ? 'started' : 'assigned';
      if (workerState === 'succeeded') phase = 'completed';
      if (workerState === 'failed') phase = 'failed';
      if (workerState === 'stopped') phase = 'stopped';

      const categories = projection?.attention?.categories;
      let attention = null;
      if (active && projection?.attention?.requiresAction === true && Array.isArray(categories)) {
        if (categories.includes('approval')) attention = 'approval';
        else if (categories.includes('input')) attention = 'waiting';
      }
      return {
        dispatchId: worker.dispatchId,
        taskId: worker.taskId ?? null,
        agentId: agent?.orcaSessionId ?? null,
        agent: agent?.agent || projection?.provider?.id || 'unknown',
        workerState,
        active,
        phase,
        attention,
      };
    });
}
