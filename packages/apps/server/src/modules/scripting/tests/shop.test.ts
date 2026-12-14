import { pause, startKit, until } from './exampleKit';
import { describe, expect, it } from 'vitest';

const WATCH = ['economy:balance', 'economy:spent', 'economy:denied', 'economy:spend'];

type Kit = Awaited<ReturnType<typeof startKit>>;

const menus = (kit: Kit, id: number) => kit.host.uis
    .filter((entry) => entry.id === id && entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'menu')
    .map((entry) => (entry.message as { id: string; el: { items: string[] } }));

const pick = async (kit: Kit, id: number, menu: string, item: number) => {
    const player = kit.host.roster.get(id);
    if(player === undefined) throw new Error('no such player');
    await kit.host.emit({ type: 'ui', player, id: menu, item });
};

const balance = (kit: Kit, name: string) => kit.events('economy:balance').filter((args) => args[0] === name).at(-1)?.[1];

const config = { shop: { timeoutMs: 400, vehicleSetDelayMs: 100 }, economy: { startMoney: 1000 } };

describe('shop resource', () => {
    it('opens the menus and lists the catalogue with prices', async () => {
        const kit = await startKit({ resources: ['economy', 'shop'], watch: WATCH, config });
        await kit.join(1, 'Ana');
        await kit.command(1, 'shop');
        await until(() => menus(kit, 1).some((menu) => menu.id === 'shop.main'));
        await pick(kit, 1, 'shop.main', 1);
        await until(() => menus(kit, 1).some((menu) => menu.id === 'shop.vehicles'));
        const items = menus(kit, 1).find((menu) => menu.id === 'shop.vehicles')?.el.items ?? [];
        expect(items[0]).toBe('Faggio scooter - $800');
        expect(items.at(-1)).toBe('Back');
        expect(kit.logs.filter((line) => line.includes('error') || line.includes('ignored'))).toEqual([]);
        await kit.stop();
    });

    it('sells a model once even when the menu is hit twice', async () => {
        const kit = await startKit({ resources: ['economy', 'shop'], watch: WATCH, config });
        await kit.join(1, 'Ana');
        await until(() => balance(kit, 'Ana') === 1000);
        await pick(kit, 1, 'shop.models', 0);
        await pick(kit, 1, 'shop.models', 0);
        await until(() => kit.host.looks.length > 0);
        await pause(300);
        expect(kit.events('economy:spend')).toHaveLength(1);
        expect(kit.events('economy:spent')).toHaveLength(1);
        expect(kit.host.looks).toEqual([{ id: 1, look: { m: 'd1feb884', c: [], p: [] } }]);
        expect(balance(kit, 'Ana')).toBe(700);
        expect(kit.said(1).some((line) => line.includes('still being processed'))).toBe(true);
        await kit.stop();
    });

    it('uses setLook for a preset with clothes and keeps the same price rules', async () => {
        const kit = await startKit({ resources: ['economy', 'shop'], watch: WATCH, config });
        await kit.join(1, 'Ana');
        await until(() => balance(kit, 'Ana') === 1000);
        await pick(kit, 1, 'shop.models', 5);
        await until(() => kit.host.looks.length === 1);
        expect(kit.host.looks[0]?.look.p).toEqual([0, 1]);
        expect(kit.host.looks[0]?.look.c).toHaveLength(14);
        expect(balance(kit, 'Ana')).toBe(600);
        await kit.stop();
    });

    it('denies a purchase without money and delivers nothing', async () => {
        const kit = await startKit({ resources: ['economy', 'shop'], watch: WATCH, config: { shop: config.shop, economy: { startMoney: 100 } } });
        await kit.join(1, 'Ana');
        await until(() => balance(kit, 'Ana') === 100);
        await pick(kit, 1, 'shop.vehicles', 3);
        await kit.waitEvents('economy:denied', 1);
        await until(() => kit.said(1).some((line) => line.startsWith('You cannot afford Adder supercar')));
        expect(kit.host.actions.filter((entry) => entry.action.a === 'vehicle')).toEqual([]);
        expect(balance(kit, 'Ana')).toBe(100);
        // the lock was released, so a second try is processed (and denied again)
        await pick(kit, 1, 'shop.models', 4);
        await kit.waitEvents('economy:denied', 2);
        expect(kit.host.looks).toEqual([]);
        await kit.stop();
    });

    it('spawns a vehicle and applies vehicleSet once the player sits in it', async () => {
        const kit = await startKit({ resources: ['economy', 'shop'], watch: WATCH, config });
        await kit.join(1, 'Ana');
        await until(() => balance(kit, 'Ana') === 1000);
        await pick(kit, 1, 'shop.vehicles', 0);
        await until(() => kit.host.actions.some((entry) => entry.action.a === 'vehicle'));
        expect(kit.host.actions.find((entry) => entry.action.a === 'vehicle')?.action).toMatchObject({ a: 'vehicle', m: '9229e4eb' });
        expect(balance(kit, 'Ana')).toBe(200);
        await pause(250);
        expect(kit.host.actions.some((entry) => entry.action.a === 'vehicleset')).toBe(false);
        const state = kit.host.roster.get(1)?.state;
        if(state === undefined || state === null) throw new Error('no state');
        state.veh = { m: '9229e4eb', p: [0, 0, 0], r: [0, 0, 0], s: -1 };
        await until(() => kit.host.actions.some((entry) => entry.action.a === 'vehicleset'), 3000);
        expect(kit.host.actions.find((entry) => entry.action.a === 'vehicleset')?.action).toMatchObject({ a: 'vehicleset', c: [12, 12], pl: 'SHOP', fix: true });
        await kit.stop();
    });

    // a bank that answers after `delay` ms, to exercise slow answers
    const slowBank = (delay: number) => ({ bank: { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': `
        vimp.on('economy:spend', (id, name) => setTimeout(() => vimp.emit('economy:spent', id, name), ${delay}));
    ` } });

    it('refunds a purchase whose buyer left before the answer', async () => {
        const kit = await startKit({ resources: ['shop'], watch: [...WATCH, 'economy:add'], config: { shop: config.shop }, extra: slowBank(300) });
        await kit.join(1, 'Ana');
        await pick(kit, 1, 'shop.models', 0);
        await kit.waitEvents('economy:spend', 1);
        await kit.leave(1);
        await kit.waitEvents('economy:add', 1);
        expect(kit.events('economy:add')[0]).toEqual(['Ana', 300, 0]);
        expect(kit.host.looks).toEqual([]);
        await kit.stop();
    });

    it('still delivers an answer that comes after the timeout, once', async () => {
        const kit = await startKit({ resources: ['shop'], watch: [...WATCH, 'economy:add'], config: { shop: config.shop }, extra: slowBank(700) });
        await kit.join(1, 'Ana');
        await pick(kit, 1, 'shop.models', 0);
        await until(() => kit.said(1).some((line) => line.includes('bank is not answering')));
        await until(() => kit.host.looks.length === 1);
        expect(kit.host.looks[0]?.look.m).toBe('d1feb884');
        await pause(200);
        expect(kit.host.looks).toHaveLength(1);
        expect(kit.events('economy:add')).toEqual([]);
        await kit.stop();
    });
});
