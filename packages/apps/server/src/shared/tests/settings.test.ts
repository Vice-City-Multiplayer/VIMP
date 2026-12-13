import { settingsFrom } from '../settings';
import { describe, expect, it } from 'vitest';

describe('settingsFrom', () => {
    it('fills what the file leaves out', () => {
        const settings = settingsFrom('{ "name": "Home", "max": 4 }', 'server.json');

        expect(settings).toMatchObject({ name: 'Home', max: 4, port: 7788, password: '' });
    });

    it('accepts a public host to announce', () => {
        const settings = settingsFrom('{ "publicHost": "play.example.com" }', 'server.json');

        expect(settings.publicHost).toBe('play.example.com');
    });

    it('accepts a minimum VIMP version and refuses one that is not x.y.z', () => {
        expect(settingsFrom('{ "need": "0.7.0" }', 'server.json').need).toBe('0.7.0');
        expect(() => settingsFrom('{ "need": "latest" }', 'server.json')).toThrow(/server\.json\.need/);
    });

    it('names the field that is wrong', () => {
        expect(() => settingsFrom('{ "max": 0 }', 'server.json')).toThrow(/server\.json\.max/);
    });

    it('turns pvp on by default and accepts false', () => {
        expect(settingsFrom('{}', 'server.json').pvp).toBe(true);
        expect(settingsFrom('{ "pvp": false }', 'server.json').pvp).toBe(false);
        expect(() => settingsFrom('{ "pvp": "no" }', 'server.json')).toThrow(/server\.json\.pvp/);
    });

    it('refuses a field it does not know', () => {
        expect(() => settingsFrom('{ "maxPlayers": 4 }', 'server.json')).toThrow(/maxPlayers/);
    });

    it('refuses a file that is not JSON', () => {
        expect(() => settingsFrom('name = Casa', 'server.json')).toThrow('server.json is not JSON');
    });
});
