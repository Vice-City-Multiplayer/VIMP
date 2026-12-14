import { MoveAction, Vector } from '@vimp/contracts/wire/messages';

export const SPEEDS = { walk: 1.4, run: 4, sprint: 7, drive: 14 } as const;

export type Gait = keyof typeof SPEEDS;

export interface Pose{
    p: Vector;
    h: number;
}

const round = (value: number) => Math.round(value * 100) / 100;

const degrees = (radians: number) => ((radians * 180) / Math.PI) % 360;

export const headingOf = (dx: number, dy: number) => (degrees(Math.atan2(-dx, dy)) + 360) % 360;

export const onCircle = (center: Vector, radius: number, speed: number, seconds: number, phase = 0): Pose => {
    const angle = phase + (radius > 0 ? (speed / radius) * seconds : 0);
    return {
        p: [round(center[0] + radius * Math.cos(angle)), round(center[1] + radius * Math.sin(angle)), round(center[2])],
        h: round((degrees(angle) + 360) % 360)
    };
};

export const ringSpot = (center: Vector, index: number, count: number, radius: number): Vector => {
    const angle = (2 * Math.PI * index) / Math.max(1, count);
    return [round(center[0] + radius * Math.cos(angle)), round(center[1] + radius * Math.sin(angle)), round(center[2])];
};

export const actionOf = (speed: number): MoveAction => {
    if(speed < 0.2) return 'idle';
    if(speed < 2.5) return 'walk';
    if(speed < 5.5) return 'run';
    return 'sprint';
};
