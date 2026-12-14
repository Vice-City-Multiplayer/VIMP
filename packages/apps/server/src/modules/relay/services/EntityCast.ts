import { Entity } from '../contracts/entity';
import { Player } from '../contracts/player';
import { EntityCreateMessage, EntitySnap } from '@vimp/contracts/wire/entity';
import { ServerMessage } from '@vimp/contracts/wire/messages';
import { gap } from './Ownership';

export const INTEREST_ENTER = 600;
export const INTEREST_EXIT = 700;
export const MAX_KNOWN = 128;
export const SNAPS_PER_PACKET = 8;
export const SNAP_GAP_MS = 50;

export interface CastHost{
    send(message: ServerMessage, player: Player): void;
}

export const createOf = (entity: Entity): EntityCreateMessage => ({
    t: 'entcreate',
    id: entity.id,
    ty: entity.type,
    m: entity.model,
    p: entity.p,
    r: entity.r,
    ...(entity.fixed ? { fx: true } : {}),
    ...(entity.driver === null ? {} : { dr: entity.driver })
});

export const snapOf = (entity: Entity): EntitySnap => ({
    id: entity.id,
    p: entity.p,
    r: entity.r,
    ...(entity.v === undefined ? {} : { v: entity.v }),
    ...(entity.w === undefined ? {} : { w: entity.w }),
    ...(entity.driver === null ? {} : { dr: entity.driver }),
    ...(entity.teleported ? { tp: true, g: entity.gen } : {})
});

export const wantedBy = (player: Player, entities: Entity[], known: Set<number>): number[] => {
    if(player.state === null) return [];
    const at = player.state.p;
    return entities
        .map((entity) => ({ id: entity.id, d: gap(at, entity.p), known: known.has(entity.id) }))
        .filter((entry) => entry.d <= (entry.known ? INTEREST_EXIT : INTEREST_ENTER))
        .sort((a, b) => a.d - b.d || a.id - b.id)
        .slice(0, MAX_KNOWN)
        .map((entry) => entry.id);
};

export default class EntityCast{
    #host: CastHost;
    #known = new Map<number, Set<number>>();

    constructor(host: CastHost){
        this.#host = host;
    }

    knows(playerId: number, entityId: number){
        return this.#known.get(playerId)?.has(entityId) ?? false;
    }

    forget(playerId: number){
        this.#known.delete(playerId);
    }

    refresh(players: Player[], entities: Map<number, Entity>){
        const list = [...entities.values()];
        for(const player of players){
            const known = this.#known.get(player.id) ?? new Set<number>();
            this.#known.set(player.id, known);
            const wanted = new Set(wantedBy(player, list, known));
            for(const id of known){
                if(wanted.has(id)) continue;
                known.delete(id);
                this.#host.send({ t: 'entdel', id }, player);
            }
            for(const id of wanted){
                const entity = entities.get(id);
                if(known.has(id) || entity === undefined) continue;
                known.add(id);
                this.#host.send(createOf(entity), player);
            }
        }
    }

    destroyed(entity: Entity, players: Player[]){
        for(const player of players){
            if(this.#known.get(player.id)?.delete(entity.id)) this.#host.send({ t: 'entdel', id: entity.id }, player);
        }
    }

    broadcast(players: Player[], entities: Map<number, Entity>, now: number, ts: number){
        const dirty = [...entities.values()].filter((entity) => entity.rev !== entity.sentRev && now - entity.sentAt >= SNAP_GAP_MS);
        if(dirty.length === 0) return;
        for(const player of players){
            const known = this.#known.get(player.id);
            if(known === undefined) continue;
            const snaps = dirty.filter((entity) => known.has(entity.id) && (entity.owner !== player.id || entity.teleported)).map(snapOf);
            for(let start = 0; start < snaps.length; start += SNAPS_PER_PACKET){
                this.#host.send({ t: 'ent', ts, es: snaps.slice(start, start + SNAPS_PER_PACKET) }, player);
            }
        }
        for(const entity of dirty){
            entity.sentRev = entity.rev;
            entity.sentAt = now;
            entity.teleported = false;
        }
    }
}
