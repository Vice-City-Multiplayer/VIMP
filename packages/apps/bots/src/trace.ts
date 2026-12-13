import { PlayerState, VehicleState } from '@vimp/contracts/wire/messages';
import { readFileSync, writeFileSync } from 'node:fs';

export interface TraceSample{
    t: number;
    st: PlayerState;
}

export interface Trace{
    v: 1;
    name: string;
    samples: TraceSample[];
}

const MIN_STEP_MS = 20;
const MOVED = 0.02;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

const lerpAngle = (a: number, b: number, k: number) => {
    const delta = ((((b - a) % 360) + 540) % 360) - 180;
    return (a + delta * k + 360) % 360;
};

const lerpVector = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] =>
    [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

const lerpRotation = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] =>
    [lerpAngle(a[0], b[0], k), lerpAngle(a[1], b[1], k), lerpAngle(a[2], b[2], k)];

const driverOf = (veh: VehicleState): VehicleState => ({ m: veh.m, p: veh.p, r: veh.r, s: -1 });

export const durationOf = (trace: Trace) => trace.samples.length === 0 ? 0 : trace.samples[trace.samples.length - 1].t;

export const stateAt = (trace: Trace, ms: number): PlayerState | null => {
    const { samples } = trace;
    if(samples.length === 0) return null;
    const length = durationOf(trace);
    const time = length > 0 ? ((ms % length) + length) % length : 0;
    let high = samples.findIndex((sample) => sample.t >= time);
    if(high < 0) high = samples.length - 1;
    const next = samples[high];
    const previous = samples[Math.max(0, high - 1)];
    const span = next.t - previous.t;
    const k = span > 0 ? (time - previous.t) / span : 0;
    const base = k < 0.5 ? previous.st : next.st;
    const state: PlayerState = {
        ...base,
        p: lerpVector(previous.st.p, next.st.p, k),
        h: lerpAngle(previous.st.h, next.st.h, k)
    };
    if(previous.st.veh && next.st.veh && previous.st.veh.m === next.st.veh.m){
        state.veh = driverOf({ ...previous.st.veh, p: lerpVector(previous.st.veh.p, next.st.veh.p, k), r: lerpRotation(previous.st.veh.r, next.st.veh.r, k) });
    }else if(base.veh){
        state.veh = driverOf(base.veh);
    }
    if(state.veh) state.p = state.veh.p;
    return state;
};

export const movedEnough = (a: PlayerState, b: PlayerState) => {
    const spot = (state: PlayerState) => state.veh?.p ?? state.p;
    const [from, to] = [spot(a), spot(b)];
    return Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]) > MOVED || a.h !== b.h || a.a !== b.a;
};

export class Recorder{
    #samples: TraceSample[] = [];
    #started = 0;

    get size(){
        return this.#samples.length;
    }

    add(state: PlayerState, now: number){
        if(this.#samples.length === 0) this.#started = now;
        const t = now - this.#started;
        const last = this.#samples[this.#samples.length - 1];
        if(last && (t - last.t < MIN_STEP_MS || !movedEnough(last.st, state))) return;
        this.#samples.push({ t, st: state });
    }

    finish(name: string): Trace{
        return { v: 1, name, samples: this.#samples };
    }
}

export const saveTrace = (path: string, trace: Trace) => writeFileSync(path, JSON.stringify(trace));

export const loadTrace = (path: string): Trace => {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<Trace>;
    if(parsed.v !== 1 || !Array.isArray(parsed.samples) || parsed.samples.length < 2) throw new Error(`${path} is not a recorded trace with at least two samples`);
    const last = parsed.samples[parsed.samples.length - 1];
    if(!(last.t > 0)) throw new Error(`${path} has no duration`);
    return parsed as Trace;
};
