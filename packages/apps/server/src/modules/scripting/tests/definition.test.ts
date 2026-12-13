import { readDefinition } from '../services/definition';
import { makeRoot, writeResource } from './fixtures';
import { rmSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';

describe('readDefinition', () => {
    const root = makeRoot();
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it('reads a valid resource.json', () => {
        writeResource(root, 'ok', { 'resource.json': JSON.stringify({ version: '1.0.0', description: 'd', author: 'a', server: ['main.js'], tickRate: 2 }), 'main.js': '' });
        const result = readDefinition(root, 'ok');

        expect(result).toMatchObject({ ok: true, definition: { version: '1.0.0', description: 'd', author: 'a', server: ['main.js'], tickRate: 2 } });
    });

    it('treats a resource without resource.json as having no server scripts', () => {
        writeResource(root, 'plain', { 'a.asi': 'x' });

        expect(readDefinition(root, 'plain')).toMatchObject({ ok: true, definition: { server: [] } });
    });

    it.each([
        ['broken json', '{nope', 'not valid JSON'],
        ['an array', '[]', 'must be a JSON object'],
        ['server not a list', '{"server":"main.js"}', '"server" must be a list'],
        ['a traversal path', '{"server":["../x.js"]}', 'relative .js path'],
        ['a non script', '{"server":["a.txt"]}', 'relative .js path'],
        ['a missing file', '{"server":["gone.js"]}', 'does not exist'],
        ['a bad tick rate', '{"server":[],"tickRate":1000}', 'tickRate']
    ])('reports %s instead of throwing', (name, json, message) => {
        const id = `bad-${name.replace(/ /g, '-')}`;
        writeResource(root, id, { 'resource.json': json });
        const result = readDefinition(root, id);

        expect(result.ok).toBe(false);
        expect(result.ok ? '' : result.error).toContain(message);
    });
});
