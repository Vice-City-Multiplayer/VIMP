import { pause, startKit, until } from './exampleKit';
import { describe, expect, it } from 'vitest';

const WATCH = ['economy:add'];

type Kit = Awaited<ReturnType<typeof startKit>>;

const toasts = (kit: Kit, id: number) => kit.host.uis
    .filter((entry) => entry.id === id && entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'toast')
    .map((entry) => (entry.message as { el: { text: string } }).el.text);

const at = (p: [number, number, number]) => ({ p, h: 0, m: 'abc', hp: 100 });

const LOOT = { enabled: true, intervalMs: [300, 300], lifetimeMs: 5000, radius: 5, money: [150, 150], xp: [12, 12], spots: [{ name: 'Dock', p: [100, 100, 10], hint: 'near the old docks' }] };
const NO_HUNT = { enabled: false };
const NO_LOOT = { enabled: false };
const seed = { events: 'Math.random = () => 0;' };

describe('events resource: loot drops', () => {
    it('lets the nearest player inside the radius take the drop, once', async () => {
        const kit = await startKit({ resources: ['events'], watch: WATCH, config: { events: { loot: LOOT, hunt: NO_HUNT } } });
        await kit.join(1, 'Ana', at([1, 2, 3]));
        await kit.join(2, 'Bob', at([103, 100, 10]));
        await kit.join(3, 'Cy', at([101, 100, 10]));
        await until(() => kit.host.made.size === 1 || kit.events('economy:add').length > 0);
        await kit.waitEvents('economy:add', 1);
        expect(kit.events('economy:add')).toEqual([['Cy', 150, 12]]);
        expect(kit.host.made.size).toBe(0);
        await pause(150);
        expect(kit.events('economy:add')).toHaveLength(1);
        expect(toasts(kit, 1).some((text) => text.includes('near the old docks'))).toBe(true);
        expect(toasts(kit, 1)).toContain('Cy took the loot drop');
        expect(toasts(kit, 3).some((text) => text.startsWith('You took the loot: +150 money, +12 xp'))).toBe(true);
        expect(kit.host.chats.some((line) => line.includes('near the old docks'))).toBe(true);
        expect(kit.logs.filter((line) => line.includes('error'))).toEqual([]);
        await kit.stop();
    });

    it('places an object at the spot, ignores far and dead players and lets it expire', async () => {
        const kit = await startKit({ resources: ['events'], watch: WATCH, config: { events: { loot: { ...LOOT, lifetimeMs: 1000, radius: 3 }, hunt: NO_HUNT } } });
        await kit.join(1, 'Ana', at([1, 2, 3]));
        await kit.join(2, 'Bob', { ...at([100, 101, 10]), dead: true });
        await until(() => kit.host.made.size === 1);
        const spec = [...kit.host.made.values()][0];
        expect(spec).toMatchObject({ type: 'obj', model: '113fd533', p: [100, 100, 10], fixed: true, maker: 'events' });
        await until(() => kit.host.made.size === 0, 3000);
        expect(kit.events('economy:add')).toEqual([]);
        expect(toasts(kit, 1)).toContain('The loot drop was not claimed');
        await kit.stop();
    });

    it('scatters the drop around a player when no spots are configured', async () => {
        const kit = await startKit({ resources: ['events'], watch: WATCH, config: { events: { loot: { ...LOOT, spots: [], scatter: [50, 50], radius: 1 }, hunt: NO_HUNT } } });
        await kit.join(1, 'Ana', at([10, 20, 5]));
        await until(() => kit.host.made.size === 1);
        const spec = [...kit.host.made.values()][0];
        expect(Math.hypot(spec.p[0] - 10, spec.p[1] - 20)).toBeCloseTo(50, 5);
        expect(spec.p[2]).toBe(5);
        expect(toasts(kit, 1).some((text) => text.includes('about 50 m from Ana'))).toBe(true);
        await kit.stop();
    });

    it('does not start without enough players', async () => {
        const kit = await startKit({ resources: ['events'], watch: WATCH, config: { events: { loot: { ...LOOT, minPlayers: 2 }, hunt: NO_HUNT } } });
        await kit.join(1, 'Ana', at([1, 2, 3]));
        await pause(700);
        expect(kit.host.made.size).toBe(0);
        await kit.stop();
    });
});

describe('events resource: hunt', () => {
    const HUNT = { enabled: true, minPlayers: 2, intervalMs: [3000000, 3000000], durationMs: 1000, pingMs: 400, killMoney: [700, 700], killXp: [60, 60], surviveMoney: [150, 150], surviveXp: [25, 25] };
    const boot = async () => {
        const kit = await startKit({ resources: ['events'], watch: WATCH, config: { events: { loot: NO_LOOT, hunt: HUNT } }, prelude: seed });
        await kit.join(1, 'Ana', at([1, 2, 3]));
        await kit.join(2, 'Bob', at([4, 5, 6]));
        return kit;
    };

    it('announces a target and pays the killer', async () => {
        const kit = await boot();
        await kit.emit(1, 'events:start', 'hunt');
        await until(() => toasts(kit, 2).some((text) => text.startsWith('HUNT! Kill Ana for 700 money and 60 xp')));
        expect(toasts(kit, 1)).toContain('You are being hunted! Survive 1 s');
        // starting again while a hunt runs does nothing
        await kit.emit(1, 'events:start', 'hunt');
        const ana = kit.host.roster.get(1);
        const bob = kit.host.roster.get(2);
        if(ana === undefined || bob === undefined) throw new Error('missing players');
        await kit.host.emit({ type: 'death', victim: ana, killer: bob, weapon: 'aa' });
        await kit.waitEvents('economy:add', 1);
        expect(kit.events('economy:add')).toEqual([['Bob', 700, 60]]);
        expect(toasts(kit, 1)).toContain('Bob hunted down Ana');
        // the hunt is over: no survival bonus later, and a death of a non-target pays nothing
        await kit.host.emit({ type: 'death', victim: bob, killer: ana, weapon: 'aa' });
        await pause(1300);
        expect(kit.events('economy:add')).toHaveLength(1);
        await kit.stop();
    });

    it('pays the target who survives, and pays nobody for a suicide or a leave', async () => {
        const kit = await boot();
        await kit.emit(1, 'events:start', 'hunt');
        await until(() => toasts(kit, 2).some((text) => text.startsWith('HUNT!')));
        await until(() => toasts(kit, 2).some((text) => text.includes('was last seen around X 0, Y 0')));
        await kit.waitEvents('economy:add', 1);
        expect(kit.events('economy:add')).toEqual([['Ana', 150, 25]]);
        expect(toasts(kit, 2)).toContain('Ana survived the hunt');

        await kit.emit(1, 'events:start', 'hunt');
        await until(() => toasts(kit, 2).filter((text) => text.startsWith('HUNT!')).length === 2);
        const ana = kit.host.roster.get(1);
        if(ana === undefined) throw new Error('missing player');
        await kit.host.emit({ type: 'death', victim: ana, killer: null });
        await until(() => toasts(kit, 2).includes('Ana escaped the hunt'));

        await kit.emit(2, 'events:start', 'hunt');
        await until(() => toasts(kit, 2).filter((text) => text.startsWith('HUNT!')).length === 3);
        await kit.leave(1);
        await until(() => toasts(kit, 2).includes('The hunt is over: Ana left'));
        await pause(1300);
        expect(kit.events('economy:add')).toHaveLength(1);
        await kit.stop();
    });

    it('needs two players', async () => {
        const kit = await startKit({ resources: ['events'], watch: WATCH, config: { events: { loot: NO_LOOT, hunt: HUNT } } });
        await kit.join(1, 'Ana', at([1, 2, 3]));
        await kit.emit(1, 'events:start', 'hunt');
        await pause(300);
        expect(toasts(kit, 1)).toEqual([]);
        await kit.stop();
    });
});

describe('events resource: tunables', () => {
    it('pays the loot from tunables and starts a drop when the interval is shortened', async () => {
        const slow = { ...LOOT, intervalMs: [3000000, 3000000] };
        const kit = await startKit({ resources: ['events'], watch: WATCH, config: { events: { loot: slow, hunt: NO_HUNT } }, tunables: { events: { loot: { money: [999, 999], xp: [8, 8] } } } });
        await kit.join(1, 'Ana', at([103, 100, 10]));
        await pause(500);
        expect(kit.host.made.size).toBe(0);
        kit.setTunables({ events: { loot: { money: [999, 999], xp: [8, 8], intervalMs: [200, 200] } } });
        await kit.waitEvents('economy:add', 1);
        expect(kit.events('economy:add')[0]).toEqual(['Ana', 999, 8]);
        await kit.stop();
    });

    it('stops scheduling a kind that is switched off', async () => {
        const kit = await startKit({ resources: ['events'], watch: WATCH, config: { events: { loot: LOOT, hunt: NO_HUNT } }, tunables: { events: { loot: { enabled: false } } } });
        await kit.join(1, 'Ana', at([103, 100, 10]));
        await pause(700);
        expect(kit.host.made.size).toBe(0);
        expect(kit.events('economy:add')).toEqual([]);
        await kit.stop();
    });
});
