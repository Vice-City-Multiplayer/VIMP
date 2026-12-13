import { WorldSettings } from '../contracts/settings';
import { WorldMessage } from '@vimp/contracts/wire/messages';

const SECONDS_PER_DAY = 86_400;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_MINUTE = 60;
const MS_PER_SECOND = 1000;

export const secondsOf = (time: string) => {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * SECONDS_PER_HOUR + minutes * SECONDS_PER_MINUTE;
};

export default class WorldClock{
    #start: number | null;
    #speed: number;
    #weather: string | null;
    #since: number;

    constructor(settings: WorldSettings | null, now: number){
        this.#start = settings?.time ? secondsOf(settings.time) : null;
        this.#speed = settings?.speed ?? 0;
        this.#weather = settings?.weather ?? null;
        this.#since = now;
    }

    get active(){
        return this.#start !== null || this.#weather !== null;
    }

    clockAt(now: number): number | null{
        if(this.#start === null) return null;
        const elapsed = ((now - this.#since) / MS_PER_SECOND) * this.#speed;
        return (((this.#start + elapsed) % SECONDS_PER_DAY) + SECONDS_PER_DAY) % SECONDS_PER_DAY;
    }

    change(next: WorldSettings, now: number){
        const current = this.clockAt(now);
        if(next.speed !== undefined) this.#speed = next.speed;
        if(next.time !== undefined){
            this.#start = next.time === null ? null : secondsOf(next.time);
            this.#since = now;
        }else if(next.speed !== undefined && current !== null){
            this.#start = current;
            this.#since = now;
        }
        if(next.weather !== undefined) this.#weather = next.weather;
    }

    messageAt(now: number): WorldMessage{
        const clock = this.clockAt(now);
        return {
            t: 'world',
            rate: clock === null ? 0 : this.#speed,
            ...(clock === null ? {} : { clock }),
            ...(this.#weather === null ? {} : { weather: this.#weather })
        };
    }
}
