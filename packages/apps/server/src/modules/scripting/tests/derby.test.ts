import { Booted, bootExample, place } from './modes.helper';
import { until } from './fixtures';
import { afterEach, describe, expect, it } from 'vitest';

const C: [number, number, number] = [-2406.41, -5684.52, 3.02];
const FAST = { lobbyMs: 80, countdownMs: 200, graceMs: 0, outOfVehicleMs: 150, resultsMs: 150, roundMaxMs: 60000, arenaRadius: 90 };

describe('derby resource', () => {
    let env: Booted | null = null;
    afterEach(async () => {
        await env?.stop();
        env = null;
    });

    const start = async (names: string[], override: Record<string, unknown> = {}) => {
        env = await bootExample('derby', { ...FAST, ...override });
        const players = names.map((name, index) => env!.add(index + 1, name, C, {}));
        for(const player of players) await env.host.emit({ type: 'join', player });
        return players;
    };

    it('tells a lone player to wait and does not start a round', async () => {
        const [ana] = await start(['Ana']);
        await until(() => env!.host.systems.some((entry) => entry.text.includes('at least 2 players')));
        await new Promise((resolve) => setTimeout(resolve, 300));
        expect(env!.actions(ana!.id, 'vehicle')).toEqual([]);
        expect(env!.ui(1, 'derby.status')?.text).toBe('Waiting for players 1/2');
    });

    it('freezes on an arena ring, releases after the countdown and crowns the last survivor', async () => {
        const [ana, bob] = await start(['Ana', 'Bob']);
        await until(() => env!.actions(1, 'vehicle').length === 1 && env!.actions(2, 'vehicle').length === 1);
        const spots = [1, 2].map((id) => env!.actions(id, 'vehicle')[0]!.p as number[]);
        for(const spot of spots) expect(Math.hypot(spot[0]! - C[0], spot[1]! - C[1])).toBeCloseTo(45, 0);
        expect(spots[0]).not.toEqual(spots[1]);
        expect(env!.actions(1, 'freeze')[0]).toMatchObject({ on: true });
        await until(() => env!.actions(1, 'freeze').some((action) => action.on === false));
        await until(() => env!.ui(1, 'derby.status')?.text.toString().startsWith('Survivors: 2') === true);

        place(bob!, C, { eh: 0 });
        await until(() => env!.toasts(1).some((text) => text.includes('Ana wins')));
        expect(env!.toasts(2).some((text) => text.includes('You are out: car destroyed'))).toBe(true);
        expect(env!.emitted('economy:add')).toContainEqual(['Ana', 500, 100]);
        expect(env!.emitted('economy:add')).toContainEqual(['Bob', 50, 10]);
        await env!.command(ana!, 'derby');
        await until(() => env!.host.systems.some((entry) => entry.text.includes('Your wins: 1')));
    });

    it('pays tunable rewards and stretches a running countdown', async () => {
        env = await bootExample('derby', { ...FAST, countdownMs: 400 }, { derby: { reward: { winner: [900, 90] } } });
        const ana = env.add(1, 'Ana', C, {});
        const bob = env.add(2, 'Bob', C, {});
        for(const player of [ana, bob]) await env.host.emit({ type: 'join', player });
        await until(() => env!.actions(1, 'freeze').length === 1);
        // longer countdown set while it runs: it is not over after the original 400 ms
        env.setTunables({ derby: { countdownMs: 1500, reward: { winner: [900, 90] } } });
        await until(() => env!.logs.some((line) => line.includes('tunables: 1 changed')));
        await new Promise((resolve) => setTimeout(resolve, 700));
        expect(env.actions(1, 'freeze').some((action) => action.on === false)).toBe(false);
        await until(() => env!.actions(1, 'freeze').some((action) => action.on === false), 4000);
        place(bob, C, { eh: 0 });
        await until(() => env!.emitted('economy:add').length === 2);
        expect(env.emitted('economy:add')).toContainEqual(['Ana', 900, 90]);
        expect(env.emitted('economy:add')).toContainEqual(['Bob', 50, 10]);
    });

    it('eliminates players who stay out of the car or leave the arena', async () => {
        const [ana, bob, cid] = await start(['Ana', 'Bob', 'Cid']);
        await until(() => env!.ui(1, 'derby.status')?.text.toString().startsWith('Survivors: 3') === true);
        place(bob!, C, null);
        place(cid!, [C[0] + 500, C[1], C[2]]);
        await until(() => env!.toasts(3).some((text) => text.includes('left the arena')));
        await until(() => env!.toasts(2).some((text) => text.includes('left the car')));
        await until(() => env!.toasts(1).some((text) => text.includes('Ana wins')));
        expect(ana).toBeDefined();
    });

    it('lets the last player win when the rest leave mid round, then starts the next round', async () => {
        const [ana, bob] = await start(['Ana', 'Bob']);
        await until(() => env!.ui(1, 'derby.status')?.text.toString().startsWith('Survivors: 2') === true);
        env!.host.roster.delete(bob!.id);
        await env!.host.emit({ type: 'leave', player: bob!, why: 'quit' });
        await until(() => env!.toasts(1).some((text) => text.includes('Ana wins')));
        expect(env!.actions(ana!.id, 'vehicle').length).toBe(1);
        const carol = env!.add(3, 'Carol', C, {});
        await env!.host.emit({ type: 'join', player: carol });
        await until(() => env!.actions(1, 'vehicle').length === 2 && env!.actions(3, 'vehicle').length === 1);
    });

    it('cancels the countdown when players leave', async () => {
        const [, bob] = await start(['Ana', 'Bob'], { countdownMs: 1500 });
        await until(() => env!.actions(1, 'freeze').length === 1);
        env!.host.roster.delete(bob!.id);
        await env!.host.emit({ type: 'leave', player: bob!, why: 'quit' });
        await until(() => env!.actions(1, 'freeze').some((action) => action.on === false));
        await until(() => env!.toasts(1).some((text) => text.includes('cancelled')));
    });
});
