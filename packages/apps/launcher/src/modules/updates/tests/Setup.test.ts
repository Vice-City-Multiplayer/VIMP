import Setup from '../services/Setup';
import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

const spawned = vi.hoisted(() => ({ calls: [] as unknown[][], fail: false }));

vi.mock('node:child_process', async (original) => ({
    ...await original<typeof import('node:child_process')>(),
    spawn: (...args: unknown[]) => {
        spawned.calls.push(args);
        const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
        queueMicrotask(() => {
            if(spawned.fail) child.emit('error', new Error('spawn ENOENT'));
            else child.emit('spawn');
        });
        return child;
    }
}));

describe('Setup', () => {
    afterEach(() => {
        spawned.calls = [];
        spawned.fail = false;
    });

    it('runs the installer silently, detached, and asks it to start SixM again', async () => {
        await new Setup().run('D:/updates/SixM-Setup-9.0.0.exe');

        expect(spawned.calls).toEqual([['D:/updates/SixM-Setup-9.0.0.exe', ['/S', '--updated', '--force-run'], { detached: true, stdio: 'ignore' }]]);
    });

    it('fails when the installer cannot start', async () => {
        spawned.fail = true;

        await expect(new Setup().run('D:/updates/missing.exe')).rejects.toThrow('spawn ENOENT');
    });
});
