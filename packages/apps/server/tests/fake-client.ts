import { ClientMessage, ServerMessage } from '@vimp/contracts/wire/messages';
import dgram from 'node:dgram';

const WAIT_MS = 2000;
const POLL_MS = 10;

export default class FakeClient{
    #socket = dgram.createSocket('udp4');
    #inbox: ServerMessage[] = [];
    #port: number;

    constructor(port: number){
        this.#port = port;
        this.#socket.on('message', (packet) => {
            this.#inbox.push(JSON.parse(packet.toString()) as ServerMessage);
        });
    }

    send(message: ClientMessage | Record<string, unknown>){
        this.#socket.send(JSON.stringify(message), this.#port, '127.0.0.1');
    }

    async next<T extends ServerMessage['t']>(type: T, accept: (message: Extract<ServerMessage, { t: T }>) => boolean = () => true){
        const deadline = Date.now() + WAIT_MS;
        while(Date.now() < deadline){
            const index = this.#inbox.findIndex((message) => message.t === type && accept(message as Extract<ServerMessage, { t: T }>));
            if(index >= 0) return this.#inbox.splice(index, 1)[0] as Extract<ServerMessage, { t: T }>;
            await new Promise((resolve) => setTimeout(resolve, POLL_MS));
        }
        throw new Error(`no ${type} within ${WAIT_MS} ms; got ${this.#inbox.map((message) => message.t).join(', ') || 'nothing'}`);
    }

    async quiet(type: ServerMessage['t'], ms = 250){
        await new Promise((resolve) => setTimeout(resolve, ms));
        return !this.#inbox.some((message) => message.t === type);
    }

    close(){
        this.#socket.close();
    }
}
