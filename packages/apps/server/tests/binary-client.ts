import { ClientCodec } from '@vimp/udp/binary/client';
import { isBinary } from '@vimp/udp/binary/frames';
import dgram from 'node:dgram';

const WAIT_MS = 2000;
const POLL_MS = 10;

type Message = Record<string, any>;

export default class BinaryClient{
    #socket = dgram.createSocket('udp4');
    #codec = new ClientCodec();
    #inbox: Message[] = [];
    #port: number;
    seq = 0;
    binary = 0;
    json = 0;

    constructor(port: number){
        this.#port = port;
        this.#socket.on('message', (packet) => {
            if(isBinary(packet)){
                this.binary++;
                const message = this.#codec.read(packet);
                if(message) this.#inbox.push(message);
                return;
            }
            this.json++;
            this.#inbox.push(JSON.parse(packet.toString()));
        });
    }

    raw(data: Buffer | string){
        this.#socket.send(data, this.#port, '127.0.0.1');
    }

    json_(message: Message){
        this.raw(JSON.stringify(message));
    }

    send(message: Message){
        const frame = this.#codec.write(message);
        if(frame) this.raw(frame);
        return frame;
    }

    state(st: Message){
        this.seq++;
        return this.send({ t: 'st', s: this.seq, st });
    }

    async next(type: string, accept: (message: Message) => boolean = () => true){
        const deadline = Date.now() + WAIT_MS;
        while(Date.now() < deadline){
            const index = this.#inbox.findIndex((message) => message.t === type && accept(message));
            if(index >= 0) return this.#inbox.splice(index, 1)[0] as Message;
            await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        }
        throw new Error(`no ${type} within ${WAIT_MS} ms; got ${this.#inbox.map((message) => message.t).join(', ') || 'nothing'}`);
    }

    get baseSeq(){
        return this.#codec.baseSeq;
    }

    close(){
        this.#socket.close();
    }
}
