import { Player } from '../contracts/player';

export type RosterMember = Pick<Player, 'id' | 'name' | 'state'>;

export const ROSTER_ENTRIES = 40;
export const ROSTER_BYTES = 1150;
export const ROSTER_MIN_MS = 2000;
export const ROSTER_RATE = 5000;
export const ROSTER_NAME = 32;
const JOIN_REBUILD_MS = 500;
const HEADER_BYTES = 90;
const U32 = 0x100000000;

export const rosterPeriod = (players: number) => Math.max(ROSTER_MIN_MS, Math.ceil((players * Math.ceil(players / ROSTER_ENTRIES)) / ROSTER_RATE * 1000));

const tenth = (value: number) => Math.round(value * 10) / 10;

const entryOf = (member: RosterMember) => {
    const [x, y, z] = member.state?.p ?? [0, 0, 0];
    return JSON.stringify([member.id, member.name.slice(0, ROSTER_NAME), tenth(x), tenth(y), tenth(z)]);
};

export default class RosterCast{
    #generation = 0;
    #builtAt = -Infinity;
    #period = ROSTER_MIN_MS;
    #datagrams: string[] = [];
    #included = new Set<number>();
    #due = new Map<number, number>();

    get generation(){
        return this.#generation;
    }

    get period(){
        return this.#period;
    }

    get datagrams(){
        return this.#datagrams;
    }

    build(members: RosterMember[], now: number){
        const sorted = [...members].sort((a, b) => a.id - b.id);
        this.#generation = (this.#generation + 1) % U32;
        this.#period = rosterPeriod(sorted.length);
        this.#builtAt = now;
        this.#included = new Set(sorted.map((member) => member.id));
        for(const id of this.#due.keys()) if(!this.#included.has(id)) this.#due.delete(id);
        this.#datagrams = this.#pack(sorted.map(entryOf), sorted.length);
    }

    tick(members: RosterMember[], now: number, send: (datagram: string, id: number) => void){
        if(members.length < 2) return;
        const waiting = members.some((member) => !this.#included.has(member.id));
        const stale = now - this.#builtAt >= this.#period;
        if(stale || (waiting && now - this.#builtAt >= JOIN_REBUILD_MS)) this.build(members, now);
        for(const member of members){
            if(!this.#included.has(member.id)) continue;
            if((this.#due.get(member.id) ?? now) > now) continue;
            this.#due.set(member.id, now + this.#period);
            for(const datagram of this.#datagrams) send(datagram, member.id);
        }
    }

    #pack(entries: string[], total: number){
        const out: string[] = [];
        let start = 0;
        while(start < entries.length){
            let end = start;
            let bytes = HEADER_BYTES;
            while(end < entries.length && end - start < ROSTER_ENTRIES){
                bytes += Buffer.byteLength(entries[end] as string) + 1;
                if(bytes > ROSTER_BYTES && end > start) break;
                end++;
            }
            out.push(`{"t":"roster","g":${this.#generation},"ms":${this.#period},"n":${total},"o":${start},"pl":[${entries.slice(start, end).join(',')}]}`);
            start = end;
        }
        return out;
    }
}
