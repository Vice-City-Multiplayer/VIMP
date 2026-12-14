const POSITION_SCALE = 64;
const POSITION_LIMIT = 0x7fffff;
const ANGLE_STEPS = 65536;
const SPEED_SCALE = 8;
const SPEED_MAX_CODE = 255;
const HEALTH_SCALE = 4;
const HEALTH_MAX = 1000;
const HEX_PATTERN = /^(0|[1-9a-f][0-9a-f]{0,15})$/;
const SEAT_MIN = -1;
const SEAT_MAX = 15;
const U32_MAX = 0xffffffff;

export const ACTIONS = ['idle', 'walk', 'run', 'sprint', 'jump', 'fall', 'swim', 'climb'];

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

export const positionCode = (value: unknown): number | null => {
    if(!finite(value)) return null;
    const code = Math.floor(value * POSITION_SCALE + 0.5);
    return Math.abs(code) <= POSITION_LIMIT ? code : null;
};

export const positionValue = (code: number) => code / POSITION_SCALE;

export const vectorCode = (value: unknown, code: (item: unknown) => number | null): number[] | null => {
    if(!Array.isArray(value) || value.length !== 3) return null;
    const out: number[] = [];
    for(const item of value){
        const each = code(item);
        if(each === null) return null;
        out.push(each);
    }
    return out;
};

export const angleCode = (value: unknown): number | null => {
    if(!finite(value)) return null;
    const turns = ((value % 360) + 360) % 360;
    return Math.floor((turns / 360) * ANGLE_STEPS + 0.5) % ANGLE_STEPS;
};

export const angleValue = (code: number) => (code * 360) / ANGLE_STEPS;

export const speedCode = (value: unknown): number | null => {
    if(!finite(value) || value < 0) return null;
    const code = Math.floor(value * SPEED_SCALE + 0.5);
    return code <= SPEED_MAX_CODE ? code : null;
};

export const speedValue = (code: number) => code / SPEED_SCALE;

export const healthCode = (value: unknown): number | null => {
    if(!finite(value) || value < 0 || value > HEALTH_MAX) return null;
    return Math.floor(value * HEALTH_SCALE + 0.5);
};

export const healthValue = (code: number) => code / HEALTH_SCALE;

export const hexCode = (value: unknown): bigint | null => (typeof value === 'string' && HEX_PATTERN.test(value) ? BigInt(`0x${value}`) : null);

export const hexValue = (code: bigint) => code.toString(16);

export const seatCode = (value: unknown): number | null => (Number.isInteger(value) && (value as number) >= SEAT_MIN && (value as number) <= SEAT_MAX ? (value as number) + 1 : null);

export const seatValue = (code: number) => code - 1;

export const counterCode = (value: unknown): number | null => (Number.isInteger(value) && (value as number) >= 0 && (value as number) <= U32_MAX ? (value as number) : null);

export const actionCode = (value: unknown): number | null => {
    const at = ACTIONS.indexOf(value as string);
    return at < 0 ? null : at;
};

export const tenthCode = (value: unknown): number | null => (finite(value) && Math.abs(value) <= 1e6 ? Math.floor(value * 10 + 0.5) : null);

export const tenthValue = (code: number) => code / 10;
