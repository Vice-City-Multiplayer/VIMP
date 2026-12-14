import { Player } from '../contracts/player';
import { BINARY_VERSION, isBinary, PeerCodec, prepareState, Prepared, SnapSource, writeServerMessage } from '@vimp/udp/binary/index';
import { ClientMessage, ServerMessage } from '@vimp/contracts/wire/messages';

const ACK_EVERY_MS = 250;

export interface BinaryHost{
    send(frame: Buffer, host: string, port: number): void;
    byId(id: number): Player | undefined;
    accept(message: unknown): ClientMessage | null;
}

interface Link{
    codec: PeerCodec;
    host: string;
    port: number;
    ackedAt: number;
}

const stateOf = (player: Player) => (player.state === null ? null : { ...player.state, ...(player.dead ? { dead: true } : {}) });

export default class BinaryLinks{
    #links = new Map<string, Link>();
    #host: BinaryHost;
    #prepared = new Map<number, Prepared | null>();
    #rosters = new Map<string, Buffer | null>();

    constructor(host: BinaryHost){
        this.#host = host;
    }

    get size(){
        return this.#links.size;
    }

    has(key: string){
        return this.#links.has(key);
    }

    version(key: string){
        return this.#links.has(key) ? BINARY_VERSION : undefined;
    }

    enable(player: Player, wanted: boolean){
        if(!wanted) return void this.#links.delete(player.key);
        if(!this.#links.has(player.key)) this.#links.set(player.key, { codec: new PeerCodec(), host: player.host, port: player.port, ackedAt: 0 });
    }

    drop(key: string){
        this.#links.delete(key);
    }

    read(key: string, packet: Buffer): ClientMessage | null{
        const link = this.#links.get(key);
        if(!link || !isBinary(packet)) return null;
        const message = link.codec.read(packet);
        return message === null ? null : this.#host.accept(message);
    }

    encode(key: string, message: ServerMessage): Buffer | null{
        if(this.#links.size === 0 || !this.#links.has(key)) return null;
        return writeServerMessage(message as unknown as Record<string, unknown>);
    }

    snaps(recipient: Player, ids: number[], now: number): boolean{
        const link = this.#links.get(recipient.key);
        if(!link) return false;
        const sources: SnapSource[] = [];
        for(const id of ids){
            const prepared = this.#preparedFor(id);
            const player = this.#host.byId(id);
            if(prepared && player) sources.push({ id, name: player.name, prepared });
        }
        for(const frame of link.codec.snaps(sources, now)) this.#host.send(frame, link.host, link.port);
        return true;
    }

    beginTick(){
        this.#prepared.clear();
        this.#rosters.clear();
    }

    roster(key: string, datagram: string): Buffer | null{
        if(!this.#links.has(key)) return null;
        if(!this.#rosters.has(datagram)) this.#rosters.set(datagram, writeServerMessage(JSON.parse(datagram)));
        return this.#rosters.get(datagram) ?? null;
    }

    tick(now: number){
        for(const link of this.#links.values()){
            for(const frame of link.codec.names(now)) this.#host.send(frame, link.host, link.port);
            if(link.codec.ackPending && now - link.ackedAt >= ACK_EVERY_MS){
                link.ackedAt = now;
                const frame = link.codec.ackFrame();
                if(frame) this.#host.send(frame, link.host, link.port);
            }
        }
    }

    #preparedFor(id: number){
        if(this.#prepared.has(id)) return this.#prepared.get(id) ?? null;
        const player = this.#host.byId(id);
        const state = player ? stateOf(player) : null;
        const prepared = state === null ? null : prepareState(state, null);
        this.#prepared.set(id, prepared);
        return prepared;
    }
}
