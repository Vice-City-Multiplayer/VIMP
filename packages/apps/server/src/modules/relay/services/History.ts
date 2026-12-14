import { Vector } from '@vimp/contracts/wire/messages';

export const HISTORY_MS = 1000;
export const HISTORY_MAX = 128;

export interface Trace{
    t: number;
    p: Vector;
}

const mix = (a: Vector, b: Vector, f: number): Vector => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];

export const positionIn = (track: Trace[], t: number): Vector | null => {
    const last = track[track.length - 1];
    if(last === undefined) return null;
    const first = track[0] as Trace;
    if(t >= last.t) return last.p;
    if(t <= first.t) return first.p;
    let high = track.length - 1;
    while(high > 0 && (track[high - 1] as Trace).t >= t) high--;
    const after = track[high] as Trace;
    const before = track[high - 1] as Trace;
    const span = after.t - before.t;
    return span <= 0 ? after.p : mix(before.p, after.p, (t - before.t) / span);
};

export default class History{
    #tracks = new Map<number, Trace[]>();

    record(id: number, t: number, p: Vector){
        let track = this.#tracks.get(id);
        if(track === undefined){
            track = [];
            this.#tracks.set(id, track);
        }
        const last = track[track.length - 1];
        if(last !== undefined && t < last.t) return;
        if(last !== undefined && t === last.t) track.pop();
        track.push({ t, p });
        while(track.length > HISTORY_MAX || ((track[0] as Trace).t < t - HISTORY_MS)) track.shift();
    }

    at(id: number, t: number): Vector | null{
        return positionIn(this.#tracks.get(id) ?? [], t);
    }

    size(id: number){
        return this.#tracks.get(id)?.length ?? 0;
    }

    forget(id: number){
        this.#tracks.delete(id);
    }
}
