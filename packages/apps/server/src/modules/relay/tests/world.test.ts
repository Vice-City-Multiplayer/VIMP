import FakeClient from '../../../../tests/fake-client';
import { defaultSettings, settingsFrom } from '../../../shared/settings';
import GameServer from '../services/GameServer';
import WorldClock, { secondsOf } from '../services/world';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const NOON = 12 * 3600;
const MINUTE_MS = 60_000;
const WORLD_EVERY_MS = 5000;

const silent = () => undefined;

describe('world clock', () => {
    it('reads HH:MM as seconds since midnight', () => {
        expect(secondsOf('00:00')).toBe(0);
        expect(secondsOf('13:45')).toBe(13 * 3600 + 45 * 60);
    });

    it('holds a fixed time', () => {
        const world = new WorldClock({ time: '12:00' }, 0);

        expect(world.clockAt(10 * MINUTE_MS)).toBe(NOON);
        expect(world.messageAt(0)).toEqual({ t: 'world', clock: NOON, rate: 0 });
    });

    it('runs the clock at its speed and wraps at midnight', () => {
        const world = new WorldClock({ time: '23:30', speed: 30 }, 1000);

        expect(world.clockAt(1000 + MINUTE_MS / 2)).toBe(23 * 3600 + 45 * 60);
        expect(world.clockAt(1000 + 2 * MINUTE_MS)).toBe(30 * 60);
        expect(world.clockAt(1000 + MINUTE_MS)).toBe(0);
    });

    it('sends only what it overrides', () => {
        expect(new WorldClock({ weather: 'RAIN' }, 0).messageAt(0)).toEqual({ t: 'world', rate: 0, weather: 'RAIN' });
        expect(new WorldClock({ time: null, weather: null }, 0).active).toBe(false);
        expect(new WorldClock(null, 0).active).toBe(false);
    });
});

describe('world settings', () => {
    it('reads the world from server.json', () => {
        const world = { time: '08:15', speed: 30, weather: 'CLOUDS' };

        expect(settingsFrom(JSON.stringify({ world }), 'server.json').world).toEqual(world);
        expect(settingsFrom('{}', 'server.json').world).toBeNull();
    });

    it('refuses a time, speed or weather it cannot use', () => {
        expect(() => settingsFrom('{ "world": { "time": "24:00" } }', 'server.json')).toThrow(/world\.time/);
        expect(() => settingsFrom('{ "world": { "time": "8:00" } }', 'server.json')).toThrow(/world\.time/);
        expect(() => settingsFrom('{ "world": { "speed": -1 } }', 'server.json')).toThrow(/world\.speed/);
        expect(() => settingsFrom('{ "world": { "weather": "heavy rain" } }', 'server.json')).toThrow(/world\.weather/);
        expect(() => settingsFrom('{ "world": { "season": "winter" } }', 'server.json')).toThrow(/world\.season/);
    });
});

describe('world sync', () => {
    const server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', world: { time: '21:00', weather: 'THUNDER' } }, silent);
    const plain = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '' }, silent);

    beforeAll(async () => {
        await server.start();
        await plain.start();
    });

    afterAll(async () => {
        await server.stop();
        await plain.stop();
    });

    it('sends the world right after the welcome', async () => {
        const ana = new FakeClient(server.port);
        ana.send({ t: 'hello', v: 1, name: 'Ana' });

        await ana.next('welcome');
        expect(await ana.next('world')).toEqual({ t: 'world', clock: 21 * 3600, rate: 0, weather: 'THUNDER' });
        ana.close();
    });

    it('sends nothing when the world is left alone', async () => {
        const bo = new FakeClient(plain.port);
        bo.send({ t: 'hello', v: 1, name: 'Bo' });

        await bo.next('welcome');
        await expect(bo.next('world')).rejects.toThrow(/no world/);
        bo.close();
    });
});

describe('world refresh', () => {
    const server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', world: { weather: 'FOGGY' } }, silent);

    beforeAll(async () => {
        vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
        await server.start();
    });

    afterAll(async () => {
        await server.stop();
        vi.useRealTimers();
    });

    it('repeats the world every few seconds', async () => {
        const cy = new FakeClient(server.port);
        cy.send({ t: 'hello', v: 1, name: 'Cy' });
        await cy.next('world');

        vi.advanceTimersByTime(WORLD_EVERY_MS);
        expect(await cy.next('world')).toEqual({ t: 'world', rate: 0, weather: 'FOGGY' });
        cy.close();
    });
});
