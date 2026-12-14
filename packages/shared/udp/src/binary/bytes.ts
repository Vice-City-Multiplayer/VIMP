export class Malformed extends Error{}

const MAX_VARINT_BYTES = 10;
const CONTINUE = 0x80;
const PAYLOAD = 0x7f;
const U32 = 0x100000000;
const I24_MIN = -0x800000;
const I24_MAX = 0x7fffff;
const textDecoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

export class Writer{
    #bytes = new Uint8Array(256);
    #length = 0;

    get length(){
        return this.#length;
    }

    #room(extra: number){
        if(this.#length + extra <= this.#bytes.length) return;
        const grown = new Uint8Array(Math.max(this.#bytes.length * 2, this.#length + extra));
        grown.set(this.#bytes.subarray(0, this.#length));
        this.#bytes = grown;
    }

    u8(value: number){
        this.#room(1);
        this.#bytes[this.#length++] = value & 0xff;
    }

    u16(value: number){
        this.u8(value);
        this.u8(value >>> 8);
    }

    i24(value: number){
        if(value < I24_MIN || value > I24_MAX) throw new Malformed('i24 range');
        this.u8(value);
        this.u8(value >> 8);
        this.u8(value >> 16);
    }

    varint(value: number | bigint){
        let rest = BigInt(value);
        if(rest < 0n) throw new Malformed('negative varint');
        while(rest >= 128n){
            this.u8(Number(rest & 0x7fn) | CONTINUE);
            rest >>= 7n;
        }
        this.u8(Number(rest));
    }

    small(value: number){
        let rest = value;
        while(rest >= CONTINUE){
            this.u8((rest % CONTINUE) | CONTINUE);
            rest = Math.floor(rest / CONTINUE);
        }
        this.u8(rest);
    }

    zigzag(value: number){
        this.small(value < 0 ? -value * 2 - 1 : value * 2);
    }

    raw(bytes: Uint8Array){
        this.#room(bytes.length);
        this.#bytes.set(bytes, this.#length);
        this.#length += bytes.length;
    }

    text(value: string){
        const bytes = Buffer.from(value, 'utf8');
        this.small(bytes.length);
        this.raw(bytes);
    }

    patch(at: number, value: number){
        this.#bytes[at] = value & 0xff;
    }

    bytes(){
        return this.#bytes.subarray(0, this.#length);
    }
}

export class Reader{
    #data: Uint8Array;
    #at: number;

    constructor(data: Uint8Array, at = 0){
        this.#data = data;
        this.#at = at;
    }

    get left(){
        return this.#data.length - this.#at;
    }

    u8(){
        if(this.#at >= this.#data.length) throw new Malformed('truncated');
        return this.#data[this.#at++] as number;
    }

    u16(){
        const low = this.u8();
        return low | (this.u8() << 8);
    }

    i24(){
        const value = this.u8() | (this.u8() << 8) | (this.u8() << 16);
        return (value << 8) >> 8;
    }

    big(){
        let value = 0n;
        for(let shift = 0n, count = 0; count < MAX_VARINT_BYTES; count++, shift += 7n){
            const byte = this.u8();
            value |= BigInt(byte & PAYLOAD) << shift;
            if((byte & CONTINUE) === 0){
                if(value >= 1n << 64n) throw new Malformed('varint overflow');
                return value;
            }
        }
        throw new Malformed('varint too long');
    }

    small(){
        let value = 0;
        let scale = 1;
        for(let count = 0; count < 8; count++){
            const byte = this.u8();
            value += (byte & PAYLOAD) * scale;
            if((byte & CONTINUE) === 0){
                if(value > Number.MAX_SAFE_INTEGER) throw new Malformed('varint beyond 2^53');
                return value;
            }
            scale *= CONTINUE;
        }
        throw new Malformed('varint too long');
    }

    u32(){
        const value = this.small();
        if(value >= U32) throw new Malformed('u32 overflow');
        return value;
    }

    zigzag(){
        const value = this.small();
        return value % 2 === 1 ? -(value + 1) / 2 : value / 2;
    }

    bytes(count: number){
        if(count > this.left) throw new Malformed('truncated');
        const slice = this.#data.subarray(this.#at, this.#at + count);
        this.#at += count;
        return slice;
    }

    text(max: number){
        const length = this.small();
        if(length > max) throw new Malformed('text too long');
        try{
            return textDecoder.decode(this.bytes(length));
        }catch{
            throw new Malformed('bad utf8');
        }
    }
}
