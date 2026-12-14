import { Bag } from './extras';
import { MAX_DATAGRAM, nameSize, NameEntry, readClientFrame, SnapSlot, slotSize, writeAck, writeNames, writeSnap, writeServerMessage } from './frames';
import type { Prepared } from './state';

const RING = 32;
const SNAP_BUDGET = MAX_DATAGRAM - 24;
const NAMES_BUDGET = MAX_DATAGRAM - 16;
const NAMES_EVERY_MS = 4000;
const SLOT_IDLE_MS = 10_000;
const HALF = 0x7fffffff;

export interface SnapSource{
    id: number;
    name: string;
    prepared: Prepared;
}

interface Slot{
    idx: number;
    name: string;
    introduced: boolean;
    usedAt: number;
}

export class PeerCodec{
    #ring = new Map<number, Bag>();
    #newest = 0;
    #sentAck = 0;
    #table = new Map<number, Slot>();
    #next = 1;
    #namesAt = 0;

    get ack(){
        return this.#newest;
    }

    get ackPending(){
        return this.#newest !== this.#sentAck;
    }

    read(packet: Uint8Array): Bag | null{
        const message = readClientFrame(packet, (seq) => this.#ring.get(seq));
        if(message === null || message.t !== 'st') return message;
        const seq = message.s as number;
        this.#ring.set(seq, message.st as Bag);
        if(this.#ring.size > RING) this.#ring.delete(this.#ring.keys().next().value as number);
        if(this.#newest === 0 || ((seq - this.#newest) >>> 0) <= HALF) this.#newest = seq;
        return message;
    }

    write(message: Bag): Buffer | null{
        return writeServerMessage(message);
    }

    snaps(sources: SnapSource[], now: number): Buffer[]{
        const slots: SnapSlot[] = [];
        for(const source of sources){
            let slot = this.#table.get(source.id);
            if(!slot){
                slot = { idx: this.#next++, name: source.name, introduced: false, usedAt: now };
                this.#table.set(source.id, slot);
            }
            slot.usedAt = now;
            slots.push({ idx: slot.idx, intro: slot.introduced ? null : { id: source.id, n: source.name }, prepared: source.prepared });
            slot.introduced = true;
        }
        const frames: Buffer[] = [];
        let from = 0;
        let size = 0;
        const flush = (to: number) => {
            const frame = to > from ? writeSnap(this.#newest, slots.slice(from, to)) : null;
            if(frame) frames.push(frame);
            from = to;
            size = 0;
        };
        slots.forEach((slot, at) => {
            const each = slotSize(slot);
            if(size + each > SNAP_BUDGET) flush(at);
            size += each;
        });
        flush(slots.length);
        if(frames.length > 0) this.#sentAck = this.#newest;
        return frames;
    }

    ackFrame(): Buffer | null{
        this.#sentAck = this.#newest;
        return writeAck(this.#newest);
    }

    names(now: number): Buffer[]{
        if(now - this.#namesAt < NAMES_EVERY_MS) return [];
        this.#namesAt = now;
        const entries: NameEntry[] = [];
        for(const [id, slot] of this.#table){
            if(now - slot.usedAt > SLOT_IDLE_MS) this.#table.delete(id);
            else entries.push({ idx: slot.idx, id, n: slot.name });
        }
        const frames: Buffer[] = [];
        let batch: NameEntry[] = [];
        let size = 0;
        const flush = () => {
            const frame = batch.length > 0 ? writeNames(batch) : null;
            if(frame) frames.push(frame);
            batch = [];
            size = 0;
        };
        for(const entry of entries){
            const each = nameSize(entry);
            if(size + each > NAMES_BUDGET) flush();
            batch.push(entry);
            size += each;
        }
        flush();
        return frames;
    }
}
