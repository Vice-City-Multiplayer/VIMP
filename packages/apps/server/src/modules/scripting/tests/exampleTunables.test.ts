import { parseTunables } from '../services/tunableTree';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('examples/tunables.json', () => {
    it('is a valid tunables file that mirrors the config.json defaults it lists', () => {
        const file = join(__dirname, '..', '..', '..', '..', '..', '..', '..', 'examples', 'tunables.json');
        const parsed = parseTunables(readFileSync(file, 'utf8'));
        expect(parsed.ok).toBe(true);
        if(!parsed.ok) return;
        expect(parsed.values.get('economy.startMoney')).toBe(500);
        expect(parsed.values.get('race.prizes')).toEqual([{ amount: 5000, xp: 300 }, { amount: 3000, xp: 200 }, { amount: 1500, xp: 100 }]);
        expect(parsed.values.get('world.weather.types.RAIN')).toBe(2);
    });
});
