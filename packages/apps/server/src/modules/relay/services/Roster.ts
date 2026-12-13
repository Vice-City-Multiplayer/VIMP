import { Player } from '../contracts/player';

const NAME_SUFFIX_ROOM = 21;

export default class Roster{
    #players = new Map<string, Player>();
    #ids = new Map<number, Player>();
    #nextId = 1;

    get size(){
        return this.#players.size;
    }

    get players(){
        return [...this.#players.values()];
    }

    find(key: string){
        return this.#players.get(key);
    }

    byId(id: number){
        return this.#ids.get(id);
    }

    admit(key: string, wanted: string, host: string, port: number, now: number): Player{
        const player: Player = {
            id: this.#nextId++,
            key,
            name: this.#uniqueName(wanted),
            host,
            port,
            seenAt: now,
            lastSeq: 0,
            state: null,
            tokens: 0,
            chattedAt: 0,
            health: 100,
            armour: 0,
            weapon: null,
            dead: false,
            diedAt: 0,
            kills: 0,
            deaths: 0,
            joinedAt: now,
            hitTokens: 0,
            hitAt: now
        };
        this.#players.set(key, player);
        this.#ids.set(player.id, player);
        return player;
    }

    remove(key: string){
        const player = this.#players.get(key);
        this.#players.delete(key);
        if(player) this.#ids.delete(player.id);
        return player;
    }

    silentSince(cutoff: number){
        return this.players.filter((player) => player.seenAt < cutoff);
    }

    #uniqueName(wanted: string){
        const taken = new Set(this.players.map((player) => player.name.toLowerCase()));
        let name = wanted;
        for(let copy = 2; taken.has(name.toLowerCase()); copy++){
            name = `${wanted.slice(0, NAME_SUFFIX_ROOM)}#${copy}`;
        }
        return name;
    }
}
