import History from './History';
import { Vector } from '@vimp/contracts/wire/messages';

export const MAX_REWIND_MS = 250;
export const RTT_SLACK_MS = 100;
export const DEFAULT_RTT_MS = 100;
export const MAX_RTT_MS = 400;

export const rewindLimit = (rtt: number | undefined) => Math.min(MAX_REWIND_MS, Math.min(Math.max(rtt ?? DEFAULT_RTT_MS, 0), MAX_RTT_MS) + RTT_SLACK_MS);

export const rewindFor = (now: number, epoch: number, ts: number | undefined, rtt: number | undefined) => {
    if(ts === undefined || !Number.isFinite(ts)) return 0;
    return Math.max(0, Math.min(now - (epoch + ts), rewindLimit(rtt)));
};

export default class LagComp{
    #history = new History();
    #rtts = new Map<number, number>();
    #epoch: number;

    constructor(epoch: number){
        this.#epoch = epoch;
    }

    get epoch(){
        return this.#epoch;
    }

    serverTime(now: number){
        return now - this.#epoch;
    }

    record(id: number, now: number, p: Vector){
        this.#history.record(id, now, p);
    }

    setRtt(id: number, rtt: number | undefined){
        if(rtt === undefined || !Number.isFinite(rtt)) return;
        this.#rtts.set(id, Math.min(Math.max(rtt, 0), MAX_RTT_MS));
    }

    rewind(id: number, now: number, ts: number | undefined){
        return rewindFor(now, this.#epoch, ts, this.#rtts.get(id));
    }

    positionAt(id: number, now: number, rewind: number): Vector | null{
        return this.#history.at(id, now - rewind);
    }

    forget(id: number){
        this.#history.forget(id);
        this.#rtts.delete(id);
    }
}
