import { createScripting } from '..';
import Scripting from '../services/Scripting';
import FakeHost from './FakeHost';
import { makeRoot, until, writeResource } from './fixtures';
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';

const EXAMPLES = join(__dirname, '..', '..', '..', '..', '..', '..', '..', 'examples', 'resources');
const PROBE = `
    for(const name of ['economy:add', 'arena:team']){
        vimp.on(name, (...args) => console.log('EVENT ' + name + ' ' + JSON.stringify(args)));
    }
`;

type Json = Record<string, unknown>;

const harness = () => {
    const base = makeRoot();
    let runs = 0;
    let scripting: Scripting | undefined;
    const state = { host: new FakeHost(), logs: [] as string[], root: '' };

    const boot = async (resource: 'race' | 'arena', patch: Json, tunables?: Json) => {
        state.root = join(base, `run${++runs}`, 'resources');
        mkdirSync(state.root, { recursive: true });
        if(tunables !== undefined) writeFileSync(join(state.root, '..', 'tunables.json'), JSON.stringify(tunables));
        cpSync(join(EXAMPLES, resource), join(state.root, resource), { recursive: true });
        const dir = join(state.root, resource);
        const config = { ...JSON.parse(readFileSync(join(dir, 'config.json'), 'utf8')), ...patch };
        writeFileSync(join(dir, 'config.json'), JSON.stringify(config));
        const definition = JSON.parse(readFileSync(join(dir, 'resource.json'), 'utf8'));
        writeFileSync(join(dir, 'resource.json'), JSON.stringify({ ...definition, tickRate: 50 }));
        writeResource(state.root, 'probe', { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': PROBE });
        state.host = new FakeHost();
        state.logs = [];
        scripting = createScripting(state.host, state.root, (line) => state.logs.push(line), { callTimeoutMs: 500, loadTimeoutMs: 1000, eventTimeoutMs: 1000, tickRate: 50 });
        await scripting.start();
        return state;
    };

    const events = (name: string) => state.logs
        .map((line) => line.match(new RegExp(`EVENT ${name} (.*)$`)))
        .filter((match): match is RegExpMatchArray => match !== null)
        .map((match) => JSON.parse(match[1] as string) as unknown[]);

    const toasts = (id: number) => state.host.uis.flatMap((entry) => (entry.id === id && entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'toast' ? [entry.message.el.text] : []));
    const texts = (id: number) => state.host.uis.flatMap((entry) => (entry.id === id && entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'text' ? [entry.message.el.text] : []));
    const actions = (id: number, kind: string) => state.host.actions.filter((entry) => entry.id === id && entry.action.a === kind).map((entry) => entry.action as unknown as Json);
    const said = (text: string) => state.host.systems.some((entry) => entry.text.includes(text)) || state.host.chats.some((line) => line.includes(text));

    const stop = async () => {
        if(scripting !== undefined) await scripting.stop();
        scripting = undefined;
    };

    return { state, boot, events, toasts, texts, actions, said, stop, cleanup: () => rmSync(base, { recursive: true, force: true }) };
};

const command = async (state: { host: FakeHost }, id: number, text: string) => {
    const [name, ...args] = text.split(' ');
    const player = state.host.player(id);
    if(player === undefined) throw new Error('unknown player ' + id);
    await state.host.emit({ type: 'command', player, name: name as string, args });
};

const moveTo = (state: { host: FakeHost }, id: number, position: [number, number, number]) => {
    const player = state.host.player(id);
    if(player?.state) player.state.p = position;
};

describe('race resource', () => {
    const h = harness();
    afterAll(h.cleanup);
    afterEach(h.stop);

    const track = {
        name: 'Test Loop',
        vehicle: '18f25ac7',
        laps: 1,
        grid: [{ pos: [0, 0, 3], heading: 90 }, { pos: [4, 0, 3], heading: 90 }],
        checkpoints: [{ pos: [100, 0, 3], radius: 10 }, { pos: [200, 0, 3], radius: 10 }, { pos: [300, 0, 3], radius: 10 }]
    };
    const patch = { countdownStepMs: 40, respawnMs: 60, lobbyMs: 60000, finishTimeoutMs: 60000, hudMs: 50, tracks: [track] };

    const startRace = async (extra: Json = {}) => {
        const { host } = await h.boot('race', { ...patch, ...extra });
        await host.emit({ type: 'join', player: host.add(1, 'Ana', { p: [50, 50, 3], h: 0, m: 'abc', hp: 100 }) });
        await host.emit({ type: 'join', player: host.add(2, 'Bob', { p: [60, 60, 3], h: 0, m: 'abc', hp: 100 }) });
        await command(h.state, 1, 'race join');
        await command(h.state, 2, 'race join');
        return host;
    };

    it('runs the 5-4-3-2-1 countdown with freeze, grid placement and the vehicle', async () => {
        const host = await startRace({ minPlayers: 3, maxPlayers: 8 });
        await command(h.state, 1, 'race start');
        await until(() => h.toasts(1).includes('GO!'));

        expect(h.toasts(1).filter((text) => text !== 'GO!' && /^\d$/.test(text))).toEqual(['5', '4', '3', '2', '1']);
        expect(h.toasts(2)).toContain('GO!');
        expect(host.actions.filter((entry) => entry.id === 1 && entry.action.a === 'freeze').map((entry) => (entry.action as { on: boolean }).on)).toEqual([true, false]);
        expect(h.actions(1, 'tp')[0]).toMatchObject({ p: [0, 0, 3], h: 90 });
        expect(h.actions(2, 'tp')[0]).toMatchObject({ p: [4, 0, 3] });
        expect(h.actions(1, 'vehicle')[0]).toMatchObject({ m: '18f25ac7', p: [0, 0, 3], h: 90 });
    });

    it('starts the countdown by itself once the grid is full', async () => {
        const host = await startRace({ maxPlayers: 2 });
        await until(() => h.toasts(1).includes('GO!'));
        expect(host.actions.some((entry) => entry.action.a === 'freeze')).toBe(true);
    });

    it('rejects a join while the race is running', async () => {
        const host = await startRace();
        host.add(3, 'Cid');
        await until(() => h.toasts(1).includes('GO!'));
        await command(h.state, 3, 'race join');
        await until(() => h.said('A race is in progress'));
    });

    it('tracks checkpoints, laps, the HUD, finishing order, prizes and best times', async () => {
        const host = await startRace();
        await until(() => h.toasts(1).includes('GO!'));

        moveTo(h.state, 1, [105, 0, 3]);
        await until(() => h.toasts(1).includes('Checkpoint 1/3'));
        await until(() => h.texts(1).some((text) => text.startsWith('Checkpoint 2/3')));
        expect(h.texts(1).some((text) => /^Lap 1\/1$/.test(text))).toBe(true);
        expect(h.texts(1).some((text) => /^Position 1\/2$/.test(text))).toBe(true);
        expect(h.texts(2).some((text) => /^Position 2\/2$/.test(text))).toBe(true);

        // Skipping ahead does not count: checkpoint 3 while the next one is 2.
        moveTo(h.state, 1, [300, 0, 3]);
        await new Promise((resolve) => setTimeout(resolve, 150));
        expect(h.toasts(1)).not.toContain('Checkpoint 2/3');

        moveTo(h.state, 1, [200, 0, 3]);
        await until(() => h.toasts(1).includes('Checkpoint 2/3'));
        moveTo(h.state, 1, [300, 0, 3]);
        await until(() => h.said('Ana finished 1st'));
        await until(() => h.events('economy:add').length === 1);
        expect(h.events('economy:add')).toEqual([['Ana', 5000, 300]]);

        for(const [index, spot] of ([[100, 0, 3], [200, 0, 3], [300, 0, 3]] as [number, number, number][]).entries()){
            moveTo(h.state, 2, spot);
            await until(() => h.toasts(2).some((text) => text.startsWith(index === 2 ? 'Finished 2nd' : 'Checkpoint ' + (index + 1))));
        }
        await until(() => h.said('Race results - Test Loop'));
        await until(() => h.events('economy:add').length === 2);
        expect(h.events('economy:add')).toEqual([['Ana', 5000, 300], ['Bob', 3000, 200]]);
        expect(host.chats.some((line) => line.startsWith('1st: Ana'))).toBe(true);
        expect(host.chats.some((line) => line.startsWith('2nd: Bob'))).toBe(true);

        await command(h.state, 1, 'race top');
        await until(() => h.said('Top times - Test Loop'));
        const lines = host.systems.filter((entry) => entry.id === 1).map((entry) => entry.text);
        expect(lines.some((text) => /^1\. Ana \d+:\d\d\.\d{3}$/.test(text))).toBe(true);
        expect(lines.some((text) => text.startsWith('2. Bob '))).toBe(true);
        await h.stop();
        const saved = JSON.parse(readFileSync(join(h.state.root, '..', 'data', 'race.json'), 'utf8')) as Record<string, { name: string; ms: number }[]>;
        expect(saved['best:Test Loop']?.map((entry) => entry.name)).toEqual(['Ana', 'Bob']);
    });

    it('pays the prizes from tunables instead of config.json', async () => {
        const { host } = await h.boot('race', { ...patch }, { race: { prizes: [{ amount: 111, xp: 7 }, { amount: 22, xp: 3 }] } });
        await host.emit({ type: 'join', player: host.add(1, 'Ana', { p: [50, 50, 3], h: 0, m: 'abc', hp: 100 }) });
        await host.emit({ type: 'join', player: host.add(2, 'Bob', { p: [60, 60, 3], h: 0, m: 'abc', hp: 100 }) });
        await command(h.state, 1, 'race join');
        await command(h.state, 2, 'race join');
        await until(() => h.toasts(1).includes('GO!'));
        // changed while the race runs: the prize is read when somebody finishes
        writeFileSync(join(h.state.root, '..', 'tunables.json'), JSON.stringify({ race: { prizes: [{ amount: 333, xp: 9 }] } }));
        await until(() => h.state.logs.some((line) => line.includes('tunables: 1 changed')));
        for(const spot of [[100, 0, 3], [200, 0, 3], [300, 0, 3]] as [number, number, number][]){
            moveTo(h.state, 1, spot);
            await until(() => h.toasts(1).some((text) => text.startsWith('Checkpoint') || text.startsWith('Finished')));
            await new Promise((resolve) => setTimeout(resolve, 120));
        }
        await until(() => h.events('economy:add').length === 1);
        expect(h.events('economy:add')).toEqual([['Ana', 333, 9]]);
    });

    it('needs several laps and pays nothing for a solo race', async () => {
        const { host } = await h.boot('race', { ...patch, minPlayers: 1, minPlayersForPrize: 2, tracks: [{ ...track, laps: 2, checkpoints: [track.checkpoints[0]] }] });
        await host.emit({ type: 'join', player: host.add(1, 'Ana', { p: [50, 50, 3], h: 0, m: 'abc', hp: 100 }) });
        await command(h.state, 1, 'race join');
        await command(h.state, 1, 'race start');
        await until(() => h.toasts(1).includes('GO!'));
        moveTo(h.state, 1, [100, 0, 3]);
        await until(() => h.toasts(1).includes('Lap 2/2'));
        moveTo(h.state, 1, [500, 0, 3]);
        await new Promise((resolve) => setTimeout(resolve, 100));
        moveTo(h.state, 1, [100, 0, 3]);
        await until(() => h.said('Ana finished 1st'));
        expect(h.events('economy:add')).toEqual([]);
    });

    it('respawns the dead at the last checkpoint with a new vehicle', async () => {
        const host = await startRace();
        await until(() => h.toasts(1).includes('GO!'));
        moveTo(h.state, 1, [100, 0, 3]);
        await until(() => h.toasts(1).includes('Checkpoint 1/3'));
        const ana = host.player(1);
        if(ana === undefined) throw new Error('no player');
        await host.emit({ type: 'death', victim: ana, killer: null });
        await until(() => h.actions(1, 'revive').length === 1);

        expect(h.actions(1, 'revive')[0]).toMatchObject({ p: [100, 0, 3] });
        await until(() => h.actions(1, 'vehicle').length === 2);
        expect(h.actions(1, 'vehicle')[1]).toMatchObject({ m: '18f25ac7', p: [100, 0, 3] });
    });

    it('handles /race leave, a disconnect and ends the race when nobody is left', async () => {
        const host = await startRace();
        await until(() => h.toasts(1).includes('GO!'));
        await command(h.state, 2, 'race leave');
        await until(() => h.said('Bob left the race.'));
        expect(h.actions(2, 'freeze')).toHaveLength(2);

        const ana = host.player(1);
        if(ana === undefined) throw new Error('no player');
        await host.emit({ type: 'leave', player: ana, why: 'quit' });
        await until(() => h.state.host.systems.length > 0 && h.said('Bob left'));
        // The race is over: a new lobby can open for the same player.
        await host.emit({ type: 'join', player: ana });
        await command(h.state, 2, 'race join');
        await until(() => h.said('Race lobby open: Test Loop'));
        expect(h.state.host.chats.filter((line) => line.startsWith('Race lobby open')).length).toBe(2);
    });

    it('unfreezes a racer who leaves during the countdown', async () => {
        await startRace({ countdownStepMs: 300 });
        await command(h.state, 1, 'race start');
        await until(() => h.toasts(1).includes('5'));
        await command(h.state, 2, 'race leave');
        await until(() => h.actions(2, 'freeze').length === 2);
        expect(h.actions(2, 'freeze').map((action) => action.on)).toEqual([true, false]);
    });

    it('ignores invalid tracks and reports unknown ones', async () => {
        const { host } = await h.boot('race', { ...patch, tracks: [{ name: 'Bad', vehicle: 'zz', grid: [], checkpoints: [] }, track] });
        await host.emit({ type: 'join', player: host.add(1, 'Ana') });
        await command(h.state, 1, 'race tracks');
        await until(() => h.said('Tracks: Test Loop (1 lap(s))'));
        await command(h.state, 1, 'race join nowhere');
        await until(() => h.said('Unknown track'));
        expect(h.state.logs.some((line) => line.includes('ignoring an invalid track'))).toBe(true);
        expect(readdirSync(h.state.root)).toContain('race');
    });
});

describe('arena resource', () => {
    const h = harness();
    afterAll(h.cleanup);
    afterEach(h.stop);

    const far = { p: [900, 900, 3] as [number, number, number], h: 0, m: 'abc', hp: 100 };
    const dmPatch = {
        mode: 'deathmatch',
        respawnMs: 60,
        spawnProtectionMs: 0,
        roundEndMs: 200,
        hudMs: 50,
        safeZones: [{ name: 'Safe', pos: [0, 0, 3], radius: 20 }],
        deathmatch: { killsToWin: 3, spawns: [[500, 500, 3], [600, 600, 3]] }
    };

    const joinAll = async (ids: [number, string][]) => {
        for(const [id, name] of ids){
            const player = h.state.host.add(id, name, { ...far });
            await h.state.host.emit({ type: 'join', player });
            await command(h.state, id, 'arena join');
        }
    };

    const kill = async (killerId: number, victimId: number) => {
        const killer = h.state.host.player(killerId);
        const victim = h.state.host.player(victimId);
        if(killer === undefined || victim === undefined) throw new Error('unknown player');
        await h.state.host.emit({ type: 'death', victim, killer, weapon: 'aa' });
    };

    it('spawns at a configured point, arms the player and draws the HUD', async () => {
        await h.boot('arena', dmPatch);
        await joinAll([[1, 'Ana']]);
        await until(() => h.texts(1).some((text) => text.startsWith('Kills 0')));

        const spawn = h.actions(1, 'tp')[0] as { p: number[] };
        expect([[500, 500, 3], [600, 600, 3]]).toContainEqual(spawn.p);
        expect(h.actions(1, 'weapon')[0]).toMatchObject({ w: '1b06d571', ammo: 200 });
        expect(h.actions(1, 'strip')).toHaveLength(1);
        expect(h.texts(1).some((text) => text.startsWith('First to 3 kills'))).toBe(true);
    });

    it('scores kills, rewards them, announces streaks and ends the round with a win', async () => {
        await h.boot('arena', dmPatch);
        await joinAll([[1, 'Ana'], [2, 'Bob']]);
        await kill(1, 2);
        await until(() => h.toasts(1).includes('Ana killed Bob'));
        await until(() => h.events('economy:add').length === 1);
        expect(h.events('economy:add')).toEqual([['Ana', 150, 20]]);
        await kill(1, 2);
        await kill(1, 2);
        await until(() => h.said('Ana wins the deathmatch with 3 kills'));
        await until(() => h.events('economy:add').length === 4);

        expect(h.events('economy:add')).toEqual([['Ana', 150, 20], ['Ana', 200, 20], ['Ana', 250, 20], ['Ana', 1000, 100]]);
        expect(h.said('Ana is on a killing spree')).toBe(true);
        // Dead players respawn, and the next round starts from zero.
        await until(() => h.actions(2, 'revive').length >= 1);
        await until(() => h.toasts(1).includes('New round!'));
        await until(() => h.texts(1).some((text) => text.startsWith('Kills 0') && h.texts(1).length > 4));

        await command(h.state, 2, 'arena top');
        await until(() => h.said('Arena top 10'));
        expect(h.state.host.systems.some((entry) => entry.text === '1. Ana 3 / 0 / 1')).toBe(true);
        expect(h.state.host.systems.some((entry) => entry.text === '2. Bob 0 / 3 / 0')).toBe(true);
        await h.stop();
        const saved = JSON.parse(readFileSync(join(h.state.root, '..', 'data', 'arena.json'), 'utf8')) as { stats: Record<string, { kills: number }> };
        expect(saved.stats.Ana?.kills).toBe(3);
    });

    it('takes rewards and killsToWin from tunables and ends a round when the target is lowered', async () => {
        await h.boot('arena', { ...dmPatch, deathmatch: { killsToWin: 50, spawns: [[500, 500, 3]] } }, { arena: { rewards: { kill: 77, killXp: 5 } } });
        await joinAll([[1, 'Ana'], [2, 'Bob']]);
        await kill(1, 2);
        await until(() => h.events('economy:add').length === 1);
        expect(h.events('economy:add')).toEqual([['Ana', 77, 5]]);
        await kill(1, 2);
        await until(() => h.events('economy:add').length === 2);
        // two kills now meet a lowered target: the round ends without another kill
        writeFileSync(join(h.state.root, '..', 'tunables.json'), JSON.stringify({ arena: { killsToWin: 2, rewards: { kill: 77, killXp: 5 } } }));
        await until(() => h.said('Ana wins the deathmatch with 2 kills'));
    });

    it('does not count a kill of a protected player and heals the hit', async () => {
        await h.boot('arena', { ...dmPatch, spawnProtectionMs: 60000 });
        await joinAll([[1, 'Ana'], [2, 'Bob']]);
        const [ana, bob] = [h.state.host.player(1), h.state.host.player(2)];
        if(ana === undefined || bob === undefined) throw new Error('no players');
        await h.state.host.emit({ type: 'hit', attacker: ana, victim: bob, weapon: 'aa', damage: 30, head: false });
        await until(() => h.actions(2, 'health').some((action) => action.hp === 100));
        await kill(1, 2);
        await new Promise((resolve) => setTimeout(resolve, 150));
        expect(h.events('economy:add')).toEqual([]);
        await until(() => h.actions(2, 'revive').length === 1);
    });

    it('blocks damage in a safe zone (victim or attacker inside) but not outside', async () => {
        await h.boot('arena', dmPatch);
        await joinAll([[1, 'Ana'], [2, 'Bob']]);
        const [ana, bob] = [h.state.host.player(1), h.state.host.player(2)];
        if(ana === undefined || bob === undefined) throw new Error('no players');
        const hit = () => h.state.host.emit({ type: 'hit', attacker: ana, victim: bob, weapon: 'aa', damage: 30, head: false });

        await hit();
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(h.actions(2, 'health').filter((action) => action.hp === 100)).toHaveLength(1); // only the spawn heal

        moveTo(h.state, 2, [5, 5, 3]);
        await hit();
        await until(() => h.actions(2, 'health').filter((action) => action.hp === 100).length === 2);
        await kill(1, 2);
        await until(() => h.actions(2, 'revive').length === 1);
        await new Promise((resolve) => setTimeout(resolve, 100));
        expect(h.events('economy:add')).toEqual([]);

        moveTo(h.state, 2, [900, 900, 3]);
        moveTo(h.state, 1, [5, 5, 3]);
        const before = h.actions(2, 'health').length;
        await hit();
        await until(() => h.actions(2, 'health').length === before + 1);
    });

    it('removes a leaving player and clears the HUD', async () => {
        await h.boot('arena', { ...dmPatch, exit: [1, 2, 3] });
        await joinAll([[1, 'Ana'], [2, 'Bob']]);
        await command(h.state, 1, 'arena leave');
        await until(() => h.said('You left the arena.'));
        expect(h.actions(1, 'tp').pop()).toMatchObject({ p: [1, 2, 3] });
        expect(h.state.host.uis.some((entry) => entry.id === 1 && entry.message.t === 'ui' && entry.message.op === 'del' && entry.message.id === 'arena.board')).toBe(true);

        const bob = h.state.host.player(2);
        if(bob === undefined) throw new Error('no player');
        await h.state.host.emit({ type: 'leave', player: bob, why: 'quit' });
        await command(h.state, 1, 'arena join');
        await until(() => h.actions(1, 'weapon').length === 2);
        expect(h.state.logs.filter((line) => line.includes('error'))).toEqual([]);
    });

    describe('teams', () => {
        const teamPatch = {
            ...dmPatch,
            mode: 'teams',
            safeZones: [],
            teams: {
                winScore: 4,
                scoreTickMs: 100,
                pointsPerTick: 1,
                captureMs: 200,
                teams: [
                    { id: 'red', name: 'Red', color: 'ef4444ff', spawns: [[500, 500, 3]] },
                    { id: 'blue', name: 'Blue', color: '3b82f6ff', spawns: [[600, 600, 3]] }
                ],
                points: [{ name: 'Docks', pos: [0, 0, 3], radius: 10 }]
            }
        };

        const teamOf = (name: string) => (h.events('arena:team').find((entry) => entry[0] === name) as [string, string | null])[1];

        it('balances two teams, emits arena:team and rebalances after a leave', async () => {
            await h.boot('arena', teamPatch);
            await joinAll([[1, 'Ana'], [2, 'Bob'], [3, 'Cid'], [4, 'Dee']]);
            await until(() => h.events('arena:team').length === 4);
            const teams = [1, 2, 3, 4].map((id) => teamOf(['Ana', 'Bob', 'Cid', 'Dee'][id - 1] as string));
            expect(teams.filter((team) => team === 'red')).toHaveLength(2);
            expect(teams.filter((team) => team === 'blue')).toHaveLength(2);

            const names = ['Ana', 'Bob', 'Cid', 'Dee'];
            const same = names.filter((name) => teamOf(name) === teamOf('Ana'));
            for(const name of same){
                const id = names.indexOf(name) + 1;
                await command(h.state, id, 'arena leave');
            }
            // Both players of one team left: the two nulls are followed by one player moved over from the bigger team.
            await until(() => h.events('arena:team').length === 4 + 2 + 1);
            const later = h.events('arena:team').slice(4);
            expect(later.filter((entry) => entry[1] === null)).toHaveLength(2);
            const moved = later.filter((entry) => entry[1] !== null);
            expect(moved).toHaveLength(1);
            expect(moved[0]?.[1]).toBe(teamOf('Ana'));
            expect(names.filter((name) => !same.includes(name))).toContain(moved[0]?.[0]);
        });

        it('captures a point only when uncontested, then scores per held point and wins', async () => {
            await h.boot('arena', teamPatch);
            await joinAll([[1, 'Ana'], [2, 'Bob']]);
            await until(() => h.events('arena:team').length === 2);
            const ana = teamOf('Ana');
            const bob = teamOf('Bob');
            expect(ana).not.toBe(bob);

            moveTo(h.state, 1, [3, 3, 3]);
            moveTo(h.state, 2, [-3, 2, 3]);
            await new Promise((resolve) => setTimeout(resolve, 500));
            expect(h.toasts(1).some((text) => text.includes('captured'))).toBe(false);
            expect(h.texts(1).some((text) => text.includes('Docks: -'))).toBe(true);

            moveTo(h.state, 2, [900, 900, 3]);
            const anaName = ana === 'red' ? 'Red' : 'Blue';
            await until(() => h.toasts(1).includes(anaName + ' captured Docks'));
            await until(() => h.said('wins 4 to 0'));
            await until(() => h.events('economy:add').length === 1);
            expect(h.events('economy:add')).toEqual([['Ana', 1000, 100]]);
            expect(h.texts(2).some((text) => text.includes('(first to 4)'))).toBe(true);
        });

        it('does not count team kills and heals friendly fire', async () => {
            await h.boot('arena', { ...teamPatch });
            await joinAll([[1, 'Ana'], [2, 'Bob'], [3, 'Cid'], [4, 'Dee']]);
            await until(() => h.events('arena:team').length === 4);
            const names = ['Ana', 'Bob', 'Cid', 'Dee'];
            const mate = names.find((name) => name !== 'Ana' && teamOf(name) === teamOf('Ana')) as string;
            const mateId = names.indexOf(mate) + 1;
            const enemy = names.find((name) => teamOf(name) !== teamOf('Ana')) as string;
            const ana = h.state.host.player(1);
            const friend = h.state.host.player(mateId);
            if(ana === undefined || friend === undefined) throw new Error('no players');

            await h.state.host.emit({ type: 'hit', attacker: ana, victim: friend, weapon: 'aa', damage: 20, head: false });
            await until(() => h.actions(mateId, 'health').filter((action) => action.hp === 100).length === 2);
            await kill(1, mateId);
            await new Promise((resolve) => setTimeout(resolve, 100));
            expect(h.events('economy:add')).toEqual([]);

            await kill(1, names.indexOf(enemy) + 1);
            await until(() => h.events('economy:add').length === 1);
            expect(h.events('economy:add')[0]).toEqual(['Ana', 150, 20]);
        });
    });
});
