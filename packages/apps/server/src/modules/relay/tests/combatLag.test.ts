import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import { Player } from '../contracts/player';
import Combat, { MAX_HIT_RANGE } from '../services/Combat';
import EventBus from '../services/EventBus';
import GameServer from '../services/GameServer';
import LagComp, { MAX_REWIND_MS } from '../services/LagComp';
import { PlayerState, ServerMessage } from '@vimp/contracts/wire/messages';
import { afterEach, describe, expect, it } from 'vitest';

const player = (id: number): Player => ({
    id, key: `k${id}`, name: `P${id}`, host: '127.0.0.1', port: 1000 + id, seenAt: 0, lastSeq: 0, state: null, tokens: 0, chattedAt: 0,
    health: 100, armour: 0, weapon: null, dead: false, diedAt: 0, kills: 0, deaths: 0, joinedAt: 0, hitTokens: 30, hitAt: 0
});

const stateAt = (x: number): PlayerState => ({ p: [x, 0, 0], h: 0, m: '1' });

describe('Combat with lag compensation', () => {
    const epoch = 1_000_000;
    const make = () => {
        const lag = new LagComp(epoch);
        const players = new Map([1, 2].map((id) => [id, player(id)]));
        const sent: ServerMessage[] = [];
        const combat = new Combat({ pvp: true, lag, players: () => [...players.values()], find: (id) => players.get(id), send: (message) => sent.push(message) }, new EventBus(() => undefined));
        const observe = (id: number, x: number, now: number) => combat.observe(players.get(id) as Player, stateAt(x), now);
        const hit = (ts: number | undefined, now: number) => combat.hit(players.get(1) as Player, { t: 'hit', id: 2, w: 'ab', dmg: 20, ...(ts === undefined ? {} : { ts }) }, now);
        return { lag, sent, observe, hit };
    };

    const walkAway = (observe: ReturnType<typeof make>['observe'], from: number, step: number, until: number) => {
        let x = MAX_HIT_RANGE - 10;
        for(let now = from; now <= until; now += step){
            observe(2, x, now);
            x += 2;
        }
    };

    it('accepts a shot at a target that has just stepped out of range, as the shooter saw them', () => {
        const { lag, sent, observe, hit } = make();
        observe(1, 0, epoch + 5000);
        walkAway(observe, epoch + 5000, 20, epoch + 5200);
        const now = epoch + 5200;
        lag.setRtt(1, 100);

        hit(undefined, now);
        expect(sent).toEqual([]);

        hit(lag.serverTime(now - 150), now);
        expect(sent).toHaveLength(1);
    });

    it('does not let a timestamp from the far past reach more than the clamp', () => {
        const { lag, sent, observe, hit } = make();
        observe(1, 0, epoch + 5000);
        walkAway(observe, epoch + 4000, 20, epoch + 5200);
        const now = epoch + 5200;
        lag.setRtt(1, 100);
        expect(lag.rewind(1, now, 0)).toBeLessThanOrEqual(MAX_REWIND_MS);

        hit(0, now);
        expect(sent).toEqual([]);
    });

    it('treats a timestamp in the future as no rewind', () => {
        const { sent, observe, hit } = make();
        observe(1, 0, epoch + 5000);
        observe(2, MAX_HIT_RANGE + 1, epoch + 5000);
        hit(10_000_000, epoch + 5000);
        expect(sent).toEqual([]);
    });

    it('still rejects what was out of range the whole time', () => {
        const { lag, sent, observe, hit } = make();
        observe(1, 0, epoch + 5000);
        for(let now = epoch + 4900; now <= epoch + 5100; now += 20) observe(2, MAX_HIT_RANGE + 50, now);
        hit(lag.serverTime(epoch + 5000), epoch + 5100);
        expect(sent).toEqual([]);
    });
});

describe('lag compensation over UDP', () => {
    let server: GameServer;
    const clients: FakeClient[] = [];

    afterEach(async () => {
        for(const client of clients.splice(0)) client.close();
        await server.stop();
    });

    it('stamps pongs and snapshots with the server time and takes the shooter rtt', async () => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', max: 8 }, () => undefined);
        await server.start();
        const connect = async (name: string, x: number) => {
            const client = new FakeClient(server.port);
            clients.push(client);
            client.send({ t: 'hello', v: 1, name });
            const { id } = await client.next('welcome');
            client.send({ t: 'st', s: 1, st: stateAt(x) });
            return { client, id };
        };
        const ana = await connect('Ana', 0);
        const bo = await connect('Bo', 20);

        ana.client.send({ t: 'ping', c: 5, rtt: 42 });
        const pong = await ana.client.next('pong');
        expect(pong.c).toBe(5);
        expect(pong.ts).toBeGreaterThanOrEqual(0);
        const snap = await ana.client.next('snap');
        expect(snap.ts).toBeGreaterThanOrEqual(0);
        expect(snap.ts).toBeGreaterThanOrEqual((pong.ts as number) - 5000);

        ana.client.send({ t: 'hit', id: bo.id, w: 'ab', dmg: 10, ts: Math.max(0, (snap.ts as number) - 50) });
        expect(await bo.client.next('dmg')).toMatchObject({ by: ana.id, dmg: 10 });
    });
});
