import { optionsFrom } from '../options';
import { describe, expect, it } from 'vitest';

describe('bot options', () => {
    it('reads a server, a mode and a position', () => {
        const options = optionsFrom(['--server', 'example.com:7790', '--count', '3', '--mode', 'drive', '--at', '1, 2.5, -3', '--vehicle', 'ABC']);
        expect(options).toMatchObject({ host: 'example.com', port: 7790, count: 3, mode: 'drive', at: [1, 2.5, -3], vehicle: 'abc', ped: '0', radius: 12 });
    });

    it('defaults to the game port', () => {
        expect(optionsFrom(['--server', 'example.com']).port).toBe(7788);
    });

    it('refuses bad input', () => {
        expect(() => optionsFrom(['--mode', 'fly'])).toThrow(/--mode/);
        expect(() => optionsFrom(['--count', '2001'])).toThrow(/--count/);
        expect(() => optionsFrom(['--at', '1,2'])).toThrow(/--at/);
        expect(() => optionsFrom(['--vehicle', 'car'])).toThrow(/--vehicle/);
        expect(() => optionsFrom(['--name', 'a b'])).toThrow(/--name/);
    });
});
