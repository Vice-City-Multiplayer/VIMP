import { ClientMessage, PlayerState, ServerMessage, SnapPlayer, SpawnPoint } from '@vimp/contracts/wire/messages';
import { ClientCodec } from '@vimp/udp/binary/client';
import { isBinary } from '@vimp/udp/binary/frames';
import dgram from 'node:dgram';

const HELLO_EVERY_MS = 1000;
const JOIN_TIMEOUT_MS = 10_000;
const PING_EVERY_MS = 3000;
const FULL_HEALTH = 100;
const RESPAWN_MS = 3000;
const SNAP_PREFIX = Buffer.from('{"t":"snap"');

export type Log = (line: string) => void;

export default class Bot{
    readonly name: string;
    id: number | null = null;
    spawn: SpawnPoint | null = null;
    players = new Map<number, SnapPlayer>();
    health = FULL_HEALTH;
    dead = false;
    kills = 0;
    #revive: NodeJS.Timeout | null = null;
    #socket: dgram.Socket | null = null;
    #host: string;
    #port: number;
    #password?: string;
    #log: Log;
    #seq = 0;
    #ping: NodeJS.Timeout | null = null;
    #watch: boolean;
    #wantsBinary: boolean;
    #codec: ClientCodec | null = null;

    constructor(host: string, port: number, name: string, log: Log, password?: string, watch = true, binary = false){
        this.#watch = watch;
        this.#wantsBinary = binary;
        this.#host = host;
        this.#port = port;
        this.name = name;
        this.#log = log;
        this.#password = password;
    }

    get online(){
        return this.id !== null && this.#socket !== null;
    }

    join(){
        this.close();
        const socket = dgram.createSocket('udp4');
        this.#socket = socket;
        return new Promise<void>((resolve, reject) => {
            const hello: ClientMessage = { t: 'hello', v: 1, name: this.name, ...(this.#password ? { pw: this.#password } : {}), ...(this.#wantsBinary ? { v2: true } : {}) };
            const retry = setInterval(() => this.#send(hello), HELLO_EVERY_MS);
            const timeout = setTimeout(() => finish(new Error(`${this.name}: no answer from ${this.#host}:${this.#port}`)), JOIN_TIMEOUT_MS);
            const finish = (error?: Error) => {
                clearInterval(retry);
                clearTimeout(timeout);
                if(error){
                    this.close();
                    reject(error);
                }else{
                    resolve();
                }
            };
            socket.on('message', (packet) => {
                if(!this.#watch && this.id !== null && !isBinary(packet) && packet.subarray(0, SNAP_PREFIX.length).equals(SNAP_PREFIX)) return;
                const message = this.#parse(packet);
                if(!message) return;
                if(message.t === 'welcome' && this.id === null){
                    this.id = message.id;
                    this.spawn = message.spawn ?? null;
                    this.#codec = this.#wantsBinary && message.bin === 2 ? new ClientCodec() : null;
                    this.#ping = setInterval(() => this.#send({ t: 'ping', c: Date.now() }), PING_EVERY_MS);
                    finish();
                    return;
                }
                if(message.t === 'deny'){
                    this.#log(`${this.name}: refused: ${message.reason}`);
                    finish(new Error(`${this.name}: ${message.reason}`));
                    return;
                }
                this.#receive(message);
            });
            socket.on('error', (error) => finish(error));
            this.#send(hello);
        });
    }

    send(state: PlayerState){
        if(!this.online) return;
        this.#seq = (this.#seq + 1) >>> 0;
        this.#send({ t: 'st', s: this.#seq, st: state });
    }

    say(text: string){
        if(this.online) this.#send({ t: 'chat', text });
    }

    hit(id: number, weapon: string, damage: number, head = false){
        if(this.online && !this.dead) this.#send({ t: 'hit', id, w: weapon, dmg: damage, ...(head ? { head } : {}) });
    }

    leave(){
        const socket = this.#socket;
        this.#socket = null;
        this.close();
        socket?.send(JSON.stringify({ t: 'bye' } satisfies ClientMessage), this.#port, this.#host, () => socket.close());
    }

    close(){
        if(this.#ping) clearInterval(this.#ping);
        if(this.#revive) clearTimeout(this.#revive);
        this.#revive = null;
        this.health = FULL_HEALTH;
        this.dead = false;
        this.#ping = null;
        this.#socket?.close();
        this.#socket = null;
        this.#codec = null;
        this.id = null;
        this.players.clear();
    }

    #receive(message: ServerMessage){
        switch(message.t){
            case 'snap':
                if(!this.#watch) break;
                for(const player of message.pl) if(player.id !== this.id) this.players.set(player.id, player);
                break;
            case 'dmg':
                this.#hurt(message.by, message.w, message.dmg);
                break;
            case 'kill':
                if(message.by === this.id) this.kills++;
                break;
            case 'left':
                this.players.delete(message.id);
                break;
            case 'chat':
                if(message.id !== this.id) this.#log(`[chat] ${message.name}: ${message.text}`);
                break;
            case 'sys':
                this.#log(`[${this.name}] ${message.text}`);
                break;
            default:
                break;
        }
    }

    #hurt(by: number, weapon: string, damage: number){
        if(this.dead) return;
        this.health = Math.max(0, this.health - damage);
        if(this.health > 0) return;
        this.dead = true;
        this.#send({ t: 'dead', by, w: weapon });
        this.#revive = setTimeout(() => {
            this.health = FULL_HEALTH;
            this.dead = false;
        }, RESPAWN_MS);
    }

    #parse(packet: Buffer): ServerMessage | null{
        if(isBinary(packet)) return (this.#codec?.read(packet) as ServerMessage | null | undefined) ?? null;
        try{
            const parsed = JSON.parse(packet.toString('utf8')) as ServerMessage;
            return typeof parsed === 'object' && parsed !== null && typeof parsed.t === 'string' ? parsed : null;
        }catch{
            return null;
        }
    }

    #send(message: ClientMessage){
        const frame = this.#codec?.write(message as unknown as Record<string, unknown>);
        this.#socket?.send(frame ?? JSON.stringify(message), this.#port, this.#host);
    }
}
