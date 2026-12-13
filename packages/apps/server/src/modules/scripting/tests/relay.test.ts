import FakeClient from '../../../../tests/fake-client';
import { defaultSettings } from '../../../shared/settings';
import GameServer from '../../relay/services/GameServer';
import { createScripting } from '../index';
import Scripting from '../services/Scripting';
import { makeRoot, writeResource } from './fixtures';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const silent = () => undefined;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('scripts on a real relay', () => {
    let server: GameServer;
    let scripting: Scripting;
    const clients: FakeClient[] = [];

    const joined = async (name: string) => {
        const created = new FakeClient(server.port);
        clients.push(created);
        created.send({ t: 'hello', v: 1, name });
        await created.next('welcome');
        return created;
    };

    beforeEach(async () => {
        const root = makeRoot();
        writeResource(root, 'rules', {
            'resource.json': JSON.stringify({ name: 'rules', server: ['main.js'] }),
            'main.js': `
                vimp.on('playerChat', (player, text, cancel) => { if(text.includes('badword')) cancel(); });
                vimp.registerCommand('heal', (player) => { player.setHealth(1000); player.notify('healed'); }, { help: 'refills your health' });
                vimp.on('playerJoin', (player) => player.ui.toast('hi ' + player.name));
            `
        });
        server = new GameServer({ ...defaultSettings, host: '127.0.0.1', port: 0, resources: root, max: 8 }, silent);
        await server.start();
        scripting = createScripting(server.relayHost, root, silent);
        await scripting.start();
    });

    afterEach(async () => {
        for(const each of clients.splice(0)) each.close();
        await scripting.stop();
        await server.stop();
    });

    it('lists script commands in the hints and runs them', async () => {
        const ana = await joined('Ana');
        expect((await ana.next('sys', (message) => message.text.includes('/heal'))).text).toContain('refills your health');

        ana.send({ t: 'chat', text: '/heal' });
        const action = await ana.next('act');
        expect(action).toMatchObject({ a: 'health', hp: 1000 });
        expect(await ana.next('act', (message) => message.a === 'notify')).toMatchObject({ text: 'healed' });
    });

    it('lets a script cancel a chat line before it is relayed', async () => {
        const ana = await joined('Ana');
        const bo = await joined('Bo');

        ana.send({ t: 'chat', text: 'a badword here' });
        await wait(150);
        await expect(bo.next('chat')).rejects.toThrow();

        ana.send({ t: 'chat', text: 'hello' });
        expect((await bo.next('chat')).text).toBe('hello');
    });

    it('shows a toast sent from a join handler', async () => {
        const ana = await joined('Ana');

        const ui = await ana.next('ui');
        expect(ui).toMatchObject({ op: 'set', el: { k: 'toast', text: 'hi Ana' } });
    });
});
