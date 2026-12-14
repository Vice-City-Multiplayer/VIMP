import { Booted, bootExample, place } from './modes.helper';
import { until } from './fixtures';
import { afterEach, describe, expect, it } from 'vitest';

const route = (extra: Record<string, unknown> = {}) => ({
    pickups: [[100, 0, 0]],
    dropoffs: [[100, 500, 0], [100, 20, 0]],
    pickupRadius: 5,
    dropRadius: 5,
    minTripMeters: 150,
    base: 10,
    perMeter: 1,
    maxPay: 600,
    xp: 7,
    cooldownMs: 600,
    timeoutMs: 60000,
    passengerModel: '',
    ...extra
});
const MECH = { fee: 150, xp: 5, maxDistance: 15, requestTtlMs: 60000, requestCooldownMs: 100, pairCooldownMs: 600, cooldownMs: 50 };

describe('freeroam resource', () => {
    let env: Booted | null = null;
    afterEach(async () => {
        await env?.stop();
        env = null;
    });

    const start = async (override: Record<string, unknown> = {}) => {
        env = await bootExample('freeroam', { maxSpeed: 100000, taxi: route(), delivery: route(), mechanic: MECH, ...override });
        const ana = env.add(1, 'Ana', [0, 0, 0], {});
        const bob = env.add(2, 'Bob', [0, 0, 0], {});
        await env.host.emit({ type: 'join', player: ana });
        await env.host.emit({ type: 'join', player: bob });
        return { ana, bob };
    };
    const said = (text: string, id = 1) => env!.host.systems.some((entry) => entry.id === id && entry.text.includes(text));

    it('opens the job menu and starts a job from it', async () => {
        const { ana } = await start();
        await env!.command(ana, 'job');
        await until(() => env!.ui(1, 'job')?.k === 'menu');
        expect((env!.ui(1, 'job')?.items ?? [])[0]).toBe('Taxi driver');
        await env!.host.emit({ type: 'ui', player: ana, id: 'job', item: 0 });
        await until(() => env!.toasts(1).some((text) => text.includes('passenger is waiting')));
        await until(() => String(env!.ui(1, 'fr.job')?.text).startsWith('Pick up passenger: 100 m'));
    });

    it('requires a vehicle for the taxi', async () => {
        const { ana } = await start();
        place(ana, [0, 0, 0], null);
        await env!.command(ana, 'job', ['taxi']);
        await until(() => said('Get into a vehicle'));
    });

    it('pays a taxi trip by distance, then enforces the cooldown', async () => {
        const { ana } = await start();
        await env!.command(ana, 'job', ['taxi']);
        place(ana, [100, 0, 0]);
        await until(() => env!.toasts(1).some((text) => text.includes('Passenger on board')));
        place(ana, [100, 500, 0]);
        await until(() => env!.emitted('economy:add').length === 1);
        expect(env!.emitted('economy:add')[0]).toEqual(['Ana', 510, 7]);
        await env!.command(ana, 'job', ['delivery']);
        await until(() => said('Cooldown'));
    });

    it('does not pay trips faster than the speed limit', async () => {
        const { ana } = await start({ maxSpeed: 10 });
        await env!.command(ana, 'job', ['delivery']);
        place(ana, [100, 0, 0]);
        await until(() => env!.toasts(1).some((text) => text.includes('Package collected')));
        place(ana, [100, 500, 0]);
        await until(() => said('too fast'));
        expect(env!.emitted('economy:add')).toEqual([]);
    });

    it('lets a mechanic repair a requesting player once, near them, for a fee', async () => {
        const { ana, bob } = await start();
        await env!.command(bob, 'job', ['mechanic']);
        await until(() => said('on duty', 2));
        await env!.command(ana, 'repair');
        await until(() => env!.toasts(2).some((text) => text.includes('Ana needs a mechanic')));
        place(ana, [0, 0, 0], { bh: 300, eh: 900 });
        place(bob, [200, 0, 0]);
        await new Promise((resolve) => setTimeout(resolve, 100));
        await env!.command(bob, 'fix', ['Ana']);
        await until(() => said('Get closer', 2));
        place(bob, [5, 0, 0]);
        await new Promise((resolve) => setTimeout(resolve, 100));
        await env!.command(bob, 'fix', ['Ana']);
        await until(() => env!.actions(1, 'vehicleset').length === 1);
        expect(env!.actions(1, 'vehicleset')[0]).toMatchObject({ fix: true });
        await until(() => env!.emitted('economy:add').length === 1);
        expect(env!.emitted('economy:add')).toEqual([['Bob', 150, 5]]);
        await new Promise((resolve) => setTimeout(resolve, 100));
        await env!.command(bob, 'fix', ['Ana']);
        await until(() => said('did not ask', 2));
        await env!.command(bob, 'fix', ['Bob']);
        await until(() => said('Usage: /fix', 2));
        expect(env!.actions(1, 'vehicleset')).toHaveLength(1);
    });

    it('repairs but does not pay for an undamaged vehicle and needs a mechanic on duty', async () => {
        const { ana, bob } = await start();
        await env!.command(ana, 'repair');
        await until(() => said('No mechanic is on duty'));
        await env!.command(bob, 'job', ['mechanic']);
        await until(() => said('on duty', 2));
        await env!.command(ana, 'repair');
        await until(() => said('Mechanics were notified'));
        await env!.command(bob, 'fix', ['Ana']);
        await until(() => said('was fine', 2));
        expect(env!.emitted('economy:add')).toEqual([]);
    });

    it('pays with the tunables of the moment the trip ends', async () => {
        env = await bootExample('freeroam', { maxSpeed: 100000, taxi: route(), delivery: route(), mechanic: MECH }, { freeroam: { taxi: { maxPay: 100 } } });
        const ana = env.add(1, 'Ana', [0, 0, 0], {});
        await env.host.emit({ type: 'join', player: ana });
        await env.command(ana, 'job', ['taxi']);
        place(ana, [100, 0, 0]);
        await until(() => env!.toasts(1).some((text) => text.includes('Passenger on board')));
        env.setTunables({ freeroam: { taxi: { maxPay: 300, xp: 11 } } });
        await until(() => env!.logs.some((line) => line.includes('tunables: 2 changed')));
        await new Promise((resolve) => setTimeout(resolve, 100));
        place(ana, [100, 500, 0]);
        await until(() => env!.emitted('economy:add').length === 1);
        expect(env.emitted('economy:add')[0]).toEqual(['Ana', 300, 11]);
    });

    it('drops the job when the player leaves', async () => {
        const { ana } = await start();
        await env!.command(ana, 'job', ['delivery']);
        await until(() => env!.ui(1, 'fr.job') !== undefined);
        env!.host.roster.delete(1);
        await env!.host.emit({ type: 'leave', player: ana, why: 'quit' });
        await new Promise((resolve) => setTimeout(resolve, 150));
        expect(env!.logs.filter((line) => line.includes('error'))).toEqual([]);
    });
});
