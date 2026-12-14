import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import GameServer from '../services/GameServer';
import { freeSeats, mergeExtras, occupantsOf, trackExtras } from '../services/vehicleExtras';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const veh = { m: 'ff', p: [1, 2, 3], r: [0, 0, 45] };

describe('vehicle extras logic', () => {
    it('merges deltas over what is known', () => {
        expect(mergeExtras({ c: [1, 2], bh: 900 }, { bh: 800, l: 1 })).toEqual({ c: [1, 2], bh: 800, l: 1 });
    });

    it('accumulates per vehicle model and forgets on exit', () => {
        const player = { vx: undefined } as never as Parameters<typeof trackExtras>[0];
        const first = trackExtras(player, { p: [0, 0, 0], h: 0, m: 'a', veh: { ...veh, x: { c: [1, 2], l: 1 } } } as never);
        expect(first.veh?.x).toEqual({ c: [1, 2], l: 1 });
        const second = trackExtras(player, { p: [0, 0, 0], h: 0, m: 'a', veh: { ...veh, x: { l: 3 } } } as never);
        expect(second.veh?.x).toEqual({ c: [1, 2], l: 3 });
        const swapped = trackExtras(player, { p: [0, 0, 0], h: 0, m: 'a', veh: { ...veh, m: 'ee', x: { l: 0 } } } as never);
        expect(swapped.veh?.x).toEqual({ l: 0 });
        trackExtras(player, { p: [0, 0, 0], h: 0, m: 'a' } as never);
        expect(player.vx).toBeUndefined();
    });

    it('lists occupants and free seats of an owner vehicle', () => {
        const players = [
            { id: 1, state: { p: [0, 0, 0], h: 0, m: 'a', veh: { ...veh, s: -1 } } },
            { id: 2, state: { p: [0, 0, 0], h: 0, m: 'a', veh: { ...veh, o: 1, s: 1 } } },
            { id: 3, state: { p: [0, 0, 0], h: 0, m: 'a', veh: { ...veh, o: 9, s: 0 } } },
            { id: 4, state: null }
        ] as never as Parameters<typeof occupantsOf>[0];
        const found = occupantsOf(players, 1);
        expect(found).toEqual([{ id: 1, seat: -1 }, { id: 2, seat: 1 }]);
        expect(freeSeats(found, 4)).toEqual([0, 2]);
    });
});

describe('vehicle extras on the wire', () => {
    let server: GameServer;
    const clients: FakeClient[] = [];

    const joined = async (name: string) => {
        const created = new FakeClient(server.port);
        clients.push(created);
        created.send({ t: 'hello', v: 1, name, pw: 'pw' });
        const welcome = await created.next('welcome');
        return { client: created, id: welcome.id };
    };

    beforeEach(async () => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, name: 'Test', max: 3, password: 'pw' }, () => undefined);
        await server.start();
    });

    afterEach(async () => {
        for(const each of clients.splice(0)) each.close();
        await server.stop();
    });

    it('relays the extras and keeps the earlier ones when a delta arrives', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');
        const x = { c: [3, 4], k: ['ff0000', '00ff00'], l: 5, d: 1, db: 2, wn: 4, ty: 3, bh: 900, eh: 800, e: true, sa: -0.5, ws: 12.5, hb: false, hn: true, pl: 'VIMP 01', lv: 2, ex: 6 };
        ana.client.send({ t: 'st', s: 1, st: { p: [1, 2, 3], h: 0, m: 'a', veh: { ...veh, x } } });
        const first = await bo.client.next('snap', (message) => message.pl[0]?.veh?.x !== undefined);
        expect(first.pl[0]?.veh?.x).toEqual(x);

        ana.client.send({ t: 'st', s: 2, st: { p: [1, 2, 3], h: 0, m: 'a', veh: { ...veh, x: { sa: 0.25 } } } });
        const second = await bo.client.next('snap', (message) => message.pl[0]?.veh?.x?.sa === 0.25);
        expect(second.pl[0]?.veh?.x).toEqual({ ...x, sa: 0.25 });
    });

    it('drops states whose extras are out of range', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');
        ana.client.send({ t: 'st', s: 1, st: { p: [1, 0, 0], h: 0, m: 'a' } });
        await bo.client.next('snap', (message) => message.pl[0]?.p[0] === 1);
        const bad = [{ sa: 2 }, { bh: 1001 }, { pl: 'TOOLONGPLATE' }, { k: ['zzzzzz', '000000'] }, { l: 255 }, { c: [300, 1] }, { ws: 999 }];
        bad.forEach((x, index) => ana.client.send({ t: 'st', s: 2 + index, st: { p: [9, 0, 0], h: 0, m: 'a', veh: { ...veh, x } } }));
        await expect(bo.client.next('snap', (message) => message.pl[0]?.p[0] === 9)).rejects.toThrow('no snap');
    });
});
