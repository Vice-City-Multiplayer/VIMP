import { Player } from '../contracts/player';
import { SnapMessage, SnapPlayer } from '@vimp/contracts/wire/messages';

const PLAYERS_PER_PACKET = 6;
export const NEAR_PLAYERS = 32;
export const FAR_PLAYERS = 32;
export const FAR_EVERY_TICKS = 3;
export const CELL_METERS = 200;
export const SEARCH_CELLS = 5;
export const FULL_SCAN_UP_TO = 500;
export const PACKETS_PER_TICK = 2000;
const MIN_PACKETS = 2;

type Placed = Player & { state: NonNullable<Player['state']> };

const cellOf = (value: number) => Math.floor(value / CELL_METERS);

const keyOf = (x: number, y: number) => `${x}:${y}`;

export class Interest{
    #cells = new Map<string, Placed[]>();
    #placed: Placed[] = [];

    constructor(players: Player[]){
        for(const player of players){
            if(player.state === null) continue;
            const placed = player as Placed;
            this.#placed.push(placed);
            const key = keyOf(cellOf(placed.state.p[0]), cellOf(placed.state.p[1]));
            const cell = this.#cells.get(key);
            if(cell) cell.push(placed);
            else this.#cells.set(key, [placed]);
        }
    }

    nearest(recipient: Player, wanted: number): Placed[]{
        if(recipient.state === null) return this.#placed.filter((player) => player.id !== recipient.id).slice(0, wanted);
        const [x, y] = recipient.state.p;
        const cx = cellOf(x);
        const cy = cellOf(y);
        const found: Placed[] = [];
        for(let ring = 0; ring <= SEARCH_CELLS; ring++){
            for(let dx = -ring; dx <= ring; dx++){
                for(let dy = -ring; dy <= ring; dy++){
                    if(Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
                    for(const player of this.#cells.get(keyOf(cx + dx, cy + dy)) ?? []) if(player.id !== recipient.id) found.push(player);
                }
            }
            if(found.length >= wanted && ring >= 1) break;
        }
        const distance = (player: Placed) => (player.state.p[0] - x) ** 2 + (player.state.p[1] - y) ** 2;
        if(found.length < wanted && this.#placed.length <= FULL_SCAN_UP_TO){
            return this.#placed.filter((player) => player.id !== recipient.id).sort((a, b) => distance(a) - distance(b)).slice(0, wanted);
        }
        return found.sort((a, b) => distance(a) - distance(b)).slice(0, wanted);
    }
}

const snapOf = (player: Placed): SnapPlayer => ({ id: player.id, n: player.name, ...player.state, lv: player.lv ? player.lv : undefined, ...(player.dead ? { dead: true } : {}) });

export const RESELECT_TICKS = 5;

export const shareOf = (recipients: number) => {
    const crowd = Math.max(1, recipients);
    const every = Math.max(1, Math.ceil((crowd * MIN_PACKETS) / PACKETS_PER_TICK));
    const packets = Math.max(1, Math.floor((PACKETS_PER_TICK * every) / crowd));
    const near = Math.min(NEAR_PLAYERS, packets * PLAYERS_PER_PACKET);
    const spare = Math.max(0, packets * PLAYERS_PER_PACKET - near) * FAR_EVERY_TICKS;
    return { every, near, far: Math.min(FAR_PLAYERS, spare) };
};

const packetsOf = (parts: string[], ts?: number) => {
    const packets: string[] = [];
    for(let start = 0; start < parts.length; start += PLAYERS_PER_PACKET){
        packets.push(`{"t":"snap",${ts === undefined ? '' : `"ts":${ts},`}"pl":[${parts.slice(start, start + PLAYERS_PER_PACKET).join(',')}]}`);
    }
    return packets;
};

export default class Snapshots{
    #picks = new Map<number, number[]>();
    #intercept: ((recipient: Player, ids: number[]) => boolean) | null;

    constructor(intercept: ((recipient: Player, ids: number[]) => boolean) | null = null){
        this.#intercept = intercept;
    }

    plan(players: Player[], tick: number, ts?: number): Array<[Player, string[]]>{
        const json = new Map<number, string>();
        for(const player of players) if(player.state !== null) json.set(player.id, JSON.stringify(snapOf(player as Placed)));
        let interest: Interest | null = null;
        const picks = new Map<number, number[]>();
        const { every, near, far } = shareOf(players.length);
        const farTick = tick % FAR_EVERY_TICKS === 0;
        const plan: Array<[Player, string[]]> = [];
        for(const recipient of players){
            let ids = this.#picks.get(recipient.id);
            if(!ids || (recipient.id + tick) % RESELECT_TICKS === 0){
                interest ??= new Interest(players);
                ids = interest.nearest(recipient, near + far).map((player) => player.id);
            }
            picks.set(recipient.id, ids);
            if((recipient.id + tick) % every !== 0) continue;
            const chosen = farTick ? ids : ids.slice(0, near);
            if(this.#intercept?.(recipient, chosen)) continue;
            const parts: string[] = [];
            for(const id of chosen){
                const part = json.get(id);
                if(part) parts.push(part);
            }
            plan.push([recipient, packetsOf(parts, ts)]);
        }
        this.#picks = picks;
        return plan;
    }
}

export const snapshotsFor = (recipient: Player, players: Player[], tick = 0, interest = new Interest(players)): SnapMessage[] => {
    const farTick = tick % FAR_EVERY_TICKS === 0;
    const chosen = interest.nearest(recipient, NEAR_PLAYERS + (farTick ? FAR_PLAYERS : 0)).map(snapOf);
    const packets: SnapMessage[] = [];
    for(let start = 0; start < chosen.length; start += PLAYERS_PER_PACKET){
        packets.push({ t: 'snap', pl: chosen.slice(start, start + PLAYERS_PER_PACKET) });
    }
    return packets;
};
