import { pause, startKit, until } from './exampleKit';
import { describe, expect, it } from 'vitest';

type Kit = Awaited<ReturnType<typeof startKit>>;

const ADMIN = {
    admin: {
        'resource.json': JSON.stringify({ server: ['main.js'] }),
        'main.js': `
            const roles = { Ana: 'admin', Bob: 'mod', Cy: null };
            vimp.on('admin:isStaff', (id, name) => {
                if(name === 'Dan') return;
                vimp.emit('admin:staff', id, name, roles[name] ?? null);
            });
        `
    }
};

const FAST = { start: '08:00', resume: false, daySpeed: 0, nightSpeed: 0 };
const config = (time: object = FAST, weather: object = { mode: 'off' }) => ({ world: { time, weather, roles: { time: ['admin', 'mod'], weather: ['admin'] }, handshakeMs: 300 } });

const times = (kit: Kit) => kit.host.worlds.filter((change) => change.time !== undefined);
const weathers = (kit: Kit) => kit.host.worlds.filter((change) => change.weather !== undefined).map((change) => change.weather);

describe('world resource: clock', () => {
    it('sets the starting time and speed', async () => {
        const kit = await startKit({ resources: ['world'], config: config({ ...FAST, daySpeed: 30 }) });
        await until(() => times(kit).length === 1);
        expect(times(kit)[0]).toEqual({ time: '08:00', speed: 30 });
        await kit.stop();
    });

    it('changes the speed when night begins', async () => {
        const kit = await startKit({ resources: ['world'], config: config({ start: '20:59', resume: false, daySpeed: 60, nightSpeed: 120, nightStart: '21:00', nightEnd: '05:00' }) });
        await until(() => times(kit).length >= 2, 4000);
        expect(times(kit)[0]).toEqual({ time: '20:59', speed: 60 });
        expect(times(kit)[1]?.speed).toBe(120);
        expect(times(kit)[1]?.time).toMatch(/^21:0[01]$/);
        await kit.stop();
    });

    it('starts at night with the night speed', async () => {
        const kit = await startKit({ resources: ['world'], config: config({ start: '23:30', resume: false, daySpeed: 10, nightSpeed: 90 }) });
        await until(() => times(kit).length === 1);
        expect(times(kit)[0]).toEqual({ time: '23:30', speed: 90 });
        await kit.stop();
    });
});

describe('world resource: staff commands', () => {
    const boot = async (weather: object = { mode: 'off' }) => {
        const kit = await startKit({ resources: ['world'], watch: ['admin:isStaff', 'admin:staff'], config: config(FAST, weather), extra: ADMIN });
        await kit.join(1, 'Ana');
        await kit.join(2, 'Bob');
        await kit.join(3, 'Cy');
        await kit.join(4, 'Dan');
        await until(() => times(kit).length === 1);
        return kit;
    };

    it('lets anybody read the time but asks admin before a change', async () => {
        const kit = await boot();
        await kit.command(3, 'time');
        await until(() => kit.said(3).some((line) => line.startsWith('Time 08:00 (day, speed 0)')));
        expect(kit.events('admin:isStaff')).toEqual([]);

        await kit.command(1, 'time', '14:30');
        await until(() => times(kit).length === 2);
        expect(times(kit)[1]).toEqual({ time: '14:30', speed: 0 });
        expect(kit.events('admin:isStaff')).toHaveLength(1);
        expect(kit.events('admin:isStaff')[0]?.[1]).toBe('Ana');
        expect(kit.events('admin:staff')[0]?.[2]).toBe('admin');
        expect(kit.host.chats).toContain('Time set to 14:30 by Ana');

        // a mod may change the time (roles.time), the preset words work
        await kit.command(2, 'time', 'midnight');
        await until(() => times(kit).length === 3);
        expect(times(kit)[2]?.time).toBe('00:00');
        await kit.stop();
    });

    it('denies players without a role and treats silence as a no', async () => {
        const kit = await boot();
        await kit.command(3, 'time', '12:00');
        await until(() => kit.said(3).includes('You are not allowed to do that.'));
        await kit.command(4, 'time', '12:00');
        await until(() => kit.said(4).some((line) => line.startsWith('Cannot check your permissions')));
        await pause(200);
        expect(times(kit)).toHaveLength(1);
        // wrong role for the weather command (admin only)
        await kit.command(2, 'weather', 'rain');
        await until(() => kit.said(2).includes('You are not allowed to do that.'));
        expect(weathers(kit)).toEqual([]);
        await kit.stop();
    });

    it('rejects bad input without asking the admin resource', async () => {
        const kit = await boot();
        await kit.command(1, 'time', '25:99');
        await kit.command(1, 'time', 'speed', 'fast');
        await kit.command(1, 'weather', 'nonsense');
        await until(() => kit.said(1).length === 3);
        expect(kit.said(1)[0]).toMatch(/^Usage: \/time/);
        expect(kit.said(1)[1]).toMatch(/^Usage: \/time speed/);
        expect(kit.said(1)[2]).toBe('Unknown weather. Try /weather list');
        expect(kit.events('admin:isStaff')).toEqual([]);
        await kit.stop();
    });

    it('freezes, resumes and changes the speed', async () => {
        const kit = await boot();
        await kit.command(1, 'time', 'speed', '45', '90');
        await until(() => times(kit).length === 2);
        expect(times(kit)[1]?.speed).toBe(45);
        await kit.command(1, 'time', 'freeze');
        await until(() => times(kit).length === 3);
        expect(times(kit)[2]?.speed).toBe(0);
        await kit.command(1, 'time', 'resume');
        await until(() => times(kit).length === 4);
        expect(times(kit)[3]?.speed).toBe(45);
        await kit.stop();
    });

    it('holds a weather until /weather auto', async () => {
        const kit = await boot({ mode: 'random', initial: 'CLEAR', types: { CLEAR: 1, RAIN: 1 }, minMs: 1000, maxMs: 1000 });
        await until(() => weathers(kit).length === 1);
        expect(weathers(kit)).toEqual(['CLEAR']);
        await kit.command(1, 'weather', 'thunder');
        await until(() => weathers(kit).length === 2);
        expect(weathers(kit)[1]).toBe('THUNDER');
        await pause(1500);
        expect(weathers(kit)).toHaveLength(2);
        await kit.command(1, 'weather');
        await until(() => kit.said(1).includes('Weather: THUNDER (held by staff)'));
        await kit.command(1, 'weather', 'auto');
        await until(() => weathers(kit).length === 3, 3000);
        expect(['CLEAR', 'RAIN']).toContain(weathers(kit)[2]);
        await kit.stop();
    });
});

describe('world resource: weather draws', () => {
    it('draws by weight, skipping the current, invalid names and zero weights', async () => {
        const kit = await startKit({
            resources: ['world'],
            config: config(FAST, { mode: 'random', initial: 'A', types: { A: 1, B: 1, C: 2, 'BAD NAME': 5, D: 0, E: -1 }, minMs: 1000, maxMs: 1000 }),
            prelude: { world: 'Math.random = () => 0;' }
        });
        await until(() => weathers(kit).length >= 4, 5000);
        // the first allowed entry that is not the current one, every time
        expect(weathers(kit).slice(0, 4)).toEqual(['A', 'B', 'A', 'B']);
        await kit.stop();
    });

    it('draws the last entry for a roll near 1 and keeps a long run valid', async () => {
        const kit = await startKit({
            resources: ['world'],
            config: config(FAST, { mode: 'random', initial: 'B', types: { A: 1, B: 1, C: 2 }, minMs: 1000, maxMs: 1000 }),
            prelude: { world: 'Math.random = () => 0.999;' }
        });
        await until(() => weathers(kit).length >= 3, 5000);
        expect(weathers(kit).slice(0, 3)).toEqual(['B', 'C', 'B']);
        await kit.stop();
    });

    it('uses a random draw when no initial weather is set', async () => {
        const kit = await startKit({
            resources: ['world'],
            config: config(FAST, { mode: 'random', initial: '', types: { A: 3, B: 1 }, minMs: 1000, maxMs: 1000 }),
            prelude: { world: 'Math.random = () => 0.8;' }
        });
        await until(() => weathers(kit).length >= 1);
        // 0.8 * 4 = 3.2 >= 3, so B
        expect(weathers(kit)[0]).toBe('B');
        await kit.stop();
    });

    it('follows a schedule on the game clock, drawing within an entry, and wraps over midnight', async () => {
        const schedule = [{ at: '05:00', weather: 'FOGGY' }, { at: '08:00', weather: { CLEAR: 1, RAIN: 0 } }];
        const kit = await startKit({ resources: ['world'], config: config({ start: '07:59', resume: false, daySpeed: 60, nightSpeed: 60 }, { mode: 'schedule', schedule }) });
        await until(() => weathers(kit).length >= 2, 5000);
        expect(weathers(kit).slice(0, 2)).toEqual(['FOGGY', 'CLEAR']);
        await kit.stop();

        const early = await startKit({ resources: ['world'], config: config({ ...FAST, start: '03:00' }, { mode: 'schedule', schedule }) });
        await until(() => weathers(early).length >= 1);
        expect(weathers(early)[0]).toBe('CLEAR');
        await early.stop();
    });
});

describe('world resource: persistence', () => {
    it('resumes the clock saved by the last run', async () => {
        const kit = await startKit({ resources: ['world'], config: config({ start: '08:00', resume: true, daySpeed: 0, nightSpeed: 0 }), extra: ADMIN });
        await kit.join(1, 'Ana');
        await kit.command(1, 'time', '14:30');
        await until(() => times(kit).length === 2);
        await kit.stop(true);
        const again = await startKit({ resources: ['world'], base: kit.base });
        await until(() => times(again).length >= 1);
        expect(times(again)[0]?.time).toBe('14:30');
        expect(again.logs.filter((line) => line.includes('error'))).toEqual([]);
        await again.stop();
    });
});

describe('world resource: tunables', () => {
    it('starts with the tuned speed and applies a new speed while running', async () => {
        const kit = await startKit({ resources: ['world'], config: config({ ...FAST, daySpeed: 30 }), tunables: { world: { time: { daySpeed: 45 } } } });
        await until(() => times(kit).length === 1);
        expect(times(kit)[0]).toEqual({ time: '08:00', speed: 45 });
        kit.setTunables({ world: { time: { daySpeed: 12 } } });
        await until(() => times(kit).length === 2);
        expect(times(kit)[1]?.speed).toBe(12);
        await kit.stop();
    });

    it('draws weather with tuned weights and picks up a new window', async () => {
        const weather = { mode: 'random', initial: 'CLEAR', minMs: 3000000, maxMs: 3000000, types: { CLEAR: 1, RAIN: 1 } };
        const kit = await startKit({ resources: ['world'], config: config(FAST, weather), tunables: { world: { weather: { types: { CLEAR: 0, RAIN: 0, FOGGY: 5 } } } } });
        await until(() => weathers(kit).length === 1);
        expect(weathers(kit)).toEqual(['CLEAR']);
        // the 50 minute wait is cut short by the new window, and only FOGGY has a weight
        kit.setTunables({ world: { weather: { minMs: 1000, maxMs: 1000, types: { CLEAR: 0, RAIN: 0, FOGGY: 5 } } } });
        await until(() => weathers(kit).length === 2, 5000);
        expect(weathers(kit)[1]).toBe('FOGGY');
        await kit.stop();
    });
});
