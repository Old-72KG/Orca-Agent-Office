import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 4789);
const HOST = '127.0.0.1';
function findOrcaCommand() {
  if (process.env.ORCA_CLI_COMMAND) return process.env.ORCA_CLI_COMMAND;
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) {
    const installed = path.join(process.env.LOCALAPPDATA, 'Programs', 'orca', 'resources', 'bin', 'orca.exe');
    if (fs.existsSync(installed)) return installed;
  }
  return 'orca';
}

const ORCA_BIN = findOrcaCommand();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function runOrca(args, timeoutMs = 8000) {
  return new Promise((resolve) => {
    execFile(
      ORCA_BIN,
      args,
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          resolve({ ok: false, error: err.message });
          return;
        }
        try {
          resolve(JSON.parse(stdout));
        } catch {
          resolve({ ok: false, error: 'Invalid JSON from Orca CLI' });
        }
      }
    );
  });
}

let cachedState = {
  ok: true,
  fetchedAt: 0,
  orcaConnected: false,
  agents: [],
  runs: [],
  activeLinks: [],
  error: null,
};
let polling = false;

async function pollOrca() {
  if (polling) return;
  polling = true;
  try {
    const [agentRes, workerRes, runRes] = await Promise.all([
      runOrca(['agent', 'list', '--environment', 'local', '--json']),
      runOrca(['orchestration', 'worker-list', '--environment', 'local', '--json']),
      runOrca(['orchestration', 'run-list', '--environment', 'local', '--json']),
    ]);

    const rawAgents = agentRes?.ok ? agentRes.result?.agents || [] : [];
    const rawWorkers = workerRes?.ok ? workerRes.result?.workers || [] : [];
    const rawRuns = runRes?.ok ? (runRes.result?.runs || []).filter((r) => !r.legacy) : [];

    // Map live or most-recent worker dispatches by workspace + agent type
    const liveWorkers = rawWorkers.filter(
      (w) => w.liveness === 'live' || w.state === 'ready' || w.state === 'running'
    );

    const agents = rawAgents.map((a) => {
      // Match live worker by workspace & agent
      const matchedWorker = liveWorkers.find((w) => {
        const sameWs = w.workspace && a.worktreeId && w.workspace === a.worktreeId;
        const sameAgent = !w.agent || String(w.agent).startsWith(a.agent);
        return sameWs && sameAgent;
      });

      const isOrchestrator =
        a.agent === 'antigravity' ||
        (a.title && a.title.includes('오케스트레이터'));

      let status = a.state || 'idle';
      if (matchedWorker && (matchedWorker.state === 'ready' || matchedWorker.state === 'running')) {
        status = 'working';
      }

      return {
        id: a.orcaSessionId,
        agent: a.agent || 'unknown',
        kind: a.kind || 'chat',
        status,
        role: matchedWorker ? 'worker' : isOrchestrator ? 'orchestrator' : 'agent',
        repo: a.repo || a.workspace || 'workspace',
        workspace: a.workspace || 'main',
        title: a.title || a.agent,
        lastMessage: a.lastAssistantMessage || '',
        updatedAt: a.updatedAt || Date.now(),
        dispatchId: matchedWorker?.dispatchId || null,
        taskId: matchedWorker?.taskId || null,
        workerState: matchedWorker?.state || null,
      };
    });

    // Build coordinator -> worker links in the same repo
    const activeLinks = [];
    for (const worker of agents.filter((a) => a.role === 'worker')) {
      const coord = agents.find(
        (a) => a.id !== worker.id && a.repo === worker.repo && a.role === 'orchestrator'
      );
      if (coord) {
        if (worker.status === 'working') coord.activity = 'supervise';
        if (worker.status === 'working' && coord.status !== 'working') {
          coord.status = 'working';
          if (!coord.lastMessage) {
            coord.lastMessage = '워커 작업 감독 중 👀';
          }
        }
        activeLinks.push({
          from: coord.id,
          to: worker.id,
          active: worker.status === 'working' || coord.status === 'working',
        });
      }
    }

    cachedState = {
      ok: true,
      fetchedAt: Date.now(),
      orcaConnected: Boolean(agentRes?.ok),
      agents,
      runs: rawRuns.slice(0, 6),
      activeLinks,
      error: agentRes?.ok ? null : agentRes?.error || 'Orca unavailable',
    };
  } finally {
    polling = false;
  }
}

pollOrca();
setInterval(pollOrca, 3000);

async function readAgentDetail(sessionId, dispatchId) {
  if (dispatchId) {
    const res = await runOrca([
      'orchestration',
      'worker-show',
      '--environment',
      'local',
      '--dispatch',
      dispatchId,
      '--json',
    ]);
    return res;
  }
  const res = await runOrca([
    'agent',
    'read',
    sessionId,
    '--environment',
    'local',
    '--json',
  ]);
  return res;
}

const server = http.createServer(async (req, res) => {
  // The dashboard exposes local session metadata. Only serve the loopback hostnames.
  if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(req.headers.host || '')) {
    res.writeHead(403).end();
    return;
  }

  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`);

  if (url.pathname === '/api/state') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(cachedState));
    return;
  }

  if (url.pathname === '/api/detail') {
    const sessionId = url.searchParams.get('id') || '';
    const dispatchId = url.searchParams.get('dispatchId') || '';
    const agent = cachedState.agents.find((entry) => dispatchId
      ? entry.dispatchId === dispatchId && (!sessionId || entry.id === sessionId)
      : entry.id === sessionId);
    if (!agent) {
      res.writeHead(404).end();
      return;
    }
    const data = await readAgentDetail(sessionId, dispatchId);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(JSON.stringify(data));
    return;
  }

  const reqPath = url.pathname === '/' ? '/index.html' : url.pathname;
  const safePath = path.normalize(reqPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR + path.sep) || !fs.statSync(filePath, { throwIfNoEntry: false })?.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, HOST, () => {
  console.log(`Retro Agent Office running at http://${HOST}:${PORT}`);
});
