'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createBridge } = require('../src/bridge');

const token = 'a'.repeat(64);
const endpoint = 'https://widcontact.com/api/live/bridge';
const tick = () => new Promise(resolve => setImmediate(resolve));

class FakeSocket {
  static last = null;
  constructor(url) { this.url = url; this.closed = false; FakeSocket.last = this; }
  open() { this.onopen?.(); }
  emit(packet) { this.onmessage?.({ data: typeof packet === 'string' ? packet : JSON.stringify(packet) }); }
  close() { if (this.closed) return; this.closed = true; this.onclose?.(); }
}
function harness(respond) {
  const calls = [], states = [];
  let time = 1000;
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, headers: options.headers, redirect: options.redirect, body });
    return respond(body, calls.length);
  };
  // Timers are never started: the test drives flush() and the clock by hand.
  const timers = { setTimeout: fn => ({ fn }), clearTimeout() {}, setInterval: () => ({}), clearInterval() {} };
  const bridge = createBridge({ endpoint, tikfinityUrl: 'ws://127.0.0.1:21213/', token, WebSocketImpl: FakeSocket, fetchImpl, onState: state => states.push(state), now: () => time, randomId: (() => { let id = 0; return () => `batch-${++id}`; })(), timers });
  return { bridge, calls, states, socket: FakeSocket.last, advance: ms => { time += ms; } };
}
const ok = () => ({ ok: true, status: 200, json: async () => ({ ok: true }) });

test('rejects a malformed token and a non-HTTPS destination', () => {
  assert.throws(() => createBridge({ endpoint, tikfinityUrl: 'ws://x', token: 'nope', WebSocketImpl: FakeSocket }));
  assert.throws(() => createBridge({ endpoint: 'http://evil.example/api', tikfinityUrl: 'ws://x', token, WebSocketImpl: FakeSocket }));
});

test('sends events in batches of 16 with the bearer token', async () => {
  const h = harness(ok);
  h.socket.open();
  for (let i = 0; i < 20; i++) h.socket.emit({ event: 'gift', data: { n: i } });
  await h.bridge.flush(); await h.bridge.flush();
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[0].url, endpoint);
  assert.equal(h.calls[0].headers.authorization, `Bearer ${token}`);
  assert.equal(h.calls[0].redirect, 'error');
  assert.equal(h.calls[0].body.packets.length, 16);
  assert.equal(h.calls[1].body.packets.length, 4);
  assert.equal(h.calls[0].body.connected, true);
  assert.equal(h.bridge.state().sent, 20);
  h.bridge.stop();
});

test('ignores unknown, oversized and malformed messages', async () => {
  const h = harness(ok);
  h.socket.open();
  h.socket.emit({ event: 'roomUser' });
  h.socket.emit('not json');
  h.socket.emit({ event: 'chat', data: 'x'.repeat(40000) });
  h.socket.emit({ event: 'chat', data: 'hola' });
  await h.bridge.flush();
  assert.equal(h.calls[0].body.packets.length, 1);
  h.bridge.stop();
});

test('retries the same batch after a failure, so nothing is counted twice', async () => {
  const h = harness((_body, call) => call === 1 ? { ok: false, status: 503, json: async () => ({}) } : ok());
  h.socket.open();
  h.socket.emit({ event: 'like' });
  await h.bridge.flush();
  assert.equal(h.bridge.state().cloud, 'retrying');
  await h.bridge.flush();
  assert.equal(h.calls.length, 1, 'waits before retrying');
  h.advance(5000);
  await h.bridge.flush();
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[1].body.batchId, h.calls[0].body.batchId);
  assert.equal(h.bridge.state().cloud, 'ok');
  h.bridge.stop();
});

test('stops when the server revokes the connection', async () => {
  const h = harness(() => ({ ok: false, status: 401, json: async () => ({}) }));
  h.socket.open();
  h.socket.emit({ event: 'follow' });
  await h.bridge.flush();
  const state = h.bridge.state();
  assert.equal(state.running, false);
  assert.equal(state.cloud, 'expired');
  assert.equal(h.socket.closed, true);
  await h.bridge.flush();
  assert.equal(h.calls.length, 1);
});

test('reports TikFinity as waiting, sends heartbeats and keeps memory bounded', async () => {
  const h = harness(ok);
  await h.bridge.flush();
  assert.equal(h.calls[0].body.connected, false);
  assert.equal(h.calls[0].body.packets.length, 0);
  await h.bridge.flush();
  assert.equal(h.calls.length, 1, 'no heartbeat before its interval');
  h.advance(11000);
  await h.bridge.flush();
  assert.equal(h.calls.length, 2);
  h.socket.open();
  for (let i = 0; i < 2100; i++) h.socket.emit({ event: 'like', n: i });
  assert.equal(h.bridge.state().dropped, 100);
  assert.equal(h.bridge.state().queued, 2000);
  h.bridge.stop();
  await tick();
  assert.equal(h.states.at(-1).running, false);
});
