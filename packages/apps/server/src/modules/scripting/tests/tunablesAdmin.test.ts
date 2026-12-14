import { pause, startKit, until } from './exampleKit';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const ADMIN = {
    admin: {
        'resource.json': JSON.stringify({ server: ['main.js'] }),
        'main.js': `
            const roles = { Ana: 'admin', Bob: 'mod', Cy: null };
            vimp.on('admin:isStaff', (id, name) => {
                if(name === 'Dan') return;
                vimp.emit('admin:staff', id, name, roles[name] ?? null);
            });
        `
    }
};

const boot = async () => {
    const kit = await startKit({
        resources: ['tunables-admin', 'economy'],
        watch: ['tunablesChanged'],
        extra: ADMIN,
        tunables: { economy: { startMoney: 700 }, race: { prizes: [{ amount: 1, xp: 2 }] } },
        config: { 'tunables-admin': { handshakeMs: 300 } }
    });
    for(const [id, name] of [[1, 'Ana'], [2, 'Bob'], [3, 'Cy'], [4, 'Dan']] as const) await kit.join(id, name);
    return kit;
};

describe('tunables-admin resource', () => {
    it('lets staff list and get values', async () => {
        const kit = await boot();
        await kit.command(2, 'tunable', 'list');
        await until(() => kit.said(2).some((line) => line.includes('economy.startMoney = 700')));
        expect(kit.said(2).some((line) => line.includes('race.prizes = [{"amount":1,"xp":2}]'))).toBe(true);
        await kit.command(2, 'tunable', 'list', 'eco');
        await kit.command(2, 'tunable', 'get', 'economy.startMoney');
        await until(() => kit.said(2).includes('economy.startMoney = 700'));
        await kit.command(2, 'tunable', 'get', 'nothing.here');
        await until(() => kit.said(2).some((line) => line.includes('nothing.here is not set')));
        await kit.stop();
    });

    it('sets a value for an admin: writes the file and fires tunablesChanged', async () => {
        const kit = await boot();
        await kit.command(1, 'tunable', 'set', 'economy.startMoney', '950');
        await until(() => kit.said(1).includes('economy.startMoney = 950'));
        await until(() => JSON.parse(readFileSync(kit.tunablesFile, 'utf8')).economy.startMoney === 950);
        await kit.waitEvents('tunablesChanged', 1);
        expect(kit.events('tunablesChanged')[0]).toEqual([['economy.startMoney']]);
        await kit.command(1, 'tunable', 'get', 'economy.startMoney');
        await until(() => kit.said(1).filter((line) => line === 'economy.startMoney = 950').length === 2);
        await kit.command(1, 'tunable', 'set', 'tunables-admin.note', '"two words"');
        await until(() => kit.said(1).includes('tunables-admin.note = "two words"'));
        await kit.stop();
    });

    it('denies a mod for set, a player without a role, and a missing answer', async () => {
        const kit = await boot();
        await kit.command(2, 'tunable', 'set', 'economy.startMoney', '1');
        await kit.command(3, 'tunable', 'get', 'economy.startMoney');
        await until(() => kit.said(2).includes('You are not allowed to do that.') && kit.said(3).includes('You are not allowed to do that.'));
        await kit.command(4, 'tunable', 'get', 'economy.startMoney');
        await pause(100);
        expect(kit.said(4)).toEqual([]);
        await until(() => kit.said(4).some((line) => line.includes('Cannot check your permissions')));
        expect(JSON.parse(readFileSync(kit.tunablesFile, 'utf8')).economy.startMoney).toBe(700);
        await kit.stop();
    });

    it('rejects bad input before asking the admin resource and refuses invalid values', async () => {
        const kit = await boot();
        await kit.command(1, 'tunable', 'set', 'bad key', '1');
        await kit.command(1, 'tunable', 'set', 'economy.startMoney', 'not-json');
        await kit.command(1, 'tunable', 'get');
        await kit.command(1, 'tunable', 'set', 'economy.startMoney', 'null');
        await until(() => kit.said(1).some((line) => line.startsWith('Refused:')));
        expect(kit.said(1).filter((line) => line.startsWith('Usage:'))).toHaveLength(2);
        expect(kit.said(1).some((line) => line.includes('must be JSON'))).toBe(true);
        expect(JSON.parse(readFileSync(kit.tunablesFile, 'utf8')).economy.startMoney).toBe(700);
        await kit.stop();
    });
});
