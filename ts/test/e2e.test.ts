// End-to-end tests: two fake game clients through a real server, plus the
// master list and LAN discovery.

import assert from 'node:assert/strict';
import dgram from 'node:dgram';
import { after, before, test } from 'node:test';
import { MasterServer } from '../src/master.js';
import { cleanState, parseClient, splitAddress, type ServerMsg } from '../src/protocol.js';
import { discoverLan, queryServer } from '../src/query.js';
import { GameServer } from '../src/server.js';

const quiet = () => undefined;

class FakeClient {
  sock = dgram.createSocket('udp4');
  inbox: ServerMsg[] = [];
  constructor(private port: number) {
    this.sock.on('message', (b) => this.inbox.push(JSON.parse(b.toString()) as ServerMsg));
  }
  send(m: unknown) {
    this.sock.send(JSON.stringify(m), this.port, '127.0.0.1');
  }
  async waitFor(pred: (m: ServerMsg) => boolean, ms = 2000): Promise<ServerMsg> {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const i = this.inbox.findIndex(pred);
      if (i >= 0) return this.inbox.splice(i, 1)[0]!;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`timeout; inbox: ${JSON.stringify(this.inbox.map((m) => m.t))}`);
  }
  close() {
    this.sock.close();
  }
}

let server: GameServer;
before(async () => {
  server = new GameServer({ port: 0, host: '127.0.0.1', name: 'Test', max: 3, password: 'pw', log: quiet, tickHz: 50 });
  await server.start();
});
after(() => server.stop());

test('relays states between players', async () => {
  const a = new FakeClient(server.port);
  const b = new FakeClient(server.port);
  try {
    a.send({ t: 'hello', v: 1, name: 'Ana', pw: 'pw' });
    const wa = await a.waitFor((m) => m.t === 'welcome');
    b.send({ t: 'hello', v: 1, name: 'Ana', pw: 'pw' });
    const wb = await b.waitFor((m) => m.t === 'welcome');
    assert.notEqual(wa.t === 'welcome' && wa.id, wb.t === 'welcome' && wb.id);
    const join = await a.waitFor((m) => m.t === 'join');
    assert.equal(join.t === 'join' && join.name, 'Ana#2', 'duplicate names get a suffix');

    a.send({ t: 'st', s: 1, st: { p: [1, 2, 3], h: 90, m: 'abc', veh: { m: 'ff', p: [1, 2, 3], r: [0, 0, 45] } } });
    const snap = await b.waitFor((m) => m.t === 'snap' && m.pl.length > 0);
    assert.equal(snap.t, 'snap');
    if (snap.t === 'snap') {
      assert.equal(snap.pl[0]!.n, 'Ana');
      assert.deepEqual(snap.pl[0]!.p, [1, 2, 3]);
      assert.equal(snap.pl[0]!.veh?.r[2], 45);
    }

    a.send({ t: 'ping', c: 1234 });
    const pong = await a.waitFor((m) => m.t === 'pong');
    assert.equal(pong.t === 'pong' && pong.c, 1234);

    b.send({ t: 'bye' });
    await a.waitFor((m) => m.t === 'left');
    a.send({ t: 'bye' });
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(server.info().players, 0);
  } finally {
    a.close();
    b.close();
  }
});

test('denies wrong password, old protocol and full server', async () => {
  const c = new FakeClient(server.port);
  try {
    c.send({ t: 'hello', v: 1, name: 'X', pw: 'nope' });
    const d1 = await c.waitFor((m) => m.t === 'deny');
    assert.match(d1.t === 'deny' ? d1.reason : '', /contrasena/);
    c.send({ t: 'hello', v: 99, name: 'X', pw: 'pw' });
    const d2 = await c.waitFor((m) => m.t === 'deny');
    assert.match(d2.t === 'deny' ? d2.reason : '', /version/);
  } finally {
    c.close();
  }
  const clients = [0, 1, 2, 3].map(() => new FakeClient(server.port));
  try {
    for (const [i, c2] of clients.entries()) c2.send({ t: 'hello', v: 1, name: `P${i}`, pw: 'pw' });
    const answers = await Promise.all(clients.map((c2) => c2.waitFor((m) => m.t === 'welcome' || m.t === 'deny')));
    assert.equal(answers.filter((m) => m.t === 'deny').length, 1, 'max is 3');
  } finally {
    for (const c2 of clients) {
      c2.send({ t: 'bye' });
      c2.close();
    }
  }
});

test('info query and LAN discovery', async () => {
  const info = await queryServer('127.0.0.1', server.port);
  assert.ok(info);
  assert.equal(info.name, 'Test');
  assert.equal(info.pw, true);
  const lan = await discoverLan([server.port]);
  assert.ok(lan.some((s) => s.name === 'Test'));
  assert.equal(await queryServer('127.0.0.1', 1, 300), null);
});

test('master lists only reachable servers', async () => {
  const master = new MasterServer({ port: 0, host: '127.0.0.1', log: quiet });
  await master.start();
  try {
    const url = `http://127.0.0.1:${master.port}`;
    const ok = await fetch(`${url}/api/heartbeat`, { method: 'POST', body: JSON.stringify({ port: server.port }) });
    assert.equal(ok.status, 200);
    const bad = await fetch(`${url}/api/heartbeat`, { method: 'POST', body: JSON.stringify({ port: 1 }) });
    assert.equal(bad.status, 502);
    const list = (await (await fetch(`${url}/api/servers`)).json()) as { servers: { name: string; address: string }[] };
    assert.deepEqual(list.servers.map((s) => s.name), ['Test']);
    assert.equal(list.servers[0]!.address, `127.0.0.1:${server.port}`);
  } finally {
    await master.stop();
  }
});

test('protocol validation', () => {
  assert.equal(cleanState({ p: [1, 2], h: 0, m: 'a' }), null);
  assert.equal(cleanState({ p: [1, 2, Infinity], h: 0, m: 'a' }), null);
  assert.equal(cleanState({ p: [1, 2, 3], h: 0, m: 'not-hex' }), null);
  assert.ok(cleanState({ p: [1, 2, 3], h: 0, m: 'AB' }));
  assert.equal(parseClient(Buffer.from('{"t":"hello","v":1,"name":"   "}')), null);
  assert.equal(parseClient(Buffer.from('nope')), null);
  assert.deepEqual(splitAddress('1.2.3.4'), { host: '1.2.3.4', port: 7788 });
  assert.deepEqual(splitAddress('host:9000'), { host: 'host', port: 9000 });
});
