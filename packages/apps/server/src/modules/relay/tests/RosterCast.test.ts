import { RosterMessage } from '@vimp/contracts/wire/messages';
import { describe, expect, it } from 'vitest';
import RosterCast, { RosterMember, ROSTER_BYTES, rosterPeriod } from '../services/RosterCast';

const crowd = (count: number, name = (id: number) => `P${id}`): RosterMember[] => Array.from({ length: count }, (_, index) => ({ id: index + 1, name: name(index + 1), state: { p: [index + 0.04, 2.26, -3], h: 0, m: 'a' } }));

const parsed = (cast: RosterCast) => cast.datagrams.map((datagram) => JSON.parse(datagram) as RosterMessage);

describe('RosterCast', () => {
    it('computes the period from the crowd', () => {
        expect(rosterPeriod(10)).toBe(2000);
        expect(rosterPeriod(200)).toBe(2000);
        expect(rosterPeriod(1000)).toBe(5000);
        expect(rosterPeriod(2000)).toBe(20000);
    });

    it('lists everyone once, sorted, with consistent fields and rounded positions', () => {
        const cast = new RosterCast();
        cast.build(crowd(300).reverse(), 0);
        const messages = parsed(cast);
        const ids = messages.flatMap((message) => message.pl.map((entry) => entry[0]));

        expect(ids).toEqual(Array.from({ length: 300 }, (_, index) => index + 1));
        let offset = 0;
        for(const message of messages){
            expect(message.n).toBe(300);
            expect(message.g).toBe(1);
            expect(message.ms).toBe(rosterPeriod(300));
            expect(message.o).toBe(offset);
            expect(message.pl.length).toBeLessThanOrEqual(40);
            offset += message.pl.length;
        }
        expect(messages[0]?.pl[0]).toEqual([1, 'P1', 0, 2.3, -3]);
    });

    it('keeps datagrams small with long names', () => {
        const cast = new RosterCast();
        cast.build(crowd(300, (id) => `${id}-${'é'.repeat(60)}`), 0);

        expect(cast.datagrams.length).toBeGreaterThan(8);
        for(const datagram of cast.datagrams) expect(Buffer.byteLength(datagram)).toBeLessThan(ROSTER_BYTES + 100);
        expect(parsed(cast)[0]?.pl[0]?.[1]).toHaveLength(32);
    });

    it('lists players without a position at the origin', () => {
        const cast = new RosterCast();
        cast.build([{ id: 4, name: 'Bo', state: null }], 0);

        expect(parsed(cast)[0]?.pl).toEqual([[4, 'Bo', 0, 0, 0]]);
    });

    it('wraps the generation', () => {
        const cast = new RosterCast();
        for(let index = 0; index < 3; index++) cast.build(crowd(2), index);

        expect(cast.generation).toBe(3);
    });

    it('sends nothing to a lone player', () => {
        const cast = new RosterCast();
        const sent: number[] = [];
        cast.tick(crowd(1), 0, (_, id) => sent.push(id));

        expect(sent).toEqual([]);
    });

    it('sends each client once per period and drops leavers', () => {
        const cast = new RosterCast();
        const sent: number[] = [];
        const send = (_: string, id: number) => sent.push(id);
        const members = crowd(3);

        cast.tick(members, 0, send);
        expect(sent.sort()).toEqual([1, 2, 3]);
        cast.tick(members, 1000, send);
        expect(sent).toHaveLength(3);
        cast.tick(members.slice(0, 2), 2100, send);
        expect(sent).toHaveLength(5);
        expect(cast.generation).toBe(2);
        expect(parsed(cast)[0]?.n).toBe(2);
    });

    it('serves a joiner after the next rebuild', () => {
        const cast = new RosterCast();
        const sent: number[] = [];
        const send = (_: string, id: number) => sent.push(id);
        cast.tick(crowd(2), 0, send);
        cast.tick(crowd(3), 100, send);
        expect(sent).toHaveLength(2);
        cast.tick(crowd(3), 600, send);

        expect(sent.slice(2)).toEqual([3]);
        expect(cast.generation).toBe(2);
    });

    it('builds 2000 players quickly', () => {
        const cast = new RosterCast();
        const members = crowd(2000);
        const started = performance.now();
        cast.build(members, 0);

        expect(performance.now() - started).toBeLessThan(50);
        expect(cast.datagrams.length).toBeGreaterThanOrEqual(50);
    });
});
