import { pause, startKit, until } from './exampleKit';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const WATCH = ['economy:balance', 'economy:spent', 'economy:denied'];

const lastBalance = (kit: Awaited<ReturnType<typeof startKit>>, name: string) => kit.events('economy:balance').filter((args) => args[0] === name).at(-1);

describe('economy resource', () => {
    it('credits money and xp and derives levels from xp', async () => {
        const kit = await startKit({ resources: ['economy'], watch: WATCH, config: { economy: { startMoney: 500, xpBase: 100 } } });
        await kit.join(1, 'Ana');
        await until(() => lastBalance(kit, 'Ana') !== undefined);
        expect(lastBalance(kit, 'Ana')).toEqual(['Ana', 500, 1]);

        await kit.emit(1, 'economy:add', 'Ana', 250, 100);
        await until(() => lastBalance(kit, 'Ana')?.[1] === 750);
        expect(lastBalance(kit, 'Ana')).toEqual(['Ana', 750, 2]);

        await kit.emit(1, 'economy:add', 'Ana', 0, 299);
        await until(() => kit.events('economy:balance').length >= 3);
        expect(lastBalance(kit, 'Ana')).toEqual(['Ana', 750, 2]);

        await kit.emit(1, 'economy:add', 'Ana', 0, 1);
        await until(() => lastBalance(kit, 'Ana')?.[2] === 3);

        // bad input changes nothing and raises no balance event
        const before = kit.events('economy:balance').length;
        await kit.emit(1, 'economy:add', 'Ana', -50, -5);
        await kit.emit(1, 'economy:add', 'Nobody', 50, 5);
        await kit.emit(1, 'economy:add', 'Ana', 'lots', 'x');
        await pause();
        expect(kit.events('economy:balance').length).toBe(before);

        await kit.command(1, 'money');
        await until(() => kit.said(1).some((line) => line.startsWith('Money $750, level 3')));
        expect(kit.logs.filter((line) => line.includes('error'))).toEqual([]);
        await kit.stop();
    });

    it('spend answers once per request id and never charges twice', async () => {
        const kit = await startKit({ resources: ['economy'], watch: WATCH, config: { economy: { startMoney: 300 } } });
        await kit.join(1, 'Ana');
        await until(() => lastBalance(kit, 'Ana') !== undefined);

        await kit.emit(1, 'economy:spend', 'r1', 'Ana', 120);
        await kit.waitEvents('economy:spent', 1);
        expect(kit.events('economy:spent')[0]).toEqual(['r1', 'Ana']);
        expect(lastBalance(kit, 'Ana')?.[1]).toBe(180);

        // a repeated request gets the same answer and no second charge
        await kit.emit(1, 'economy:spend', 'r1', 'Ana', 120);
        await kit.waitEvents('economy:spent', 2);
        expect(lastBalance(kit, 'Ana')?.[1]).toBe(180);
        expect(kit.events('economy:balance').filter((args) => args[1] === 60)).toHaveLength(0);

        // too expensive, unknown player, bad amounts
        await kit.emit(1, 'economy:spend', 'r2', 'Ana', 181);
        await kit.emit(1, 'economy:spend', 'r3', 'Ghost', 1);
        await kit.emit(1, 'economy:spend', 'r4', 'Ana', 0);
        await kit.emit(1, 'economy:spend', 'r5', 'Ana', -5);
        await kit.emit(1, 'economy:spend', 'r6', 'Ana', 1.5);
        await kit.waitEvents('economy:denied', 5);
        expect(kit.events('economy:denied').map((args) => args[0]).sort()).toEqual(['r2', 'r3', 'r4', 'r5', 'r6']);

        // a denied request stays denied even if the player could afford it now
        await kit.emit(1, 'economy:add', 'Ana', 1000, 0);
        await until(() => lastBalance(kit, 'Ana')?.[1] === 1180);
        await kit.emit(1, 'economy:spend', 'r2', 'Ana', 181);
        await kit.waitEvents('economy:denied', 6);
        expect(lastBalance(kit, 'Ana')?.[1]).toBe(1180);

        // the exact balance can be spent
        await kit.emit(1, 'economy:spend', 'r7', 'Ana', 1180);
        await kit.waitEvents('economy:spent', 3);
        expect(lastBalance(kit, 'Ana')?.[1]).toBe(0);
        await kit.stop();
    });

    it('/pay moves money between two players and refuses bad payments', async () => {
        const kit = await startKit({ resources: ['economy'], watch: WATCH, config: { economy: { startMoney: 100 } } });
        await kit.join(1, 'Ana');
        await kit.join(2, 'Bob');
        await until(() => lastBalance(kit, 'Bob') !== undefined);

        await kit.command(1, 'pay', 'Bob', '40');
        await until(() => lastBalance(kit, 'Bob')?.[1] === 140);
        expect(lastBalance(kit, 'Ana')?.[1]).toBe(60);
        expect(kit.said(1).some((line) => line.includes('You paid $40 to Bob'))).toBe(true);
        expect(kit.said(2).some((line) => line.includes('Ana paid you $40'))).toBe(true);

        await kit.command(1, 'pay', 'Bob', '61');
        await kit.command(1, 'pay', 'Ana', '5');
        await kit.command(1, 'pay', 'Bob', '-5');
        await kit.command(1, 'pay', 'Bob', '0');
        await kit.command(1, 'pay', 'Bob', 'abc');
        await kit.command(1, 'pay', 'Zed', '5');
        await kit.command(1, 'pay', 'Bob');
        await until(() => kit.said(1).length >= 8);
        expect(lastBalance(kit, 'Ana')?.[1]).toBe(60);
        expect(lastBalance(kit, 'Bob')?.[1]).toBe(140);
        expect(kit.said(1).filter((line) => line.startsWith('Usage: /pay'))).toHaveLength(4);
        expect(kit.said(1)).toContain('You only have $60.');
        expect(kit.said(1)).toContain('You cannot pay yourself.');
        expect(kit.said(1)).toContain('No such player online.');
        await kit.stop();
    });

    it('takes startMoney and the /pay limits from tunables and follows live changes', async () => {
        const kit = await startKit({ resources: ['economy'], watch: [...WATCH, 'tunablesChanged'], config: { economy: { startMoney: 100 } }, tunables: { economy: { startMoney: 900, payMax: 50 } } });
        await kit.join(1, 'Ana');
        await kit.join(2, 'Bob');
        await until(() => lastBalance(kit, 'Bob') !== undefined);
        expect(lastBalance(kit, 'Ana')?.[1]).toBe(900);

        await kit.command(1, 'pay', 'Bob', '51');
        await until(() => kit.said(1).some((line) => line.includes('largest payment is $50')));
        expect(lastBalance(kit, 'Ana')?.[1]).toBe(900);

        kit.setTunables({ economy: { startMoney: 900, payMax: 500, payMin: 10 } });
        await until(() => kit.events('tunablesChanged').length === 1);
        await kit.command(1, 'pay', 'Bob', '5');
        await until(() => kit.said(1).some((line) => line.includes('smallest payment is $10')));
        await kit.command(1, 'pay', 'Bob', '200');
        await until(() => lastBalance(kit, 'Bob')?.[1] === 1100);
        await kit.stop();
    });

    it('/top lists the richest, offline players included', async () => {
        const kit = await startKit({ resources: ['economy'], watch: WATCH, config: { economy: { startMoney: 10, topCount: 2 } } });
        await kit.join(1, 'Ana');
        await kit.join(2, 'Bob');
        await kit.join(3, 'Cy');
        await until(() => lastBalance(kit, 'Cy') !== undefined);
        await kit.emit(1, 'economy:add', 'Bob', 900, 0);
        await kit.emit(1, 'economy:add', 'Cy', 400, 0);
        await until(() => lastBalance(kit, 'Cy')?.[1] === 410 && lastBalance(kit, 'Bob')?.[1] === 910);
        await kit.leave(2);
        await kit.command(1, 'top');
        await until(() => kit.said(1).length >= 3);
        expect(kit.said(1)).toEqual(['Richest players:', '1. Bob  $910  (level 1)', '2. Cy  $410  (level 1)']);
        await kit.stop();
    });

    it('saves debounced and on leave, and loads again after a restart', async () => {
        const kit = await startKit({ resources: ['economy'], watch: WATCH, config: { economy: { startMoney: 100, saveDelayMs: 60000 } } });
        await kit.join(1, 'Ana');
        await kit.join(2, 'Bob');
        await until(() => lastBalance(kit, 'Bob') !== undefined);
        await kit.emit(1, 'economy:add', 'Ana', 50, 10);
        await kit.emit(1, 'economy:add', 'Bob', 70, 0);
        await until(() => lastBalance(kit, 'Ana')?.[1] === 150 && lastBalance(kit, 'Bob')?.[1] === 170);
        const file = join(kit.base, 'data', 'economy.json');
        // the long debounce has not fired: nothing is written yet for Ana, but leaving flushes her record
        await kit.leave(1);
        await until(() => existsSync(file) && JSON.parse(readFileSync(file, 'utf8'))['p:Ana'] !== undefined);
        expect(JSON.parse(readFileSync(file, 'utf8'))['p:Ana']).toEqual({ money: 150, xp: 10 });
        expect(JSON.parse(readFileSync(file, 'utf8'))['p:Bob']).toBeUndefined();
        // stopping flushes the rest
        await kit.stop(true);
        const stored = JSON.parse(readFileSync(file, 'utf8'));
        expect(stored['p:Bob']).toEqual({ money: 170, xp: 0 });

        const again = await startKit({ resources: ['economy'], watch: WATCH, base: kit.base });
        await again.join(5, 'Ana');
        await until(() => lastBalance(again, 'Ana') !== undefined);
        expect(lastBalance(again, 'Ana')).toEqual(['Ana', 150, 1]);
        await again.stop();
    });

    it('shows the HUD, the faction and the /board overlay', async () => {
        const kit = await startKit({ resources: ['economy'], watch: WATCH, config: { economy: { startMoney: 100, boardRefreshMs: 250 } } });
        await kit.join(1, 'Ana');
        await kit.join(2, 'Bob');
        await until(() => lastBalance(kit, 'Bob') !== undefined);
        const texts = (id: number) => kit.host.uis.filter((entry) => entry.id === id && entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.el.k === 'text').map((entry) => (entry.message as { el: { text: string } }).el.text);
        await until(() => texts(1).includes('$100'));
        expect(kit.host.uis.some((entry) => entry.id === 1 && entry.message.t === 'ui' && entry.message.op === 'set' && entry.message.id === 'eco.xp')).toBe(true);

        await kit.emit(1, 'arena:team', 'Bob', 'Red');
        await kit.emit(1, 'economy:add', 'Bob', 900, 0);
        await until(() => lastBalance(kit, 'Bob')?.[1] === 1000);
        await kit.command(1, 'board');
        await until(() => texts(1).includes('Red'));
        expect(texts(1)).toContain('$1,000');
        expect(texts(1)).toContain('Faction');
        // Bob is richer, so he is the first row
        const order = texts(1).filter((text) => text === 'Bob' || text === 'Ana');
        expect(order.slice(0, 2)).toEqual(['Bob', 'Ana']);

        await kit.command(1, 'board');
        await until(() => kit.host.uis.some((entry) => entry.id === 1 && entry.message.t === 'ui' && entry.message.op === 'del' && entry.message.id === 'eco.b.back'));
        expect(kit.logs.filter((line) => line.includes('error'))).toEqual([]);
        await kit.stop();
    });
});
