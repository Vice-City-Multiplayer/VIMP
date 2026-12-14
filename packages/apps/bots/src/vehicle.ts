import { VehicleExtras, LIGHT_BRAKE, LIGHT_HEAD, LIGHT_LEFT, LIGHT_REVERSE, LIGHT_RIGHT } from '@vimp/contracts/wire/vehicle';

const WHEELBASE = 2.7;
const MAX_STEER = 0.6;
const IDENTITY_EVERY = 30;
const INDICATE_ABOVE = 0.15;
const PALETTE_SIZE = 160;
const GOLDEN = 0.618034;

export const steeringOf = (speed: number, yawRate: number) => {
    if(Math.abs(speed) < 1.5 || !Number.isFinite(yawRate)) return 0;
    const steer = Math.atan((WHEELBASE * yawRate) / speed) / MAX_STEER;
    return Math.round(Math.max(-1, Math.min(1, steer)) * 100) / 100;
};

export const rgbOf = (index: number) => {
    const hue = (index * GOLDEN) % 1;
    const channel = (offset: number) => {
        const k = (offset + hue * 6) % 6;
        return Math.round(255 * (1 - Math.max(0, Math.min(k, 4 - k, 1))));
    };
    return [channel(5), channel(3), channel(1)].map((value) => value.toString(16).padStart(2, '0')).join('');
};

export const plateOf = (index: number) => `BOT${String(index + 1).padStart(4, '0')}`.slice(0, 8);

export const lightsOf = (speed: number, steer: number) => {
    let mask = LIGHT_HEAD;
    if(steer > INDICATE_ABOVE) mask |= LIGHT_LEFT;
    else if(steer < -INDICATE_ABOVE) mask |= LIGHT_RIGHT;
    if(speed < -0.6) mask |= LIGHT_REVERSE;
    if(Math.abs(speed) < 0.3) mask |= LIGHT_BRAKE;
    return mask;
};

export const extrasOf = (index: number, speed: number, yawRate: number, tick: number): VehicleExtras => {
    const steer = steeringOf(speed, yawRate);
    const dynamic: VehicleExtras = { sa: steer, ws: Math.round(Math.max(-300, Math.min(300, speed)) * 10) / 10, l: lightsOf(speed, steer) };
    if(tick % IDENTITY_EVERY !== 0) return dynamic;
    return {
        ...dynamic,
        c: [(index * 7) % PALETTE_SIZE, (index * 13 + 5) % PALETTE_SIZE],
        k: [rgbOf(index), rgbOf(index + 40)],
        pl: plateOf(index),
        bh: 1000,
        eh: 1000,
        e: true
    };
};
