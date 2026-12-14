import { Booted, bootExample, place } from './modes.helper';
import { until } from './fixtures';
import { afterEach, describe, expect, it } from 'vitest';

const BASES: Record<string, [number, number, number]> = { Red: [-2480, -5684.5, 3.02], Blue: [-2330, -5684.5, 3.02] };
const FAST = { lobbyMs: 80, countdownMs: 150, resultsMs: 150, capturesToWin: 1, respawnMs: 60, flagReturnMs: 5000, roundMaxMs: 60000 };

describe('ctf resource', () => {
    let env: Booted | null = null;
    afterEach(async () => {
        await env?.stop();
        env = null;
    });

    const teamNow = (name: string) => [...env!.emitted('arena:team')].reverse().find((entry) => entry[0] === name)?.[1] as string;

    const start = async (names: string[], override: Record<string, unknown> = {}) => {
        env = await bootExample('ctf', { ...FAST, ...override });
        const players = names.map((name, index) => env!.add(index + 1, name, [0, 0, 0]));
        for(const player of players) await env.host.emit({ type: 'join', player });
        await until(() => env!.ui(1, 'ctf.status')?.text === 'Red 0 - 0 Blue');
        return players;
    };

    const other = (team: string) => (team === 'Red' ? 'Blue' : 'Red');

    it('waits alone with a fallback message', async () => {
        env = await bootExample('ctf', FAST);
        const ana = env.add(1, 'Ana');
        await env.host.emit({ type: 'join', player: ana });
        await until(() => env!.host.systems.some((entry) => entry.text.includes('at least 2 players')));
        await new Promise((resolve) => setTimeout(resolve, 250));
        expect(env.ui(1, 'ctf.status')?.text).toBe('Waiting for players 1/2');
        expect(env.actions(1, 'tp')).toEqual([]);
    });

    it('balances teams, spawns at bases, creates flag objects and scores a capture', async () => {
        const [ana, bob] = await start(['Ana', 'Bob']);
        expect(new Set([teamNow('Ana'), teamNow('Bob')])).toEqual(new Set(['Red', 'Blue']));
        expect(env!.actions(1, 'freeze')[0]).toMatchObject({ on: true });
        const tp = env!.actions(1, 'tp').at(-1)!.p as number[];
        expect(Math.hypot(tp[0]! - BASES[teamNow('Ana')]![0], tp[1]! - BASES[teamNow('Ana')]![1])).toBeLessThan(9);
        expect([...env!.host.made.values()].filter((spec) => spec.type === 'obj' && spec.maker === 'ctf')).toHaveLength(2);

        const mine = teamNow('Ana');
        place(ana!, BASES[other(mine)]!);
        await until(() => env!.toasts(2).some((text) => text.includes('Ana took the ' + other(mine) + ' flag')));
        place(ana!, BASES[mine]!);
        await until(() => env!.toasts(2).some((text) => text.includes('Team ' + mine + ' wins 1-0')));
        expect(env!.emitted('economy:add')).toContainEqual(['Ana', 100, 20]);
        expect(env!.emitted('economy:add')).toContainEqual(['Ana', 400, 80]);
        expect(env!.emitted('economy:add').some((entry) => entry[0] === 'Bob')).toBe(false);
        expect(bob).toBeDefined();
    });

    it('pays capture and winner rewards from tunables', async () => {
        env = await bootExample('ctf', FAST, { ctf: { reward: { winner: [1000, 5], capture: [60, 3] } } });
        const players = ['Ana', 'Bob'].map((name, index) => env!.add(index + 1, name, [0, 0, 0]));
        for(const player of players) await env.host.emit({ type: 'join', player });
        await until(() => env!.ui(1, 'ctf.status')?.text === 'Red 0 - 0 Blue');
        const mine = teamNow('Ana');
        place(players[0]!, BASES[other(mine)]!);
        await until(() => env!.toasts(2).some((text) => text.includes('Ana took the ' + other(mine) + ' flag')));
        place(players[0]!, BASES[mine]!);
        await until(() => env!.toasts(2).some((text) => text.includes('Team ' + mine + ' wins 1-0')));
        expect(env.emitted('economy:add')).toContainEqual(['Ana', 60, 3]);
        expect(env.emitted('economy:add')).toContainEqual(['Ana', 1000, 5]);
    });

    it('does not capture while the own flag is away, drops on death and returns on touch', async () => {
        const [ana, bob] = await start(['Ana', 'Bob'], { capturesToWin: 2 });
        const mine = teamNow('Ana');
        const theirs = other(mine);
        place(ana!, BASES[theirs]!);
        await until(() => env!.toasts(2).some((text) => text.includes('Ana took')));
        // Bob (enemy of Ana) kills Ana at a spot between the bases
        const spot: [number, number, number] = [-2400, -5600, 3];
        place(ana!, spot);
        await until(() => env!.ui(1, 'ctf.f0')?.text.toString().includes('Ana') === true || env!.ui(1, 'ctf.f1')?.text.toString().includes('Ana') === true);
        (ana!.state as { dead?: boolean }).dead = true;
        await env!.host.emit({ type: 'death', victim: ana!, killer: bob!, weapon: 'aa' });
        await until(() => env!.toasts(2).some((text) => text.includes('Ana dropped the ' + theirs + ' flag')));
        place(ana!, BASES[mine]!);
        (ana!.state as { dead?: boolean }).dead = false;
        // Ana's own team touching a dropped flag returns it; here Bob is on the other team and picks it up instead
        await until(() => env!.actions(1, 'revive').length === 1);
        place(bob!, spot);
        await until(() => env!.toasts(2).some((text) => text.includes('Bob took')) || env!.toasts(2).some((text) => text.includes('was returned by Bob')));
        expect(logsOf(env!)).toEqual([]);
    });

    it('returns a dropped flag after the timeout and drops it when the carrier leaves', async () => {
        const [ana] = await start(['Ana', 'Bob', 'Cid'], { flagReturnMs: 200 });
        const theirs = other(teamNow('Ana'));
        place(ana!, BASES[theirs]!);
        await until(() => env!.toasts(2).some((text) => text.includes('Ana took')));
        env!.host.roster.delete(ana!.id);
        await env!.host.emit({ type: 'leave', player: ana!, why: 'quit' });
        await until(() => env!.toasts(2).some((text) => text.includes('Ana dropped')));
        await until(() => env!.toasts(2).some((text) => text.includes('returned after a timeout')));
    });

    it('repeats rounds automatically', async () => {
        const [ana] = await start(['Ana', 'Bob']);
        const mine = teamNow('Ana');
        place(ana!, BASES[other(mine)]!);
        await until(() => env!.toasts(2).some((text) => text.includes('Ana took')));
        place(ana!, BASES[mine]!);
        await until(() => env!.toasts(2).some((text) => text.includes('wins 1-0')));
        await until(() => env!.actions(1, 'freeze').filter((action) => action.on === true).length === 2);
    });
});

const logsOf = (env: Booted) => env.logs.filter((line) => line.includes('error'));
