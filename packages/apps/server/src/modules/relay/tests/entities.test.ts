import { EntityView } from '../contracts/entity';
import { Player } from '../contracts/player';
import Entities, { EntitySpec, MAX_ENTITIES, MAX_ENTITY_SPEED, REFRESH_MS, SPEED_SLACK } from '../services/Entities';
import { INTEREST_ENTER, INTEREST_EXIT, SNAPS_PER_PACKET } from '../services/EntityCast';
import { ServerMessage } from '@vimp/contracts/wire/messages';
import { beforeEach, describe, expect, it } from 'vitest';

const player = (id: number, x: number, extra: Partial<Player> = {}): Player => ({
    id, key: `k${id}`, name: `P${id}`, host: '127.0.0.1', port: 1000 + id, seenAt: 0, lastSeq: 0,
    state: { p: [x, 0, 0], h: 0, m: '1' }, tokens: 0, chattedAt: 0, health: 100, armour: 0, weapon: null,
    dead: false, diedAt: 0, kills: 0, deaths: 0, joinedAt: 0, hitTokens: 0, hitAt: 0, ...extra
});

const spec = (id: number, x = 0, extra: Partial<EntitySpec> = {}): EntitySpec => ({ id, type: 'veh', model: 'abc', p: [x, 0, 0], h: 90, ...extra });

describe('Entities', () => {
    let roster: Map<number, Player>;
    let sent: { to: number; message: ServerMessage }[];
    let owners: { entity: EntityView; owner: number | null; previous: number | null }[];
    let created: number[];
    let destroyed: number[];
    let entities: Entities;
    let now: number;

    const inbox = (id: number, type: ServerMessage['t']) => sent.filter((entry) => entry.to === id && entry.message.t === type).map((entry) => entry.message);

    const step = (ms = REFRESH_MS) => {
        now += ms;
        entities.tick(now, now);
    };

    beforeEach(() => {
        roster = new Map();
        sent = [];
        owners = [];
        created = [];
        destroyed = [];
        now = 10_000;
        entities = new Entities({
            players: () => [...roster.values()],
            find: (id) => roster.get(id),
            send: (message, target) => sent.push({ to: target.id, message }),
            created: (entity) => created.push(entity.id),
            destroyed: (entity) => destroyed.push(entity.id),
            ownerChanged: (entity, owner, previous) => owners.push({ entity, owner: owner?.id ?? null, previous: previous?.id ?? null })
        });
    });

    const add = (id: number, x: number) => {
        const added = player(id, x);
        roster.set(id, added);
        return added;
    };

    it('creates, rejects duplicates and caps the registry', () => {
        expect(entities.create(spec(1))).toMatchObject({ id: 1, type: 'veh', heading: 90, owner: null });
        expect(entities.create(spec(1))).toBeNull();
        expect(created).toEqual([1]);
        for(let id = 2; id <= MAX_ENTITIES; id++) entities.create(spec(id));
        expect(entities.create(spec(MAX_ENTITIES + 1))).toBeNull();
        expect(entities.size).toBe(MAX_ENTITIES);
    });

    it('tells only nearby players about an entity and gives the nearest control after the create', () => {
        add(1, 100);
        add(2, 300);
        add(3, INTEREST_ENTER + 50);
        entities.create(spec(7));
        step();
        expect(inbox(1, 'entcreate')).toEqual([{ t: 'entcreate', id: 7, ty: 'veh', m: 'abc', p: [0, 0, 0], r: [0, 0, 90] }]);
        expect(inbox(2, 'entcreate')).toHaveLength(1);
        expect(inbox(3, 'entcreate')).toHaveLength(0);
        expect(inbox(1, 'ctrl')).toEqual([{ t: 'ctrl', id: 7, own: true, g: 0 }]);
        expect(inbox(2, 'ctrl')).toHaveLength(0);
        const order = sent.filter((entry) => entry.to === 1).map((entry) => entry.message.t);
        expect(order.indexOf('entcreate')).toBeLessThan(order.indexOf('ctrl'));
        expect(owners).toMatchObject([{ owner: 1, previous: null }]);
    });

    it('marks fixed entities and never assigns them an owner', () => {
        add(1, 10);
        entities.create(spec(7, 0, { fixed: true, type: 'obj' }));
        step();
        expect(inbox(1, 'entcreate')[0]).toMatchObject({ fx: true, ty: 'obj' });
        expect(inbox(1, 'ctrl')).toHaveLength(0);
    });

    it('accepts states from the owner only and relays them to the others', () => {
        const ana = add(1, 100);
        const bo = add(2, 200);
        entities.create(spec(7));
        step();
        const st = { p: [5, 0, 0] as [number, number, number], r: [0, 0, 45] as [number, number, number], v: [1, 0, 0] as [number, number, number] };

        expect(entities.state(bo, { t: 'entst', id: 7, st }, now)).toBe(false);
        expect(entities.state(ana, { t: 'entst', id: 7, st }, now)).toBe(true);
        step(60);

        const batches = inbox(2, 'ent');
        expect(batches).toEqual([{ t: 'ent', ts: now, es: [{ id: 7, p: [5, 0, 0], r: [0, 0, 45], v: [1, 0, 0] }] }]);
        expect(inbox(1, 'ent')).toHaveLength(0);
        expect(entities.get(7)?.p).toEqual([5, 0, 0]);
    });

    it('drops owner states that jump faster than any vehicle or reach too far', () => {
        const ana = add(1, 100);
        entities.create(spec(7));
        step();
        const send = (x: number, at: number) => entities.state(ana, { t: 'entst', id: 7, st: { p: [x, 0, 0], r: [0, 0, 0] } }, at);
        expect(send(1, now)).toBe(true);
        expect(send(1 + MAX_ENTITY_SPEED * 0.05 + SPEED_SLACK + 5, now + 50)).toBe(false);
        expect(send(1 + MAX_ENTITY_SPEED * 0.05, now + 50)).toBe(true);
        expect(send(5000, now + 100_000)).toBe(false);
    });

    it('lets a script move an entity: everyone, the owner included, gets a teleport and old states are refused', () => {
        const ana = add(1, 100);
        add(2, 200);
        entities.create(spec(7));
        step();
        sent.length = 0;

        expect(entities.move(7, [50, 60, 70], 10)).toBe(true);
        step(60);
        const expected = { t: 'ent', ts: now, es: [{ id: 7, p: [50, 60, 70], r: [0, 0, 10], tp: true, g: 1 }] };
        expect(inbox(1, 'ent')).toEqual([expected]);
        expect(inbox(2, 'ent')).toEqual([expected]);
        expect(entities.state(ana, { t: 'entst', id: 7, g: 0, st: { p: [0, 0, 0], r: [0, 0, 0] } }, now)).toBe(false);
        expect(entities.state(ana, { t: 'entst', id: 7, g: 1, st: { p: [51, 60, 70], r: [0, 0, 10] } }, now)).toBe(true);
        expect(entities.move(99, [0, 0, 0])).toBe(false);
    });

    it('migrates ownership when the owner leaves and tells the new owner', () => {
        const ana = add(1, 100);
        add(2, 300);
        entities.create(spec(7));
        step();
        sent.length = 0;
        roster.delete(1);
        entities.leave(ana, now);
        step(10);
        expect(inbox(2, 'ctrl')).toEqual([{ t: 'ctrl', id: 7, own: true, g: 0 }]);
        expect(owners.at(-1)).toMatchObject({ owner: 2, previous: 1 });
        expect(entities.get(7)?.owner).toBe(2);
    });

    it('leaves the entity ownerless when nobody is in range and picks it up again later', () => {
        const ana = add(1, 100);
        entities.create(spec(7));
        step();
        ana.state = { p: [OWN_FAR, 0, 0], h: 0, m: '1' };
        step();
        expect(entities.get(7)?.owner).toBeNull();
        expect(inbox(1, 'ctrl').at(-1)).toMatchObject({ own: false });
        ana.state = { p: [100, 0, 0], h: 0, m: '1' };
        step();
        expect(entities.get(7)?.owner).toBe(1);
    });

    it('hands a vehicle to the player who drives it, and takes it back when they stop', () => {
        const ana = add(1, 5);
        const bo = add(2, 10);
        entities.create(spec(7));
        step();
        expect(entities.get(7)?.owner).toBe(1);
        expect(entities.drive(bo, { t: 'entdrv', id: 7, on: true }, now)).toBe(true);
        expect(entities.get(7)?.owner).toBe(2);
        expect(entities.drive(ana, { t: 'entdrv', id: 7, on: true }, now)).toBe(false);
        expect(entities.drive(ana, { t: 'entdrv', id: 7, on: false }, now)).toBe(false);
        step();
        expect(inbox(1, 'ctrl').at(-1)).toMatchObject({ own: false });
        expect(inbox(2, 'ctrl').at(-1)).toMatchObject({ own: true });
        step(60);
        expect(inbox(1, 'ent').at(-1)).toMatchObject({ es: [{ id: 7, dr: 2 }] });
        expect(entities.drive(bo, { t: 'entdrv', id: 7, on: false }, now)).toBe(true);
        step(60);
        expect((inbox(1, 'ent').at(-1) as { es: object[] }).es[0]).not.toHaveProperty('dr');
    });

    it('refuses to let a faraway player claim a drive, and ignores objects', () => {
        add(1, 5);
        const far = add(2, 400);
        entities.create(spec(7));
        entities.create(spec(8, 0, { type: 'obj' }));
        step();
        expect(entities.drive(far, { t: 'entdrv', id: 7, on: true }, now)).toBe(false);
        expect(entities.drive(far, { t: 'entdrv', id: 8, on: true }, now)).toBe(false);
        expect(entities.drive(far, { t: 'entdrv', id: 99, on: true }, now)).toBe(false);
    });

    it('does not give dead players ownership', () => {
        add(1, 5);
        add(2, 100);
        roster.get(1)!.dead = true;
        entities.create(spec(7));
        step();
        expect(entities.get(7)?.owner).toBe(2);
    });

    it('destroys: ctrl false to the owner and entdel to the players who knew it', () => {
        add(1, 100);
        add(2, 200);
        add(3, INTEREST_ENTER + 100);
        entities.create(spec(7));
        step();
        sent.length = 0;
        expect(entities.destroy(7)).toBe(true);
        expect(entities.destroy(7)).toBe(false);
        expect(inbox(1, 'ctrl')).toEqual([{ t: 'ctrl', id: 7, own: false, g: 0 }]);
        expect(inbox(1, 'entdel')).toEqual([{ t: 'entdel', id: 7 }]);
        expect(inbox(2, 'entdel')).toHaveLength(1);
        expect(inbox(3, 'entdel')).toHaveLength(0);
        expect(destroyed).toEqual([7]);
    });

    it('forgets entities beyond the exit range only (interest hysteresis)', () => {
        const ana = add(1, INTEREST_ENTER - 10);
        entities.create(spec(7));
        step();
        expect(inbox(1, 'entcreate')).toHaveLength(1);
        ana.state = { p: [(INTEREST_ENTER + INTEREST_EXIT) / 2, 0, 0], h: 0, m: '1' };
        step();
        expect(inbox(1, 'entdel')).toHaveLength(0);
        ana.state = { p: [INTEREST_EXIT + 5, 0, 0], h: 0, m: '1' };
        step();
        expect(inbox(1, 'entdel')).toHaveLength(1);
        ana.state = { p: [INTEREST_ENTER - 5, 0, 0], h: 0, m: '1' };
        step();
        expect(inbox(1, 'entcreate')).toHaveLength(2);
    });

    it('destroys everything a resource made', () => {
        add(1, 5);
        entities.create(spec(1, 0, { maker: 'rp' }));
        entities.create(spec(2, 0, { maker: 'rp' }));
        entities.create(spec(3, 0, { maker: 'other' }));
        entities.destroyBy('rp');
        expect(entities.list().map((entity) => entity.id)).toEqual([3]);
    });

    it('batches snapshots into packets of a bounded size', () => {
        add(1, 5);
        add(2, 10);
        for(let id = 1; id <= SNAPS_PER_PACKET * 2 + 1; id++) entities.create(spec(id, 0, { fixed: true }));
        step();
        sent.length = 0;
        for(let id = 1; id <= SNAPS_PER_PACKET * 2 + 1; id++) entities.move(id, [id, 0, 0]);
        step(60);
        const batches = inbox(1, 'ent') as { es: unknown[] }[];
        expect(batches.map((batch) => batch.es.length)).toEqual([SNAPS_PER_PACKET, SNAPS_PER_PACKET, 1]);
    });

    it('sends nothing for an unchanged entity', () => {
        add(1, 5);
        add(2, 10);
        entities.create(spec(7));
        step();
        step(100);
        sent.length = 0;
        step(100);
        expect(sent).toEqual([]);
    });
});

const OWN_FAR = 5000;
