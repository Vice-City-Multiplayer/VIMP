import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import { GameEvent } from '../contracts/events';
import { RelaySettings } from '../contracts/settings';
import GameServer from '../services/GameServer';
import { MAX_HIT_DAMAGE, MAX_HIT_RANGE, REVIVE_GRACE_MS } from '../services/Combat';
import { PlayerState } from '@vimp/contracts/wire/messages';
import { afterEach, describe, expect, it } from 'vitest';

const silent = () => undefined;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const stateAt = (x: number, extra: Partial<PlayerState> = {}): PlayerState => ({ p: [x, 0, 0], h: 0, m: '1', ...extra });

describe('combat relay', () => {
    let server: GameServer;
    const clients: FakeClient[] = [];
    const events: GameEvent[] = [];

    const boot = async (extra: Partial<RelaySettings> = {}) => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', max: 200, ...extra }, silent);
        await server.start();
    };

    const join = async (name: string, x = 0) => {
        const client = new FakeClient(server.port);
        clients.push(client);
        client.send({ t: 'hello', v: 1, name });
        const { id } = await client.next('welcome');
        client.send({ t: 'st', s: 1, st: stateAt(x) });
        return { client, id };
    };

    const pair = async (apart = 10) => {
        const ana = await join('Ana');
        const bo = await join('Bo', apart);
        await wait(60);
        return { ana, bo };
    };

    afterEach(async () => {
        for(const client of clients.splice(0)) client.close();
        events.length = 0;
        await server.stop();
    });

    it('forwards a valid hit only to the victim', async () => {
        await boot();
        const { ana, bo } = await pair();

        ana.client.send({ t: 'hit', id: bo.id, w: 'ab', dmg: 25, head: true });

        expect(await bo.client.next('dmg')).toEqual({ t: 'dmg', by: ana.id, w: 'ab', dmg: 25, head: true });
        expect(await ana.client.quiet('dmg')).toBe(true);
    });

    it('rejects bogus hits', async () => {
        await boot();
        const { ana, bo } = await pair();
        const far = await join('Far', MAX_HIT_RANGE + 100);
        await wait(60);

        ana.client.send({ t: 'hit', id: ana.id, w: 'ab', dmg: 5 });
        ana.client.send({ t: 'hit', id: 9999, w: 'ab', dmg: 5 });
        ana.client.send({ t: 'hit', id: bo.id, w: 'ab', dmg: MAX_HIT_DAMAGE + 1 });
        ana.client.send({ t: 'hit', id: far.id, w: 'ab', dmg: 5 });

        expect(await bo.client.quiet('dmg')).toBe(true);
        expect(await far.client.quiet('dmg', 50)).toBe(true);
    });

    it('limits one attacker to 30 hits a second', async () => {
        await boot();
        const { ana, bo } = await pair();

        for(let index = 0; index < 50; index++) ana.client.send({ t: 'hit', id: bo.id, w: 'ab', dmg: 1 });
        await wait(300);
        let count = 0;
        while(!(await bo.client.quiet('dmg', 1))){
            await bo.client.next('dmg');
            count++;
        }

        expect(count).toBeGreaterThanOrEqual(28);
        expect(count).toBeLessThanOrEqual(36);
    });

    it('drops hits when pvp is off', async () => {
        await boot({ pvp: false });
        const { ana, bo } = await pair();

        ana.client.send({ t: 'hit', id: bo.id, w: 'ab', dmg: 5 });

        expect(await bo.client.quiet('dmg')).toBe(true);
    });

    it('drops hits from or to a dead player', async () => {
        await boot();
        const { ana, bo } = await pair();

        bo.client.send({ t: 'dead' });
        await ana.client.next('kill');
        ana.client.send({ t: 'hit', id: bo.id, w: 'ab', dmg: 5 });
        bo.client.send({ t: 'hit', id: ana.id, w: 'ab', dmg: 5 });

        expect(await bo.client.quiet('dmg')).toBe(true);
        expect(await ana.client.quiet('dmg', 50)).toBe(true);
    });

    it('lets a listener cancel a hit and see it first', async () => {
        await boot();
        const order: string[] = [];
        server.onEvent((event) => {
            if(event.type !== 'hit') return;
            order.push(`${event.attacker.name}>${event.victim.name}:${event.weapon}:${event.damage}:${event.head}`);
            event.cancel();
        });
        const { ana, bo } = await pair();

        ana.client.send({ t: 'hit', id: bo.id, w: 'ab', dmg: 5 });

        expect(await bo.client.quiet('dmg')).toBe(true);
        expect(order).toEqual(['Ana>Bo:ab:5:false']);
    });

    it('broadcasts a death once and counts it', async () => {
        await boot();
        server.onEvent((event) => events.push(event));
        const { ana, bo } = await pair();
        const watcher = await join('Watcher', 50);

        bo.client.send({ t: 'dead', by: ana.id, w: 'ab' });
        bo.client.send({ t: 'dead', by: ana.id, w: 'ab' });

        expect(await watcher.client.next('kill')).toEqual({ t: 'kill', id: bo.id, by: ana.id, w: 'ab' });
        await ana.client.next('kill');
        await bo.client.next('kill');
        expect(await watcher.client.quiet('kill')).toBe(true);
        expect(server.player(ana.id)?.kills).toBe(1);
        expect(server.player(bo.id)?.deaths).toBe(1);
        expect(events.filter((event) => event.type === 'death')).toHaveLength(1);
    });

    it('accepts a new death after a state shows the player alive', async () => {
        await boot();
        const { ana, bo } = await pair();

        bo.client.send({ t: 'dead' });
        await ana.client.next('kill');
        await wait(REVIVE_GRACE_MS + 50);
        bo.client.send({ t: 'st', s: 2, st: stateAt(10, { hp: 100 }) });
        await wait(60);
        bo.client.send({ t: 'dead', by: ana.id });

        expect(await ana.client.next('kill', (message) => message.by === ana.id)).toMatchObject({ id: bo.id });
        expect(server.player(bo.id)?.deaths).toBe(2);
    });

    it('keeps dead players in snapshots with the flag', async () => {
        await boot();
        const { ana, bo } = await pair();

        bo.client.send({ t: 'dead' });
        const snap = await ana.client.next('snap', (message) => message.pl.some((player) => player.id === bo.id && player.dead === true));

        expect(snap.pl.find((player) => player.id === bo.id)).toMatchObject({ n: 'Bo', dead: true });
    });

    it('sends kills only to the victim and the killer in a crowd', async () => {
        await boot({ max: 300 });
        const ana = await join('Ana');
        const bo = await join('Bo', 5);
        const crowd = [];
        for(let index = 0; index < 100; index++) crowd.push(await join(`P${index}`, 20));
        await wait(100);

        bo.client.send({ t: 'dead', by: ana.id });

        await ana.client.next('kill');
        await bo.client.next('kill');
        expect(await crowd[0].client.quiet('kill')).toBe(true);
    });

    it('delivers actions, ui, system lines and broadcasts', async () => {
        await boot();
        const { ana, bo } = await pair();

        server.sendAction(ana.id, { a: 'tp', p: [1, 2, 3] });
        server.sendUi(ana.id, { t: 'ui', op: 'del', id: 'x' });
        server.systemMessage(ana.id, 'hi');
        server.broadcastChat('all');

        expect(await ana.client.next('act')).toEqual({ t: 'act', a: 'tp', p: [1, 2, 3] });
        expect(await ana.client.next('ui')).toEqual({ t: 'ui', op: 'del', id: 'x' });
        expect(await ana.client.next('sys', (message) => message.text === 'hi')).toBeTruthy();
        expect(await bo.client.next('sys', (message) => message.text === 'all')).toBeTruthy();
        expect(await bo.client.quiet('act', 50)).toBe(true);
    });

    it('kicks a player and tells the listeners', async () => {
        await boot();
        server.onEvent((event) => events.push(event));
        const { ana, bo } = await pair();

        server.kick(bo.id, 'bye now');

        expect(await bo.client.next('deny')).toEqual({ t: 'deny', reason: 'bye now' });
        expect(await ana.client.next('left')).toMatchObject({ id: bo.id });
        expect(server.player(bo.id)).toBeUndefined();
        expect(events).toContainEqual(expect.objectContaining({ type: 'leave', why: 'bye now' }));
    });

    it('offers unknown commands to listeners before answering', async () => {
        await boot();
        server.registerCommand('/Heal', '<name> heals a player');
        server.onEvent((event) => {
            if(event.type === 'command' && event.name === 'heal'){
                events.push(event);
                event.cancel();
            }
        });
        const { ana } = await pair();
        await ana.client.next('sys', (message) => message.text.includes('Script commands: /heal'));
        await ana.client.next('sys');
        await ana.client.next('sys');

        ana.client.send({ t: 'chat', text: '/heal  Bo now' });
        await wait(100);
        expect(await ana.client.quiet('sys', 1)).toBe(true);
        expect(events[0]).toMatchObject({ type: 'command', name: 'heal', args: ['Bo', 'now'] });

        await wait(800);
        ana.client.send({ t: 'chat', text: '/nope' });
        expect((await ana.client.next('sys')).text).toContain('Unknown command /nope');
    });

    it('lets a listener swallow a chat line and runs listeners before the relay', async () => {
        await boot();
        const seen: string[] = [];
        server.onEvent((event) => {
            if(event.type !== 'chat') return;
            seen.push(event.text);
            if(event.text === 'secret') event.cancel();
        });
        const { ana, bo } = await pair();

        ana.client.send({ t: 'chat', text: 'secret' });
        await wait(800);
        ana.client.send({ t: 'chat', text: 'open' });

        expect((await bo.client.next('chat')).text).toBe('open');
        expect(seen).toEqual(['secret', 'open']);
    });

    it('orders join, ui events and leave, and survives a throwing listener', async () => {
        await boot();
        const order: string[] = [];
        server.onEvent(() => { throw new Error('boom'); });
        const off = server.onEvent((event) => { if(event.type !== 'tick') order.push(event.type); });
        const { ana } = await pair();

        ana.client.send({ t: 'uie', id: 'm', item: 2 });
        ana.client.send({ t: 'bye' });
        await wait(150);
        off();

        expect(order.slice(0, 2)).toEqual(['join', 'join']);
        expect(order.slice(2)).toEqual(['uiEvent', 'leave']);
    });

    it('emits ticks with a delta in seconds', async () => {
        await boot();
        const deltas: number[] = [];
        server.onEvent((event) => { if(event.type === 'tick') deltas.push(event.dt); });

        await wait(200);

        expect(deltas.length).toBeGreaterThan(2);
        expect(deltas.every((dt) => dt > 0 && dt < 1)).toBe(true);
    });

    it('changes the world and tells everyone', async () => {
        await boot();
        const { ana } = await pair();

        server.setWorld({ time: '12:00', weather: 'RAIN' });

        expect(await ana.client.next('world', (message) => message.weather === 'RAIN')).toMatchObject({ clock: expect.any(Number) });
    });
});
