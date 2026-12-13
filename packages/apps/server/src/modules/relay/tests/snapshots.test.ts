import { Player } from '../contracts/player';
import Snapshots, { CELL_METERS, FAR_EVERY_TICKS, FAR_PLAYERS, Interest, NEAR_PLAYERS, RESELECT_TICKS, shareOf, snapshotsFor } from '../services/snapshots';
import { describe, expect, it } from 'vitest';

const at = (id: number, x: number, y: number): Player => ({
    id, key: `k${id}`, name: `P${id}`, host: '10.0.0.1', port: 7000 + id, seenAt: 0, lastSeq: 0, tokens: 0, chattedAt: 0,
    health: 100, armour: 0, weapon: null, dead: false, diedAt: 0, kills: 0, deaths: 0, joinedAt: 0, hitTokens: 0, hitAt: 0,
    state: { p: [x, y, 0], h: 0, m: '1' }
});

const idsOf = (packets: ReturnType<typeof snapshotsFor>) => packets.flatMap((packet) => packet.pl.map((player) => player.id));

describe('snapshot interest', () => {
    it('sends the nearest players first and never the recipient', () => {
        const players = [at(1, 0, 0), at(2, 50, 0), at(3, 10, 0), at(4, 5000, 0)];

        expect(idsOf(snapshotsFor(players[0], players, 1))).toEqual([3, 2, 4]);
    });

    it('sends the nearest every tick and the next ring every few ticks', () => {
        const players = Array.from({ length: 200 }, (_, index) => at(index + 1, index, 0));
        const me = players[0];

        expect(idsOf(snapshotsFor(me, players, 1))).toHaveLength(NEAR_PLAYERS);
        expect(idsOf(snapshotsFor(me, players, FAR_EVERY_TICKS))).toHaveLength(NEAR_PLAYERS + FAR_PLAYERS);
        expect(idsOf(snapshotsFor(me, players, 1)).slice(0, 3)).toEqual([2, 3, 4]);
    });

    it('fits six players per packet', () => {
        const players = Array.from({ length: 14 }, (_, index) => at(index + 1, index, 0));

        expect(snapshotsFor(players[0], players, 1).map((packet) => packet.pl.length)).toEqual([6, 6, 1]);
    });

    it('finds players across cell borders', () => {
        const players = [at(1, CELL_METERS - 1, 0), at(2, CELL_METERS + 1, 0), at(3, -1, -1)];

        expect(new Interest(players).nearest(players[0], 5).map((player) => player.id)).toEqual([2, 3]);
    });

    it('sends everyone on a small server, however far away they are', () => {
        const players = [at(1, 0, 0), at(2, 7000, 1400), at(3, -3000, -6000)];

        expect(idsOf(snapshotsFor(players[0], players, 1))).toEqual([3, 2]);
        expect(new Snapshots().plan(players, 1)[0][1].flatMap((packet) => JSON.parse(packet).pl.map((player: { id: number }) => player.id))).toEqual([3, 2]);
    });

    it('still sends some players to a recipient without a position', () => {
        const players = [{ ...at(1, 0, 0), state: null }, at(2, 0, 0), { ...at(3, 0, 0), state: null }];

        expect(idsOf(snapshotsFor(players[0], players, 1))).toEqual([2]);
    });

    it('handles 2000 players fast enough for a 15 Hz tick', () => {
        const players = Array.from({ length: 2000 }, (_, index) => at(index + 1, (index * 7919) % 6000, (index * 104729) % 6000));
        const snapshots = new Snapshots();
        snapshots.plan(players, 0);
        const started = performance.now();
        let packets = 0;
        for(let tick = 1; tick <= 15; tick++) for(const [, each] of snapshots.plan(players, tick)) packets += each.length;
        expect(packets).toBeGreaterThan(0);
        expect((performance.now() - started) / 15).toBeLessThan(40);
    });

    it('plans the same picks as JSON packets and refreshes them over a few ticks', () => {
        const players = [at(1, 0, 0), at(2, 50, 0), at(3, 10, 0)];
        const snapshots = new Snapshots();
        const ids = (tick: number) => JSON.parse(snapshots.plan(players, tick)[0][1][0]).pl.map((player: { id: number }) => player.id);

        expect(ids(1)).toEqual([3, 2]);
        players[2] = at(3, 900, 0);
        let tick = 2;
        while((1 + tick) % RESELECT_TICKS !== 0) expect(ids(tick++)).toEqual([3, 2]);
        expect(ids(tick)).toEqual([2, 3]);
    });

    it('shares a packet budget so big servers stay inside it', () => {
        expect(shareOf(10)).toEqual({ every: 1, near: NEAR_PLAYERS, far: FAR_PLAYERS });
        expect(shareOf(200)).toEqual({ every: 1, near: NEAR_PLAYERS, far: FAR_PLAYERS });
        expect(shareOf(500)).toEqual({ every: 1, near: 24, far: 0 });
        expect(shareOf(1000)).toEqual({ every: 1, near: 12, far: 0 });
        expect(shareOf(2000)).toEqual({ every: 2, near: 12, far: 0 });
        expect(shareOf(100_000)).toEqual({ every: 100, near: 12, far: 0 });
    });

    it('sends a crowded server every other tick, to half of the players each time', () => {
        const players = Array.from({ length: 2000 }, (_, index) => at(index + 1, index % 100, Math.floor(index / 100)));
        const snapshots = new Snapshots();
        const sent = snapshots.plan(players, 1).filter(([, packets]) => packets.length > 0);

        expect(sent).toHaveLength(1000);
        expect(sent.every(([, packets]) => packets.length === 2)).toBe(true);
    });
});

describe('combat fields in snapshots', () => {
    it('carries health, weapon, aim and the dead flag', () => {
        const ana = at(1, 0, 0);
        const bo = at(2, 5, 0);
        bo.state = { p: [5, 0, 0], h: 0, m: '1', hp: 40, ar: 10, w: 'ab', aim: [1, 2, 3], fire: true };
        bo.dead = true;

        const [snap] = snapshotsFor(ana, [ana, bo], 1);

        expect(snap.pl[0]).toMatchObject({ id: 2, hp: 40, ar: 10, w: 'ab', aim: [1, 2, 3], fire: true, dead: true });
    });
});
