import { Bag } from './extras';
import { NameEntry, readClientFrame, readServerFrame, writeClientMessage, writeState } from './frames';

const RING = 64;
const MAX_BACK = 30;
const TABLE_LIMIT = 4096;
const HALF = 0x7fffffff;

const extrasOf = (frame: Bag, known: string[]) => Object.fromEntries(Object.entries(frame).filter(([key]) => !known.includes(key)));

export class ClientCodec{
    #sent = new Map<number, Bag>();
    #base = 0;
    #table = new Map<number, NameEntry>();

    get baseSeq(){
        return this.#base;
    }

    write(message: Bag): Buffer | null{
        return message.t === 'st' ? this.#state(message) : writeClientMessage(message);
    }

    read(packet: Uint8Array): Bag | null{
        const frame = readServerFrame(packet, (idx) => this.#table.get(idx));
        if(frame === null) return null;
        switch(frame.t){
            case 'snap':
                this.#learn(frame.learned as NameEntry[]);
                this.#acked(frame.ack as number);
                return { t: 'snap', pl: frame.pl, ...extrasOf(frame, ['t', 'ack', 'pl', 'learned']) };
            case 'names':
                this.#learn(frame.pl as NameEntry[]);
                return null;
            case 'ack':
                this.#acked(frame.ack as number);
                return null;
            default:
                return frame;
        }
    }

    #state(message: Bag){
        const seq = message.s as number;
        const base = this.#base !== 0 && ((seq - this.#base) >>> 0) <= MAX_BACK ? this.#sent.get(this.#base) : undefined;
        const frame = writeState(seq, message.st as Bag, base ? this.#base : null, base ?? null);
        if(frame === null) return null;
        const echoed = readClientFrame(frame, (each) => this.#sent.get(each));
        if(echoed === null) return null;
        this.#sent.set(seq, echoed.st as Bag);
        if(this.#sent.size > RING) this.#sent.delete(this.#sent.keys().next().value as number);
        return frame;
    }

    #learn(entries: NameEntry[]){
        for(const entry of entries) this.#table.set(entry.idx, entry);
        while(this.#table.size > TABLE_LIMIT) this.#table.delete(this.#table.keys().next().value as number);
    }

    #acked(ack: number){
        if(ack === 0 || !this.#sent.has(ack)) return;
        if(this.#base === 0 || ((ack - this.#base) >>> 0) <= HALF) this.#base = ack;
    }
}
