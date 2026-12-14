import { defaultSettings } from '@vimp/server/shared/settings';
import GameServer from '@vimp/server/modules/relay/services/GameServer';
import { SnapPlayer } from '@vimp/contracts/wire/messages';
import Bot from '../Bot';
import Swarm from '../Swarm';
import { Options } from '../options';
import Session from '../record';
import { saveTrace } from '../trace';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const silent = () => undefined;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const until = async (check: () => boolean, ms = 3000) => {
    const deadline = Date.now() + ms;
    while(!check()){
        if(Date.now() > deadline) throw new Error('timed out');
        await wait(20);
    }
};

const optionsOf = (port: number, extra: Partial<Options>): Options => ({
    host: '127.0.0.1', port, count: 2, mode: 'walk', name: 'Bot', radius: 10, ped: '0', ...extra
});

describe('bots on a real server', () => {
    let server: GameServer;
    let watcher: Bot;
    const swarms: Swarm[] = [];

    const seen = (name: string): SnapPlayer | undefined => [...watcher.players.values()].find((player) => player.n === name);

    beforeEach(async () => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', max: 16 }, silent);
        await server.start();
        watcher = new Bot('127.0.0.1', server.port, 'Watcher', silent);
        await watcher.join();
    });

    afterEach(async () => {
        for(const swarm of swarms.splice(0)) swarm.stop();
        watcher.close();
        await server.stop();
    });

    it('joins and walks around a given point', async () => {
        const swarm = new Swarm(optionsOf(server.port, { at: [100, 200, 30] }), silent);
        swarms.push(swarm);
        await swarm.start();

        expect(server.names).toEqual(['Watcher', 'Bot1', 'Bot2']);
        await until(() => Boolean(seen('Bot1') && seen('Bot2')));
        const bot = seen('Bot1')!;
        expect(Math.hypot(bot.p[0] - 100, bot.p[1] - 200)).toBeCloseTo(10, 0);
        expect(bot.a).toBe('walk');
    });

    it('cycles poses with their fields in pose mode', async () => {
        const swarm = new Swarm(optionsOf(server.port, { mode: 'pose', at: [0, 0, 0], count: 1 }), silent);
        swarms.push(swarm);
        await swarm.start();

        await until(() => seen('Bot1')?.a === 'crouch');
        expect(seen('Bot1')).toMatchObject({ a: 'crouch', sp: 0 });
    });

    it('follows a player and rides in their vehicle', async () => {
        const swarm = new Swarm(optionsOf(server.port, { mode: 'follow', near: 'watch' }), silent);
        swarms.push(swarm);
        await swarm.start();
        const send = (veh?: SnapPlayer['veh']) => watcher.send({ p: [5, 5, 1], h: 90, m: '1', a: 'run', sp: 4, veh });

        send();
        await until(() => seen('Bot2')?.a === 'run');
        expect(Math.hypot(seen('Bot2')!.p[0] - 5, seen('Bot2')!.p[1] - 5)).toBeCloseTo(2.5, 0);

        const timer = setInterval(() => send({ m: 'beef', p: [9, 9, 1], r: [0, 0, 90], s: -1 }), 50);
        try{
            await until(() => seen('Bot1')?.veh?.o === watcher.id);
        }finally{
            clearInterval(timer);
        }
        expect(seen('Bot1')!.veh).toMatchObject({ m: 'beef', o: watcher.id, s: 0 });
        expect(seen('Bot2')!.veh).toMatchObject({ o: watcher.id, s: 1 });
    });

    it('drives cars in pairs of driver and passenger', async () => {
        const swarm = new Swarm(optionsOf(server.port, { mode: 'drive', at: [0, 0, 0], vehicle: 'cafe' }), silent);
        swarms.push(swarm);
        await swarm.start();

        await until(() => Boolean(seen('Bot1')?.veh && seen('Bot2')?.veh));
        expect(seen('Bot1')!.veh).toMatchObject({ m: 'cafe', s: -1 });
        expect(seen('Bot2')!.veh).toMatchObject({ m: 'cafe', o: swarm.bots[0].id, s: 0 });
    });

    it('sends plausible vehicle extras from the driver and none from the passenger', async () => {
        const swarm = new Swarm(optionsOf(server.port, { mode: 'drive', at: [0, 0, 0], vehicle: 'cafe' }), silent);
        swarms.push(swarm);
        await swarm.start();

        await until(() => seen('Bot1')?.veh?.x?.c !== undefined);
        const x = seen('Bot1')!.veh!.x!;
        expect(x.pl).toBe('BOT0001');
        expect(x.sa).toBeGreaterThan(0);
        expect(x.ws).toBeCloseTo(14, 0);
        expect((x.l ?? 0) & 1).toBe(1);
        expect(seen('Bot2')!.veh!.x).toBeUndefined();
    });


    it('fights: bots shoot each other until someone dies', async () => {
        const hits: number[] = [];
        const deaths: number[] = [];
        server.onEvent((event) => {
            if(event.type === 'hit') hits.push(event.victim.id);
            if(event.type === 'death') deaths.push(event.victim.id);
        });
        const swarm = new Swarm(optionsOf(server.port, { mode: 'fight', count: 3, at: [0, 0, 0], radius: 5 }), silent);
        swarms.push(swarm);
        await swarm.start();

        await until(() => deaths.length > 0, 15_000);
        expect(hits.length).toBeGreaterThan(4);
        await until(() => swarm.bots.some((bot) => bot.kills > 0));
        await until(() => Boolean(watcher.players.size) && [...watcher.players.values()].some((player) => player.hp !== undefined));
    }, 20_000);

    it('records a real player and replays the route with bots', async () => {
        const session = new Session({ host: '127.0.0.1', port: server.port, near: 'watch' }, silent);
        await session.start();
        let x = 0;
        const driver = setInterval(() => watcher.send({ p: [x += 0.5, 100, 7], h: 270, m: '1', a: 'run', sp: 4 }), 33);
        await until(() => session.samples > 25, 6000);
        clearInterval(driver);
        const trace = session.stop();
        const path = join(mkdtempSync(join(tmpdir(), 'vimp-bots-')), 'route.json');
        saveTrace(path, trace);

        const swarm = new Swarm(optionsOf(server.port, { mode: 'replay', replay: path, count: 2 }), silent);
        swarms.push(swarm);
        await swarm.start();
        await until(() => Boolean(seen('Bot1') && seen('Bot2')));
        const [first, second] = [seen('Bot1')!, seen('Bot2')!];
        expect(first.p[1]).toBe(100);
        expect(first.p[2]).toBe(7);
        expect(first.h).toBe(270);
        expect(first.p[0]).toBeGreaterThan(0);
        expect(Math.abs(first.p[0] - second.p[0])).toBeGreaterThan(1);
    });

    it('leaves cleanly', async () => {
        const swarm = new Swarm(optionsOf(server.port, { at: [0, 0, 0] }), silent);
        await swarm.start();
        swarm.stop();

        await until(() => server.names.length === 1);
        expect(server.names).toEqual(['Watcher']);
    });
});
