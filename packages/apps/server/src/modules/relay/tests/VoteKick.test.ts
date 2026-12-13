import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import { Player } from '../contracts/player';
import GameServer from '../services/GameServer';
import VoteKick, { votesNeeded } from '../services/VoteKick';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const SETTLE_MS = 50;
const VOTE_MS = 60_000;
const COOLDOWN_MS = 120_000;
const BAN_MS = 15 * 60_000;

const silent = () => undefined;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const playerOf = (id: number, name: string, host = `10.0.0.${id}`): Player => ({
    id, key: `${host}:7000`, name, host, port: 7000, seenAt: 0, lastSeq: 0, state: null, tokens: 0, chattedAt: 0,
    health: 100, armour: 0, weapon: null, dead: false, diedAt: 0, kills: 0, deaths: 0, joinedAt: 0, hitTokens: 0, hitAt: 0
});

describe('/vote-kick on a server', () => {
    let server: GameServer;
    const clients: FakeClient[] = [];

    const joined = async (name: string) => {
        const created = new FakeClient(server.port);
        clients.push(created);
        created.send({ t: 'hello', v: 1, name });
        await created.next('welcome');
        return created;
    };

    beforeEach(async () => {
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: '', max: 8 }, silent);
        await server.start();
    });

    afterEach(async () => {
        for(const each of clients.splice(0)) each.close();
        await server.stop();
    });

    it('lists its commands right after the welcome', async () => {
        const ana = await joined('Ana');

        expect((await ana.next('sys')).text).toContain('/vote-kick <name or id>');
    });

    it('kicks the target once a majority of the others agrees and refuses its host', async () => {
        const [ana, bo, cy] = [await joined('Ana'), await joined('Bo'), await joined('Cy'), await joined('Dee')];

        ana.send({ t: 'chat', text: '/vote-kick Bo' });
        expect((await cy.next('sys', (message) => message.text.startsWith('Ana'))).text).toBe('Ana wants to kick Bo (1/2). Type /vote-kick Bo to agree.');
        cy.send({ t: 'chat', text: '/vote-kick bo' });

        expect((await bo.next('deny')).reason).toBe('kicked by vote');
        expect((await ana.next('left')).name).toBe('Bo');
        expect(server.names).toEqual(['Ana', 'Cy', 'Dee']);
        const again = new FakeClient(server.port);
        clients.push(again);
        again.send({ t: 'hello', v: 1, name: 'Bo' });
        expect((await again.next('deny')).reason).toMatch(/^kicked by vote: you can come back in 15 min$/);
    });

    it('keeps commands out of the chat', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');

        ana.send({ t: 'chat', text: '/fly now' });

        expect((await ana.next('sys', (message) => message.text.startsWith('Unknown'))).text).toMatch(/^Unknown command \/fly\. Server commands: \/vote-kick/);
        await wait(SETTLE_MS);
        await expect(bo.next('chat')).rejects.toThrow();
    });

    it('needs at least three players', async () => {
        const ana = await joined('Ana');
        await joined('Bo');

        ana.send({ t: 'chat', text: '/vote-kick Bo' });

        expect((await ana.next('sys', (message) => message.text.startsWith('A vote'))).text).toBe('A vote needs at least 3 players in the game.');
        expect(server.names).toEqual(['Ana', 'Bo']);
    });

    it('runs one vote at a time', async () => {
        const [ana, , cy] = [await joined('Ana'), await joined('Bo'), await joined('Cy'), await joined('Dee')];

        ana.send({ t: 'chat', text: '/vote-kick Bo' });
        await cy.next('sys', (message) => message.text.startsWith('Ana'));
        cy.send({ t: 'chat', text: '/vote-kick Dee' });

        expect((await cy.next('sys', (message) => message.text.startsWith('A vote'))).text).toBe('A vote to kick Bo is already running.');
        expect(server.names).toHaveLength(4);
    });

    it('keeps the chat rate limit for commands', async () => {
        const ana = await joined('Ana');
        await joined('Bo');
        await joined('Cy');

        ana.send({ t: 'chat', text: '/vote-kick Bo' });
        ana.send({ t: 'chat', text: '/vote-kick Cy' });
        await ana.next('sys', (message) => message.text.startsWith('Ana wants'));
        await wait(SETTLE_MS);

        await expect(ana.next('sys', (message) => message.text.startsWith('A vote'))).rejects.toThrow();
    });
});

describe('VoteKick', () => {
    const ana = playerOf(1, 'Ana');
    const bo = playerOf(2, 'Bo');
    const cy = playerOf(3, 'Cy');
    const dee = playerOf(4, 'Dee');
    const players = [ana, bo, cy, dee];
    let announced: string[];
    let told: string[];
    let kicked: Player[];
    let votes: VoteKick;

    beforeEach(() => {
        announced = [];
        told = [];
        kicked = [];
        votes = new VoteKick({ announce: (text) => announced.push(text), tell: (_, text) => told.push(text), kick: (player) => kicked.push(player) });
    });

    it('needs a majority of the others and never fewer than two votes', () => {
        expect([3, 4, 5, 6, 7, 16].map(votesNeeded)).toEqual([2, 2, 3, 3, 4, 8]);
    });

    it('finds the target by id too', () => {
        votes.vote(ana, '2', players, 0);

        expect(announced).toEqual(['Ana wants to kick Bo (1/2). Type /vote-kick Bo to agree.']);
    });

    it('fails a vote that does not pass within a minute', () => {
        votes.vote(ana, 'Bo', players, 0);
        votes.expire(VOTE_MS - 1, players);
        votes.expire(VOTE_MS, players);
        votes.vote(cy, 'Bo', players, VOTE_MS + 1);

        expect(announced).toEqual([
            'Ana wants to kick Bo (1/2). Type /vote-kick Bo to agree.',
            'The vote to kick Bo failed (1/2).',
            'Cy wants to kick Bo (1/2). Type /vote-kick Bo to agree.'
        ]);
        expect(kicked).toEqual([]);
    });

    it('lets a player start a vote again only after a cooldown', () => {
        votes.vote(ana, 'Bo', players, 0);
        votes.expire(VOTE_MS, players);
        votes.vote(ana, 'Bo', players, VOTE_MS);
        votes.vote(ana, 'Bo', players, COOLDOWN_MS);

        expect(told).toEqual(['You can start another vote in 60 s.']);
        expect(announced.at(-1)).toMatch(/^Ana wants to kick Bo/);
    });

    it('does not let the target vote nor anyone vote twice', () => {
        votes.vote(ana, 'Bo', players, 0);
        votes.vote(ana, 'Bo', players, 1);
        votes.vote(bo, 'Bo', players, 1);

        expect(told).toEqual(['You already voted to kick Bo.', 'You cannot vote to kick yourself.']);
        expect(kicked).toEqual([]);
    });

    it('ends the vote when the target leaves', () => {
        votes.vote(ana, 'Bo', players, 0);
        votes.left(bo, [ana, cy, dee], 1);
        votes.vote(cy, 'Dee', [ana, cy, dee], 2);

        expect(announced.slice(1)).toEqual(['The vote to kick Bo ended: they left.', 'Cy wants to kick Dee (1/2). Type /vote-kick Dee to agree.']);
    });

    it('refuses the kicked host for fifteen minutes', () => {
        votes.vote(ana, 'Bo', players, 0);
        votes.vote(cy, 'Bo', players, 0);

        expect(kicked).toEqual([bo]);
        expect(votes.refusalFor(bo.host, BAN_MS - 1)).toBe('kicked by vote: you can come back in 1 min');
        expect(votes.refusalFor(ana.host, 0)).toBeNull();
        expect(votes.refusalFor(bo.host, BAN_MS)).toBeNull();
    });
});
