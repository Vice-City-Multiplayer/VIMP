import { settingsFrom } from '../settings';
import { describe, expect, it } from 'vitest';

describe('settingsFrom', () => {
    it('fills what the file leaves out', () => {
        const settings = settingsFrom('{ "name": "Home", "max": 4 }', 'server.json');

        expect(settings).toMatchObject({ name: 'Home', max: 4, port: 7788, password: '' });
    });

    it('names the field that is wrong', () => {
        expect(() => settingsFrom('{ "max": 0 }', 'server.json')).toThrow(/server\.json\.max/);
    });

    it('refuses a field it does not know', () => {
        expect(() => settingsFrom('{ "maxPlayers": 4 }', 'server.json')).toThrow(/maxPlayers/);
    });

    it('refuses a file that is not JSON', () => {
        expect(() => settingsFrom('name = Casa', 'server.json')).toThrow('server.json is not JSON');
    });
});
