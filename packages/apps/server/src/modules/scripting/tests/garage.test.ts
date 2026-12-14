import { pause, startKit, until } from './exampleKit';
import { describe, expect, it } from 'vitest';

const WATCH = ['economy:balance', 'economy:spend', 'economy:spent', 'economy:denied', 'economy:add', 'property:state', 'garage:state', 'shop:vehicle'];

type Kit = Awaited<ReturnType<typeof startKit>>;

const balance = (kit: Kit, name: string) => kit.events('economy:balance').filter((args) => args[0] === name).at(-1)?.[1];
const garageState = (kit: Kit, name: string) => kit.events('garage:state').filter((args) => args[0] === name).at(-1);
const sets = (kit: Kit) => kit.host.actions.filter((entry) => entry.action.a === 'vehicleset').map((entry) => entry.action as Record<string, unknown>);
const vehicles = (kit: Kit) => [...kit.host.made.values()].filter((spec) => spec.type === 'veh');

const MODEL = '9229e4eb';
const config = {
    garage: { settleMs: 100, timeoutMs: 400, staff: ['ana'], plateFee: 500, repairFee: 300, recoverFee: 1000, saveIntervalMs: 200 },
    shop: { vehicleDelivery: 'garage', timeoutMs: 400 },
    economy: { startMoney: 50000 },
    properties: { timeoutMs: 400 }
};

const setup = async (extra: Partial<Parameters<typeof startKit>[0]> = {}) => {
    const kit = await startKit({ resources: ['economy', 'shop', 'properties', 'garage'], watch: WATCH, config, ...extra });
    await kit.join(1, 'Ana');
    await until(() => balance(kit, 'Ana') !== undefined);
    return kit;
};

const sit = (kit: Kit, id: number, x: Record<string, unknown> = {}) => {
    const state = kit.host.roster.get(id)?.state;
    if(state === undefined || state === null) throw new Error('no state');
    state.veh = { m: MODEL, p: [1, 2, 3], r: [0, 0, 0], s: -1, x } as never;
};

const getOut = (kit: Kit, id: number) => {
    const state = kit.host.roster.get(id)?.state;
    if(state === undefined || state === null) throw new Error('no state');
    delete state.veh;
};

const give = async (kit: Kit, plate = 'ANA1') => {
    const before = garageState(kit, 'Ana')?.[1] ?? 0;
    await kit.command(1, 'givecar', 'Ana', MODEL, plate);
    await until(() => (garageState(kit, 'Ana')?.[1] as number) > (before as number));
};

describe('garage resource', { timeout: 20000 }, () => {
    it('stores a vehicle bought in the shop once and charges once', async () => {
        const kit = await setup();
        const player = kit.host.roster.get(1)!;
        await kit.host.emit({ type: 'ui', player, id: 'shop.vehicles', item: 0 });
        await until(() => garageState(kit, 'Ana')?.[1] === 1);
        await pause(450);
        expect(kit.events('economy:spend')).toHaveLength(1);
        expect(balance(kit, 'Ana')).toBe(49200);
        expect(kit.events('shop:vehicle')[0]).toEqual(['Ana', MODEL, 12, 'SHOP', 800, 'Faggio scooter', null]);
        // delivered to the garage, not spawned
        expect(kit.host.actions.some((entry) => entry.action.a === 'vehicle')).toBe(false);
        await kit.command(1, 'garage', 'list');
        await until(() => kit.said(1).some((line) => line.startsWith('1. Faggio scooter [SHOP]')));
        expect(kit.logs.filter((line) => line.includes('error'))).toEqual([]);
        await kit.stop();
    });

    it('spawns, applies the stored look, parks and spawns again with the saved state', async () => {
        const kit = await setup();
        await kit.command(1, 'givecar', 'Ana', MODEL, 'ANA1');
        await until(() => garageState(kit, 'Ana')?.[1] === 1);
        await kit.command(1, 'garage', 'spawn');
        await until(() => vehicles(kit).length === 1);
        expect(vehicles(kit)[0]).toMatchObject({ model: MODEL, type: 'veh' });
        expect(sets(kit)).toEqual([]);

        // the look is applied once the player sits in the car
        sit(kit, 1);
        await until(() => sets(kit).length === 1);
        expect(sets(kit)[0]).toMatchObject({ a: 'vehicleset', pl: 'ANA1', bh: 1000, eh: 1000 });

        // damage and a new colour are read back from player.vehicle and stored on park
        await pause(250);
        sit(kit, 1, { c: [7, 9], k: ['ff0000', '00ff00'], pl: 'ANA1', bh: 640, eh: 800, db: 1, ty: 3 });
        await pause(450);
        await kit.command(1, 'garage', 'park');
        await until(() => vehicles(kit).length === 0);
        await kit.stop(true);

        const again = await startKit({ resources: [], base: kit.base, watch: WATCH });
        await again.join(1, 'Ana');
        await until(() => garageState(again, 'Ana')?.[1] === 1);
        await again.command(1, 'garage', 'spawn', '1');
        await until(() => vehicles(again).length === 1);
        sit(again, 1);
        await until(() => sets(again).length === 1);
        expect(sets(again)[0]).toMatchObject({ c: [7, 9], k: ['ff0000', '00ff00'], pl: 'ANA1', bh: 640, eh: 800, db: 1, ty: 3 });
        expect(sets(again)[0]).not.toHaveProperty('fix');
        await again.stop();
    });

    it('despawns and saves when the owner leaves and refuses a second vehicle out', async () => {
        const kit = await setup();
        await give(kit, 'ANA1');
        await give(kit, 'ANA2').catch(() => undefined);
        await kit.command(1, 'garage', 'spawn', '1');
        await until(() => vehicles(kit).length === 1);
        await kit.command(1, 'garage', 'spawn', '1');
        await until(() => kit.said(1).some((line) => line.includes('already have a vehicle out')));
        expect(vehicles(kit)).toHaveLength(1);
        sit(kit, 1);
        await until(() => sets(kit).length === 1);
        await pause(250);
        sit(kit, 1, { pl: 'ANA1', bh: 500 });
        await pause(450);
        await kit.leave(1);
        await until(() => vehicles(kit).length === 0);
        await kit.stop(true);

        const again = await startKit({ resources: [], base: kit.base, watch: WATCH });
        await again.join(1, 'Ana');
        await until(() => garageState(again, 'Ana')?.[1] === 1);
        await again.command(1, 'garage', 'spawn');
        sit(again, 1);
        await until(() => sets(again).length === 1);
        expect(sets(again)[0]).toMatchObject({ bh: 500 });
        await again.stop();
    });

    it('wrecks a destroyed vehicle and recovers it for a fee', async () => {
        const kit = await setup();
        await give(kit);
        await kit.command(1, 'garage', 'spawn');
        await until(() => vehicles(kit).length === 1);
        sit(kit, 1);
        await until(() => sets(kit).length === 1);
        await pause(250);
        sit(kit, 1, { bh: 0, eh: 0 });
        await until(() => kit.said(1).some((line) => line.includes('was wrecked')));
        expect(vehicles(kit)).toHaveLength(0);

        await kit.command(1, 'garage', 'spawn');
        await until(() => kit.said(1).some((line) => line.includes('is wrecked')));
        expect(vehicles(kit)).toHaveLength(0);

        await kit.command(1, 'garage', 'recover');
        await until(() => kit.said(1).some((line) => line.includes('was recovered')));
        expect(kit.events('economy:spend')).toHaveLength(1);
        expect(kit.events('economy:spend')[0]?.slice(1)).toEqual(['Ana', 1000]);
        expect(balance(kit, 'Ana')).toBe(49000);
        // not charged again, and a vehicle that is not wrecked cannot be recovered
        await kit.command(1, 'garage', 'recover');
        await until(() => kit.said(1).some((line) => line.includes('is not wrecked')));
        expect(kit.events('economy:spend')).toHaveLength(1);
        getOut(kit, 1);
        await kit.command(1, 'garage', 'spawn');
        await until(() => vehicles(kit).length === 1);
        await kit.stop();
    });

    it('charges for a plate change and a repair, and not when it is denied', async () => {
        const kit = await setup();
        await give(kit);
        await kit.command(1, 'garage', 'spawn');
        await until(() => vehicles(kit).length === 1);
        sit(kit, 1);
        await until(() => sets(kit).length === 1);

        await kit.command(1, 'garage', 'plate', 'fast 1');
        await until(() => sets(kit).some((set) => set.pl === 'FAST 1'));
        expect(balance(kit, 'Ana')).toBe(49500);
        await kit.command(1, 'garage', 'plate', 'bad-plate!');
        await kit.command(1, 'garage', 'repair');
        await until(() => kit.said(1).some((line) => line.includes('is not damaged')));

        sit(kit, 1, { pl: 'FAST 1', bh: 600, eh: 900 });
        await pause(250);
        await kit.command(1, 'garage', 'repair');
        await until(() => balance(kit, 'Ana') === 49200);
        await until(() => sets(kit).filter((set) => set.fix === true && set.bh === 1000).length === 2);
        expect(kit.events('economy:spend').map((args) => args[2])).toEqual([500, 300]);

        // too poor: nothing happens
        await kit.emit(1, 'economy:spend', 'drain', 'Ana', 49200);
        await until(() => balance(kit, 'Ana') === 0);
        await kit.command(1, 'garage', 'plate', 'POOR');
        await kit.waitEvents('economy:denied', 1);
        expect(sets(kit).some((set) => set.pl === 'POOR')).toBe(false);
        await kit.command(1, 'garage', 'list');
        await until(() => kit.said(1).some((line) => line.startsWith('1. ') && line.includes('FAST 1')));
        await kit.stop();
    });

    it('limits vehicles to the slots, grows with properties and refunds a shop vehicle that does not fit', async () => {
        const kit = await setup();
        await give(kit, 'ANA1');
        // the street holds 1: a second given vehicle is refused
        await kit.command(1, 'givecar', 'Ana', MODEL, 'ANA2');
        await until(() => kit.said(1).some((line) => line.startsWith('Not given')));
        expect(garageState(kit, 'Ana')).toEqual(['Ana', 1, 1]);
        // a shop purchase that does not fit is paid back
        const player = kit.host.roster.get(1)!;
        await kit.host.emit({ type: 'ui', player, id: 'shop.vehicles', item: 0 });
        await kit.waitEvents('economy:add', 1);
        expect(kit.events('economy:add')[0]).toEqual(['Ana', 800, 0]);
        await until(() => balance(kit, 'Ana') === 50000);

        // a garage with 3 slots makes room
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await until(() => garageState(kit, 'Ana')?.[2] === 4);
        await give(kit, 'ANA2');
        await kit.command(1, 'garage', 'list');
        await until(() => kit.said(1).some((line) => line.startsWith('Garage 2/4')));
        await kit.stop();
    });

    it('takes a car out of a property slot only near that property, and moves cars when it is sold', async () => {
        const kit = await setup();
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await until(() => garageState(kit, 'Ana')?.[2] === 4);
        await give(kit);
        await kit.command(1, 'garage', 'list');
        await until(() => kit.said(1).some((line) => line.includes('Ocean Beach garage')));
        // the default position is far from the property
        await kit.command(1, 'garage', 'spawn');
        await until(() => kit.said(1).some((line) => line.includes('Go there to take it out')));
        expect(vehicles(kit)).toHaveLength(0);
        kit.host.roster.get(1)!.state = { p: [-1020, -1250, 11], h: 0, m: 'abc', hp: 100 };
        await kit.command(1, 'garage', 'spawn');
        await until(() => vehicles(kit).length === 1);
        await kit.command(1, 'garage', 'park');
        await until(() => vehicles(kit).length === 0);
        await kit.command(1, 'property', 'sell', 'ocean_garage');
        await until(() => garageState(kit, 'Ana')?.[2] === 1);
        await kit.command(1, 'garage', 'list');
        await until(() => kit.said(1).some((line) => line.includes('Street')));
        kit.host.roster.get(1)!.state = { p: [0, 0, 0], h: 0, m: 'abc', hp: 100 };
        await kit.command(1, 'garage', 'spawn');
        await until(() => vehicles(kit).length === 1);
        await kit.stop();
    });

    it('only staff can give vehicles', async () => {
        const kit = await setup();
        await kit.join(2, 'Bo');
        await kit.command(2, 'givecar', 'Bo', MODEL);
        await until(() => kit.said(2).some((line) => line.includes('Only staff')));
        expect(garageState(kit, 'Bo')).toEqual(['Bo', 0, 1]);
        await kit.stop();
    });
});
