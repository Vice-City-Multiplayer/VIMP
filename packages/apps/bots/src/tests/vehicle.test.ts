import { extrasOf, lightsOf, plateOf, rgbOf, steeringOf } from '../vehicle';
import { LIGHT_HEAD, LIGHT_LEFT, LIGHT_REVERSE, LIGHT_RIGHT } from '@vimp/contracts/wire/vehicle';
import { describe, expect, it } from 'vitest';

describe('bot vehicle extras', () => {
    it('steers from the turn rate and not when slow', () => {
        expect(steeringOf(14, 0)).toBe(0);
        expect(steeringOf(14, 0.5)).toBeGreaterThan(0);
        expect(steeringOf(14, -0.5)).toBeLessThan(0);
        expect(steeringOf(0.5, 1)).toBe(0);
        expect(steeringOf(14, 99)).toBe(1);
    });

    it('colours differ per bot and stay valid', () => {
        const all = new Set(Array.from({ length: 20 }, (_, index) => rgbOf(index)));
        expect(all.size).toBeGreaterThan(15);
        for(const colour of all) expect(colour).toMatch(/^[0-9a-f]{6}$/);
        expect(plateOf(2)).toBe('BOT0003');
    });

    it('lights follow steering and direction', () => {
        expect(lightsOf(10, 0.5) & LIGHT_LEFT).toBeTruthy();
        expect(lightsOf(10, -0.5) & LIGHT_RIGHT).toBeTruthy();
        expect(lightsOf(-3, 0) & LIGHT_REVERSE).toBeTruthy();
        expect(lightsOf(10, 0) & LIGHT_HEAD).toBeTruthy();
    });

    it('sends identity on the first tick and then only the moving parts', () => {
        const first = extrasOf(3, 14, 0.2, 0);
        expect(first.c).toBeDefined();
        expect(first.pl).toBe('BOT0004');
        const later = extrasOf(3, 14, 0.2, 5);
        expect(Object.keys(later).sort()).toEqual(['l', 'sa', 'ws']);
    });
});
