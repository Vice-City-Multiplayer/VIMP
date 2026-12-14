import { defaultSettings } from '@vimp/server/shared/settings';
import GameServer from '@vimp/server/modules/relay/services/GameServer';
import Bot from '../Bot';
import Swarm from '../Swarm';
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

describe('binary bots', () => {
    let server: GameServer;
    let swarm: Swarm | null = null;

    beforeEach(async () => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', max: 16 }, silent);
        await server.start();
    });

    afterEach(async () => {
        swarm?.stop();
        await server.stop();
    });

    it('see each other over protocol v2 next to a JSON bot', async () => {
        const binary = new Bot('127.0.0.1', server.port, 'Watcher', silent, undefined, true, true);
        const json = new Bot('127.0.0.1', server.port, 'Plain', silent);
        await binary.join();
        await json.join();
        swarm = new Swarm({ host: '127.0.0.1', port: server.port, count: 2, mode: 'walk', name: 'Bot', radius: 10, ped: '1f', at: [100, 200, 30], binary: true }, silent);
        await swarm.start();

        await until(() => [...binary.players.values()].filter((player) => player.n.startsWith('Bot')).length === 2 && [...json.players.values()].filter((player) => player.n.startsWith('Bot')).length === 2);
        const fromBinary = [...binary.players.values()].find((player) => player.n === 'Bot1')!;
        const fromJson = [...json.players.values()].find((player) => player.n === 'Bot1')!;
        expect(fromBinary.a).toBe('walk');
        expect(Math.hypot(fromBinary.p[0] - 100, fromBinary.p[1] - 200)).toBeCloseTo(10, 0);
        expect(Math.hypot(fromJson.p[0] - fromBinary.p[0], fromJson.p[1] - fromBinary.p[1])).toBeLessThan(2);
        binary.close();
        json.close();
    });
});
