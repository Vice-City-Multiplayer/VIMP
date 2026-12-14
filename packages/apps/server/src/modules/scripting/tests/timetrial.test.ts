import { Booted, bootExample, place } from './modes.helper';
import { until } from './fixtures';
import { afterEach, describe, expect, it } from 'vitest';

const TRACKS = [{ id: 'test', name: 'Test Track', vehicle: 'abc', start: [0, 0, 0], heading: 45, radius: 10, checkpoints: [[100, 0, 0], [200, 0, 0]] }];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('timetrial resource', () => {
    let env: Booted | null = null;
    afterEach(async () => {
        await env?.stop();
        env = null;
    });

    const start = async (names: string[] = ['Ana'], override: Record<string, unknown> = {}) => {
        env = await bootExample('timetrial', { countdownMs: 150, timeoutMs: 60000, tracks: TRACKS, ...override });
        const players = names.map((name, index) => env!.add(index + 1, name, [-500, index * 500, 0]));
        for(const player of players) await env.host.emit({ type: 'join', player });
        return players;
    };
    const run = async (id: number, player: ReturnType<Booted['add']>, between = 0) => {
        await env!.command(player, 'tt', ['test']);
        await until(() => env!.actions(id, 'freeze').some((action) => action.on === false) && env!.ui(id, 'tt.time')?.text !== 'Ready');
        place(player, [100, 0, 0]);
        await wait(between);
        place(player, [200, 0, 0]);
    };
    const gotToast = (id: number, text: string) => until(() => env!.toasts(id).some((entry) => entry.includes(text)));

    it('rewards from tunables with the config values as fallback', async () => {
        env = await bootExample('timetrial', { countdownMs: 150, timeoutMs: 60000, tracks: TRACKS }, { timetrial: { reward: { finish: [7, 1], globalBest: [9, 2] } } });
        const ana = env.add(1, 'Ana', [-500, 0, 0]);
        await env.host.emit({ type: 'join', player: ana });
        await run(1, ana, 30);
        await until(() => env!.emitted('economy:add').length === 3);
        expect(env.emitted('economy:add')).toEqual([['Ana', 7, 1], ['Ana', 150, 30], ['Ana', 9, 2]]);
    });

    it('shows a menu and starts a run with vehicle, freeze countdown and release', async () => {
        const [ana] = await start();
        await env!.command(ana!, 'tt');
        await until(() => env!.ui(1, 'tt')?.k === 'menu');
        expect(env!.ui(1, 'tt')?.items).toEqual(['Test Track', 'Records', 'Quit run']);
        await env!.host.emit({ type: 'ui', player: ana!, id: 'tt', item: 0 });
        await until(() => env!.actions(1, 'vehicle').length === 1);
        expect(env!.actions(1, 'vehicle')[0]).toMatchObject({ m: 'abc', p: [0, 0, 0], h: 45 });
        expect(env!.actions(1, 'freeze')[0]).toMatchObject({ on: true });
        await until(() => env!.actions(1, 'freeze').some((action) => action.on === false));
        await gotToast(1, 'GO!');
    });

    it('records first time as personal and global best and rewards it', async () => {
        const [ana] = await start();
        await run(1, ana!, 30);
        await gotToast(1, 'first time set');
        expect(env!.toasts(1).some((text) => text.includes('NEW RECORD'))).toBe(true);
        await until(() => env!.emitted('economy:add').length === 3);
        expect(env!.emitted('economy:add').map((entry) => entry[1])).toEqual([100, 150, 500]);
        await env!.command(ana!, 'tt', ['best']);
        await until(() => env!.host.systems.some((entry) => entry.text.includes('Test Track: you 0:0')));
    });

    it('shows a delta against the personal best and keeps the faster time', async () => {
        const [ana] = await start();
        await run(1, ana!, 400);
        await gotToast(1, 'first time set');
        place(ana!, [-500, 0, 0]);
        await env!.command(ana!, 'tt', ['test']);
        await until(() => env!.ui(1, 'tt.time')?.text !== 'Ready' && env!.ui(1, 'tt.time') !== undefined);
        await until(() => String(env!.ui(1, 'tt.delta')?.text).includes('(best 0:00.'));
        place(ana!, [100, 0, 0]);
        await until(() => env!.toasts(1).filter((text) => text.includes('Checkpoint 1/2')).length === 2);
        place(ana!, [200, 0, 0]);
        await until(() => env!.toasts(1).some((text) => text.includes('new personal best')));
    });

    it('does not take the record from a faster player', async () => {
        const [ana, bob] = await start(['Ana', 'Bob']);
        await run(1, ana!, 10);
        await gotToast(1, 'NEW RECORD');
        await run(2, bob!, 400);
        await gotToast(2, 'first time set');
        expect(env!.toasts(2).some((text) => text.includes('NEW RECORD'))).toBe(false);
    });

    it('cancels on quit, death, timeout and unknown tracks, and drops runs of leavers', async () => {
        const [ana, bob] = await start(['Ana', 'Bob'], { timeoutMs: 400 });
        await env!.command(ana!, 'tt', ['nowhere']);
        await until(() => env!.host.systems.some((entry) => entry.text.includes('Unknown track. Tracks: test')));
        await env!.command(ana!, 'tt', ['test']);
        await env!.command(ana!, 'tt', ['quit']);
        await until(() => env!.host.systems.some((entry) => entry.text.includes('Run cancelled.')));
        expect(env!.actions(1, 'freeze').at(-1)).toMatchObject({ on: false });
        await env!.command(ana!, 'tt', ['test']);
        await until(() => env!.ui(1, 'tt.time')?.text !== 'Ready');
        (ana!.state as { dead?: boolean }).dead = true;
        await until(() => env!.host.systems.some((entry) => entry.text.includes('you died')));
        await env!.command(bob!, 'tt', ['test']);
        await until(() => env!.host.systems.some((entry) => entry.id === 2 && entry.text.includes('time limit')));
        await env!.command(bob!, 'tt', ['test']);
        env!.host.roster.delete(2);
        await env!.host.emit({ type: 'leave', player: bob!, why: 'quit' });
        await wait(150);
        expect(env!.logs.filter((line) => line.includes('error'))).toEqual([]);
    });
});
