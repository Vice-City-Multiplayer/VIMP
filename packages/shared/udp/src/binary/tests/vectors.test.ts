import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CASES, decodeVector, encodeVector, expectedDecode, Vector } from './vectorCases';

const FILE = new URL('../../../test-vectors/v2.json', import.meta.url);

const built = (): Vector[] => CASES.map((vector) => ({ ...vector, hex: encodeVector(vector)!.toString('hex') }));

if(process.env.WRITE_VECTORS === '1') writeFileSync(FILE, `${JSON.stringify(built(), null, 2)}\n`);

const stored: Vector[] = JSON.parse(readFileSync(FILE, 'utf8'));

describe('golden vectors', () => {
    it('lists every case', () => {
        expect(stored.map((vector) => vector.name)).toEqual(CASES.map((vector) => vector.name));
    });

    for(const vector of stored){
        it(`encodes ${vector.name} to the stored bytes`, () => {
            expect(encodeVector(vector)?.toString('hex')).toBe(vector.hex);
        });

        it(`decodes ${vector.name} back to its message`, () => {
            expect(decodeVector(vector, Buffer.from(vector.hex as string, 'hex'))).toEqual(expectedDecode(vector));
        });
    }
});
