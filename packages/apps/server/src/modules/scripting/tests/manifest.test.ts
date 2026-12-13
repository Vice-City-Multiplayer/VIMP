import { scanResources } from '../../relay/services/ResourceHost';
import { makeRoot, writeResource } from './fixtures';
import { rmSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';

describe('client manifest', () => {
    const root = makeRoot();
    afterAll(() => rmSync(root, { recursive: true, force: true }));

    it('never lists server scripts or config.json of a scripted resource', () => {
        writeResource(root, 'mixed', { 'resource.json': JSON.stringify({ version: '2.0.0', server: ['main.js'] }), 'main.js': 'secret', 'config.json': '{"key":1}', 'Mod.asi': 'x' });
        const { manifest, paths } = scanResources(root, () => undefined);

        expect(manifest.resources).toHaveLength(1);
        expect(manifest.resources[0]?.files.map((file) => file.path)).toEqual(['Mod.asi']);
        expect([...paths.keys()]).toEqual(['mixed/Mod.asi']);
    });

    it('leaves out a resource that only has server scripts', () => {
        const only = makeRoot();
        writeResource(only, 'logic', { 'resource.json': JSON.stringify({ server: ['main.js'] }), 'main.js': 'x', 'config.json': '{}' });

        expect(scanResources(only, () => undefined).manifest.resources).toEqual([]);
        rmSync(only, { recursive: true, force: true });
    });

    it('still serves config.json of a resource without server scripts', () => {
        const plain = makeRoot();
        writeResource(plain, 'cfg', { 'resource.json': '{}', 'config.json': '{}' });

        expect(scanResources(plain, () => undefined).manifest.resources[0]?.files.map((file) => file.path)).toEqual(['config.json']);
        rmSync(plain, { recursive: true, force: true });
    });
});
