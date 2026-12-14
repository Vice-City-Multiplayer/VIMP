import { pause, startKit, until } from './exampleKit';
import { describe, expect, it } from 'vitest';

const WATCH = ['economy:balance', 'economy:spend', 'economy:spent', 'economy:denied', 'economy:add', 'property:state'];

type Kit = Awaited<ReturnType<typeof startKit>>;

const balance = (kit: Kit, name: string) => kit.events('economy:balance').filter((args) => args[0] === name).at(-1)?.[1];
const owned = (kit: Kit, name: string) => (kit.events('property:state').filter((args) => args[0] === name).at(-1)?.[1] as { id: string }[] | undefined)?.map((entry) => entry.id);
const tps = (kit: Kit, id: number) => kit.host.actions.filter((entry) => entry.id === id && entry.action.a === 'tp').map((entry) => entry.action);
const hint = (kit: Kit, id: number) => kit.host.uis.filter((entry) => entry.id === id && entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.id === 'prop.hint').map((entry) => (entry.message as { el: { text: string } }).el.text);

const config = { properties: { entranceRadius: 3, timeoutMs: 400 }, economy: { startMoney: 100000 } };
const at = (position: [number, number, number]) => ({ p: position, h: 0, m: 'abc', hp: 100 });
const ENTRANCE: [number, number, number] = [-1020, -1250, 11];

const setup = async (extra: Partial<Parameters<typeof startKit>[0]> = {}) => {
    const kit = await startKit({ resources: ['economy', 'properties'], watch: WATCH, config, ...extra });
    await kit.join(1, 'Ana');
    await until(() => balance(kit, 'Ana') !== undefined);
    return kit;
};

describe('properties resource', { timeout: 20000 }, () => {
    it('buys a property through the economy and charges once', async () => {
        const kit = await setup();
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await until(() => owned(kit, 'Ana')?.includes('ocean_garage') === true);
        await pause(200);
        expect(kit.events('economy:spend')).toHaveLength(1);
        expect(kit.events('economy:spend')[0]?.slice(1)).toEqual(['Ana', 12000]);
        expect(kit.events('economy:spent')).toHaveLength(1);
        expect(balance(kit, 'Ana')).toBe(88000);
        expect(kit.said(1).some((line) => line.includes('not for sale'))).toBe(true);
        expect(kit.logs.filter((line) => line.includes('error'))).toEqual([]);
        await kit.stop();
    });

    it('denies a purchase without money and owns nothing', async () => {
        const kit = await setup({ config: { ...config, economy: { startMoney: 100 } } });
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await kit.waitEvents('economy:denied', 1);
        await until(() => kit.said(1).some((line) => line.startsWith('You cannot afford')));
        expect(balance(kit, 'Ana')).toBe(100);
        expect(owned(kit, 'Ana')).toEqual([]);
        await kit.stop();
    });

    it('sells one property only once to two buyers', async () => {
        const kit = await setup();
        await kit.join(2, 'Bo');
        await until(() => balance(kit, 'Bo') !== undefined);
        await kit.command(1, 'property', 'buy', 'beach_flat');
        await kit.command(2, 'property', 'buy', 'beach_flat');
        await until(() => owned(kit, 'Ana')?.includes('beach_flat') === true);
        await pause(200);
        expect(kit.events('economy:spend')).toHaveLength(1);
        expect(balance(kit, 'Bo')).toBe(100000);
        expect(owned(kit, 'Bo')).toEqual([]);
        await kit.stop();
    });

    it('sells at a fraction of the price and refunds through economy:add', async () => {
        const kit = await setup();
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await until(() => owned(kit, 'Ana')?.length === 1);
        await kit.command(1, 'property', 'sell');
        await until(() => owned(kit, 'Ana')?.length === 0);
        await kit.waitEvents('economy:add', 1);
        expect(kit.events('economy:add')[0]).toEqual(['Ana', 6000, 0]);
        await until(() => balance(kit, 'Ana') === 94000);
        // the property can be bought again
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await until(() => owned(kit, 'Ana')?.length === 1);
        await kit.stop();
    });

    it('keeps ownership, guests and the lock across a restart', async () => {
        const first = await setup();
        await first.join(2, 'Bo');
        await first.command(1, 'property', 'buy', 'beach_flat');
        await until(() => owned(first, 'Ana')?.length === 1);
        await first.command(1, 'property', 'invite', 'Bo', 'beach_flat');
        await until(() => first.said(2).some((line) => line.includes('invited you')));
        await first.command(1, 'property', 'lock', 'beach_flat');
        await until(() => first.said(1).some((line) => line.includes('locked')));
        await first.stop(true);

        const second = await startKit({ resources: [], base: first.base, watch: WATCH });
        await second.join(1, 'Ana');
        await until(() => owned(second, 'Ana')?.includes('beach_flat') === true);
        await second.join(2, 'Bo');
        expect(balance(second, 'Ana')).toBe(80000);
        // locked: the guest stays out, the owner gets in
        second.host.roster.get(2)!.state = at([-1100, -1180, 11.5]);
        second.host.roster.get(1)!.state = at([-1100, -1180, 11.5]);
        await second.command(2, 'property', 'enter');
        await second.command(1, 'property', 'enter');
        await until(() => tps(second, 1).length === 1);
        expect(tps(second, 2)).toEqual([]);
        expect(tps(second, 1)[0]).toMatchObject({ a: 'tp', p: [-1100, -1190, 21.5] });
        // unlock: the guest can come in now
        await second.command(1, 'property', 'unlock', 'beach_flat');
        await second.command(2, 'property', 'enter');
        await until(() => tps(second, 2).length === 1);
        // selling after the restart works
        await second.command(1, 'property', 'sell', 'beach_flat');
        await second.waitEvents('economy:add', 1);
        expect(second.events('economy:add')[0]).toEqual(['Ana', 10000, 0]);
        await second.stop();
    });

    it('lets only the owner and invited players in, and expels a kicked guest', async () => {
        const kit = await setup();
        await kit.join(2, 'Bo');
        await kit.join(3, 'Cy');
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await until(() => owned(kit, 'Ana')?.length === 1);
        for(const id of [1, 2, 3]) kit.host.roster.get(id)!.state = at(ENTRANCE);

        await kit.command(3, 'property', 'enter');
        await until(() => kit.said(3).some((line) => line.includes('is private')));
        expect(tps(kit, 3)).toEqual([]);

        await kit.command(1, 'property', 'invite', 'Bo');
        await until(() => kit.said(2).some((line) => line.includes('invited you')));
        await kit.command(2, 'property', 'enter');
        await until(() => tps(kit, 2).length === 1);
        expect(tps(kit, 2)[0]).toMatchObject({ p: [-1030, -1260, 11], h: 270 });
        kit.host.roster.get(2)!.state = at([-1030, -1260, 11]);

        await kit.command(1, 'property', 'kick', 'Bo');
        await until(() => tps(kit, 2).length === 2);
        expect(tps(kit, 2)[1]).toMatchObject({ p: ENTRANCE, h: 90 });
        kit.host.roster.get(2)!.state = at(ENTRANCE);
        await kit.command(2, 'property', 'enter');
        await until(() => kit.said(2).filter((line) => line.includes('is private')).length === 1);
        expect(tps(kit, 2)).toHaveLength(2);
        await kit.stop();
    });

    it('shows a hint near an entrance and teleports the owner to the property', async () => {
        const kit = await setup();
        kit.host.roster.get(1)!.state = at([ENTRANCE[0] + 8, ENTRANCE[1], ENTRANCE[2]]);
        await until(() => hint(kit, 1).some((text) => text.includes('for sale')));
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await until(() => owned(kit, 'Ana')?.length === 1);
        kit.host.roster.get(1)!.state = at(ENTRANCE);
        await until(() => hint(kit, 1).some((text) => text.includes('/property enter')));
        kit.host.roster.get(1)!.state = at([0, 0, 0]);
        await until(() => kit.host.uis.some((entry) => entry.message.t === 'ui' && entry.message.op === 'del' && entry.message.id === 'prop.hint'));
        await kit.command(1, 'property', 'goto');
        await until(() => tps(kit, 1).length === 1);
        expect(tps(kit, 1)[0]).toMatchObject({ p: ENTRANCE });
        await kit.stop();
    });

    it('charges rent to online owners and repossesses after missed payments', async () => {
        const kit = await setup({ config: { properties: { rentPeriodMs: 600, rentCheckMs: 100, rentMaxMissed: 2, timeoutMs: 400 }, economy: { startMoney: 30300 } } });
        await kit.command(1, 'property', 'buy', 'downtown_garage');
        await until(() => owned(kit, 'Ana')?.length === 1);
        await until(() => balance(kit, 'Ana') === 0, 6000);
        expect(kit.events('economy:spend').slice(1).every((args) => args[2] === 150)).toBe(true);
        await until(() => owned(kit, 'Ana')?.length === 0, 6000);
        expect(kit.said(1).some((line) => line.includes('repossessed'))).toBe(true);
        await kit.stop();
    });
});

describe('properties with a slow bank', () => {
    it('does not charge twice while the first request is pending', async () => {
        const slow = { bank: { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': `
            vimp.on('economy:spend', (id, name) => setTimeout(() => vimp.emit('economy:spent', id, name), 250));
        ` } };
        const kit = await startKit({ resources: ['properties'], watch: WATCH, config: { properties: { timeoutMs: 1000 } }, extra: slow });
        await kit.join(1, 'Ana');
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await kit.command(1, 'property', 'buy', 'ocean_garage');
        await kit.command(1, 'property', 'buy', 'beach_flat');
        await until(() => owned(kit, 'Ana')?.includes('ocean_garage') === true);
        await pause(300);
        expect(kit.events('economy:spend')).toHaveLength(1);
        expect(kit.events('economy:spent')).toHaveLength(1);
        expect(owned(kit, 'Ana')).toEqual(['ocean_garage']);
        await kit.stop();
    });
});
