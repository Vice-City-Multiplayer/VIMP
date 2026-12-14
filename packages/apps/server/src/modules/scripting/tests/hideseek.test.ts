import { Booted, bootExample, place } from './modes.helper';
import { until } from './fixtures';
import { afterEach, describe, expect, it } from 'vitest';

const FAST = { lobbyMs: 80, headStartMs: 250, roundMs: 60000, resultsMs: 150, hintEveryMs: 100, hintWhenLeftMs: 0 };

describe('hideseek resource', () => {
    let env: Booted | null = null;
    afterEach(async () => {
        await env?.stop();
        env = null;
    });

    const start = async (names: string[], override: Record<string, unknown> = {}) => {
        env = await bootExample('hideseek', { ...FAST, ...override });
        const players = names.map((name, index) => env!.add(index + 1, name, [index * 100, 0, 0]));
        for(const player of players) await env.host.emit({ type: 'join', player });
        return players;
    };
    const seekerOf = (ids: number[]) => ids.find((id) => env!.toasts(id).some((text) => text.startsWith('You seek.')));
    const released = async () => {
        await until(() => env!.ui(1, 'hs.status')?.text.toString().startsWith('Hiders:') === true);
    };

    it('tells a lone player to wait', async () => {
        env = await bootExample('hideseek', FAST);
        await env.host.emit({ type: 'join', player: env.add(1, 'Ana') });
        await until(() => env!.host.systems.some((entry) => entry.text.includes('at least 2 players')));
        await new Promise((resolve) => setTimeout(resolve, 250));
        expect(env.ui(1, 'hs.status')?.text).toBe('Waiting for players 1/2');
    });

    it('lengthens a running head start when the tunable changes', async () => {
        await start(['Ana', 'Bob'], { headStartMs: 400 });
        await until(() => seekerOf([1, 2]) !== undefined);
        env!.setTunables({ hideseek: { headStartMs: 1600 } });
        await until(() => env!.logs.some((line) => line.includes('tunables: 1 changed')));
        await new Promise((resolve) => setTimeout(resolve, 700));
        expect(env!.ui(1, 'hs.status')?.text.toString().startsWith('Hiders:')).toBe(false);
        await released();
    });

    it('freezes and blinds the seeker during the head start, then releases them', async () => {
        await start(['Ana', 'Bob']);
        await until(() => seekerOf([1, 2]) !== undefined);
        const seeker = seekerOf([1, 2])!;
        const hider = 3 - seeker;
        expect(env!.ui(seeker, 'hs.blind')).toMatchObject({ k: 'rect', w: 1, h: 1 });
        expect(env!.actions(seeker, 'freeze')[0]).toMatchObject({ on: true });
        expect(env!.actions(hider, 'freeze')).toEqual([]);
        expect(env!.actions(hider, 'tp')).toHaveLength(1);
        await released();
        expect(env!.actions(seeker, 'freeze').at(-1)).toMatchObject({ on: false });
        expect(env!.host.uis.some((entry) => entry.id === seeker && entry.message.t === 'ui' && entry.message.op === 'del' && entry.message.id === 'hs.blind')).toBe(true);
    });

    it('finds a hider by proximity, who becomes a seeker, and the last found hider wins', async () => {
        const players = await start(['Ana', 'Bob']);
        await until(() => seekerOf([1, 2]) !== undefined);
        const seeker = seekerOf([1, 2])!;
        const hider = 3 - seeker;
        await released();
        place(players[seeker - 1]!, [10, 10, 3]);
        place(players[hider - 1]!, [11, 10, 3]);
        const hiderName = players[hider - 1]!.name;
        await until(() => env!.toasts(seeker).some((text) => text.includes(hiderName + ' was found by')));
        await until(() => env!.toasts(seeker).some((text) => text.includes(hiderName + ' wins')));
        expect(env!.emitted('economy:add')).toContainEqual([hiderName, 300, 60]);
        expect(env!.emitted('economy:add')).toContainEqual([players[seeker - 1]!.name, 50, 10]);
    });

    it('finds a hider by a hit and keeps playing while hiders remain', async () => {
        const players = await start(['Ana', 'Bob', 'Cid']);
        await until(() => seekerOf([1, 2, 3]) !== undefined);
        const seeker = seekerOf([1, 2, 3])!;
        await released();
        const hiders = [1, 2, 3].filter((id) => id !== seeker);
        await env!.host.emit({ type: 'hit', attacker: players[seeker - 1]!, victim: players[hiders[0]! - 1]!, weapon: 'aa', damage: 5, head: false });
        await until(() => env!.toasts(seeker).some((text) => text.includes('was found by')));
        await until(() => env!.ui(1, 'hs.status')?.text.toString().startsWith('Hiders: 1') === true);
        expect(env!.toasts(hiders[0]!).some((text) => text.includes('seeker now'))).toBe(true);
    });

    it('sends distance hints and lets the remaining hiders win when time is up', async () => {
        const players = await start(['Ana', 'Bob'], { roundMs: 700, hintWhenLeftMs: 600, hintEveryMs: 100 });
        await until(() => seekerOf([1, 2]) !== undefined);
        const seeker = seekerOf([1, 2])!;
        await released();
        place(players[seeker - 1]!, [100, 0, 3]);
        place(players[2 - seeker]!, [150, 0, 3]);
        await until(() => env!.toasts(seeker).some((text) => /Hint: nearest hider is 50 m away/.test(text)));
        const hiderName = players[2 - seeker]!.name;
        await until(() => env!.toasts(seeker).some((text) => text.includes(hiderName + ' wins! time is up')));
    });

    it('promotes a hider when the seeker leaves', async () => {
        const players = await start(['Ana', 'Bob', 'Cid']);
        await until(() => seekerOf([1, 2, 3]) !== undefined);
        const first = seekerOf([1, 2, 3])!;
        await released();
        env!.host.roster.delete(first);
        await env!.host.emit({ type: 'leave', player: players[first - 1]!, why: 'quit' });
        await until(() => [1, 2, 3].some((id) => id !== first && env!.toasts(id).some((text) => text.includes('seeker now'))));
        // time to end the round by finding the last hider: the new seeker walks into them
        const rest = [1, 2, 3].filter((id) => id !== first);
        const newSeeker = rest.find((id) => env!.toasts(id).some((text) => text.includes('seeker now')))!;
        const other = rest.find((id) => id !== newSeeker)!;
        place(players[newSeeker - 1]!, [5, 5, 3]);
        place(players[other - 1]!, [5, 6, 3]);
        await until(() => env!.toasts(newSeeker).some((text) => text.includes('wins')));
        expect(env!.logs.filter((line) => line.includes('error'))).toEqual([]);
    });

    it('rotates the seeker between rounds', async () => {
        const players = await start(['Ana', 'Bob']);
        const seekCount = (id: number) => env!.toasts(id).filter((text) => text.startsWith('You seek.')).length;
        await until(() => seekerOf([1, 2]) !== undefined);
        const first = seekerOf([1, 2])!;
        await released();
        place(players[0]!, [10, 10, 3]);
        place(players[1]!, [10, 11, 3]);
        await until(() => env!.toasts(1).some((text) => text.includes('wins')));
        place(players[0]!, [0, 0, 3]);
        place(players[1]!, [300, 0, 3]);
        await until(() => seekCount(3 - first) === 1);
        expect(seekCount(first)).toBe(1);
    });
});
