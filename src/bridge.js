'use strict';

// TikFinity Desktop -> WidContact connector. Runs in the main process, so the
// user never downloads a script. It only talks to two fixed addresses: the
// local TikFinity socket and WidContact's bridge endpoint.

const EVENTS = new Set(['gift', 'like', 'chat', 'follow', 'share', 'subscribe']);
const TOKEN = /^[a-f0-9]{64}$/;
const MAX_PACKET_BYTES = 32768;
const MAX_QUEUE = 2000;
const BATCH = 16;

function createBridge({ endpoint, tikfinityUrl, token, WebSocketImpl, fetchImpl = fetch, onState = () => {}, now = Date.now, randomId = () => require('node:crypto').randomUUID(), timers = { setTimeout, clearTimeout, setInterval, clearInterval }, retryMs = 4000, heartbeatMs = 10000, pumpMs = 200 }) {
  if (!TOKEN.test(token || '')) throw new TypeError('Token de conexión inválido.');
  if (!/^https:\/\//.test(endpoint) && !/^http:\/\/127\.0\.0\.1[:/]/.test(endpoint)) throw new TypeError('El destino del conector debe usar HTTPS.');
  const queue = [];
  let socket = null, retry = null, pump = null, pending = null, busy = false, stopped = false;
  let nextAttempt = 0, nextHeartbeat = 0, reported = null;
  const state = { running: true, tikfinity: 'waiting', cloud: 'idle', queued: 0, sent: 0, dropped: 0, lastEventAt: 0, reason: '' };
  const publish = patch => { Object.assign(state, patch, { queued: queue.length + (pending ? pending.packets.length : 0) }); onState({ ...state }); };

  function connect() {
    if (stopped) return;
    let current;
    try { current = new WebSocketImpl(tikfinityUrl); }
    catch { retry = timers.setTimeout(connect, retryMs); return; }
    socket = current;
    current.onopen = () => { if (socket === current) publish({ tikfinity: 'connected' }); };
    current.onmessage = message => {
      if (socket !== current || stopped) return;
      const raw = typeof message.data === 'string' ? message.data : Buffer.isBuffer(message.data) ? message.data.toString('utf8') : '';
      if (!raw || Buffer.byteLength(raw) > MAX_PACKET_BYTES) return;
      let packet;
      try { packet = JSON.parse(raw); } catch { return; }
      if (!packet || typeof packet !== 'object' || !EVENTS.has(packet.event)) return;
      // A long outage must not grow memory without bound: keep the newest events.
      if (queue.length >= MAX_QUEUE) { queue.shift(); state.dropped++; }
      queue.push(packet);
      publish({ lastEventAt: now() });
    };
    current.onerror = () => {};
    current.onclose = () => {
      if (socket !== current) return;
      socket = null;
      if (stopped) return;
      publish({ tikfinity: 'waiting' });
      retry = timers.setTimeout(connect, retryMs);
    };
  }

  async function flush() {
    if (stopped || busy || now() < nextAttempt) return;
    const connected = state.tikfinity === 'connected';
    if (!pending && !queue.length && reported === connected && now() < nextHeartbeat) return;
    busy = true;
    pending ||= { batchId: randomId(), packets: queue.splice(0, BATCH) };
    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000),
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ...pending, connected }),
      });
      if ([401, 403, 410].includes(response.status)) { stop('expired'); return; }
      if (!response.ok) throw new Error('cloud_unavailable');
      const result = await response.json();
      if (!result || result.ok !== true) throw new Error('cloud_unavailable');
      state.sent += pending.packets.length;
      pending = null; reported = connected; nextHeartbeat = now() + heartbeatMs;
      publish({ cloud: 'ok' });
    } catch {
      // The same batch id is retried, so the server never counts an event twice.
      nextAttempt = now() + retryMs;
      if (!stopped) publish({ cloud: 'retrying' });
    } finally { busy = false; }
  }

  function stop(reason = 'stopped') {
    if (stopped) return;
    stopped = true;
    timers.clearTimeout(retry); timers.clearInterval(pump);
    const current = socket; socket = null;
    try { current?.close(); } catch { /* already closed */ }
    queue.length = 0; pending = null;
    publish({ running: false, tikfinity: 'waiting', cloud: reason === 'expired' ? 'expired' : 'idle', reason });
  }

  publish({});
  connect();
  pump = timers.setInterval(() => { void flush(); }, pumpMs);
  return { stop, flush, state: () => ({ ...state }) };
}

module.exports = { createBridge, TOKEN };
