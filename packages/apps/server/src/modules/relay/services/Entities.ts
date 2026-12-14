import { Candidate, Entity, EntityView } from '../contracts/entity';
import { Player } from '../contracts/player';
import { EntityDriveMessage, EntityState, EntityStateMessage, EntityType, Rotation } from '@vimp/contracts/wire/entity';
import { ModelKey, ServerMessage, Vector } from '@vimp/contracts/wire/messages';
import EntityCast from './EntityCast';
import { chooseOwner, DRIVE_RANGE, gap, OWN_RANGE } from './Ownership';

export const MAX_ENTITIES = 1000;
export const REFRESH_MS = 500;
export const MAX_ENTITY_SPEED = 350;
export const SPEED_SLACK = 25;
export const REACH = OWN_RANGE + 200;

export interface EntitySpec{
    id: number;
    type: EntityType;
    model: ModelKey;
    p: Vector;
    h: number;
    fixed?: boolean;
    maker?: string | null;
}

export interface EntitiesHost{
    players(): Player[];
    find(id: number): Player | undefined;
    send(message: ServerMessage, player: Player): void;
    created?(entity: EntityView): void;
    destroyed?(entity: EntityView): void;
    ownerChanged?(entity: EntityView, owner: Player | null, previous: Player | null): void;
}

export const viewOf = (entity: Entity): EntityView => ({
    id: entity.id,
    type: entity.type,
    model: entity.model,
    position: entity.p,
    heading: entity.r[2],
    owner: entity.owner
});

const rotationOf = (heading: number): Rotation => [0, 0, heading];

export default class Entities{
    #host: EntitiesHost;
    #entities = new Map<number, Entity>();
    #cast: EntityCast;
    #refreshAt = 0;
    #wake = false;
    #controls: { player: Player; id: number; own: boolean; g: number }[] = [];

    constructor(host: EntitiesHost){
        this.#host = host;
        this.#cast = new EntityCast(host);
    }

    get size(){
        return this.#entities.size;
    }

    get(id: number){
        return this.#entities.get(id);
    }

    list(): EntityView[]{
        return [...this.#entities.values()].map(viewOf);
    }

    create(spec: EntitySpec): EntityView | null{
        if(this.#entities.has(spec.id) || this.#entities.size >= MAX_ENTITIES) return null;
        const entity: Entity = {
            id: spec.id,
            type: spec.type,
            model: spec.model,
            p: spec.p,
            r: rotationOf(spec.h),
            fixed: spec.fixed === true,
            owner: null,
            driver: null,
            ownedAt: 0,
            gen: 0,
            rev: 1,
            sentRev: 1,
            sentAt: 0,
            teleported: false,
            stateAt: 0,
            maker: spec.maker ?? null
        };
        this.#entities.set(entity.id, entity);
        this.#wake = true;
        this.#host.created?.(viewOf(entity));
        return viewOf(entity);
    }

    destroy(id: number){
        const entity = this.#entities.get(id);
        if(entity === undefined) return false;
        this.#entities.delete(id);
        const owner = entity.owner === null ? undefined : this.#host.find(entity.owner);
        if(owner) this.#host.send({ t: 'ctrl', id, own: false, g: entity.gen }, owner);
        this.#cast.destroyed(entity, this.#host.players());
        this.#host.destroyed?.(viewOf(entity));
        return true;
    }

    destroyBy(maker: string){
        for(const entity of this.#entities.values()) if(entity.maker === maker) this.destroy(entity.id);
    }

    move(id: number, p: Vector, heading?: number){
        const entity = this.#entities.get(id);
        if(entity === undefined) return false;
        entity.p = p;
        if(heading !== undefined) entity.r = [entity.r[0], entity.r[1], heading];
        delete entity.v;
        delete entity.w;
        entity.gen = (entity.gen + 1) >>> 0;
        entity.teleported = true;
        entity.stateAt = 0;
        entity.rev++;
        this.#wake = true;
        return true;
    }

    state(player: Player, message: EntityStateMessage, now: number){
        const entity = this.#entities.get(message.id);
        if(entity === undefined || entity.owner !== player.id || (message.g ?? 0) !== entity.gen) return false;
        if(!this.#plausible(player, entity, message.st, now)) return false;
        entity.p = message.st.p;
        entity.r = message.st.r;
        if(message.st.v === undefined) delete entity.v;
        else entity.v = message.st.v;
        if(message.st.w === undefined) delete entity.w;
        else entity.w = message.st.w;
        entity.stateAt = now;
        entity.rev++;
        return true;
    }

    drive(player: Player, message: EntityDriveMessage, now: number){
        const entity = this.#entities.get(message.id);
        if(entity === undefined || entity.fixed || entity.type !== 'veh') return false;
        if(!message.on){
            if(entity.driver !== player.id) return false;
            entity.driver = null;
            entity.rev++;
            return true;
        }
        const near = player.state !== null && !player.dead && gap(player.state.p, entity.p) <= DRIVE_RANGE;
        if(!near || (entity.driver !== null && entity.driver !== player.id)) return false;
        entity.driver = player.id;
        entity.rev++;
        this.#wake = true;
        this.#assign(now);
        return true;
    }

    leave(player: Player, now: number){
        this.#cast.forget(player.id);
        this.#controls = this.#controls.filter((control) => control.player.id !== player.id);
        for(const entity of this.#entities.values()){
            if(entity.driver === player.id){
                entity.driver = null;
                entity.rev++;
            }
        }
        this.#wake = true;
        this.#assign(now, player);
    }

    tick(now: number, ts: number){
        if(this.#entities.size === 0) return;
        const players = this.#host.players();
        if(this.#wake || now - this.#refreshAt >= REFRESH_MS){
            this.#wake = false;
            this.#refreshAt = now;
            this.#assign(now);
            this.#cast.refresh(players, this.#entities);
            this.#flush();
        }
        this.#cast.broadcast(players, this.#entities, now, ts);
    }

    #plausible(player: Player, entity: Entity, st: EntityState, now: number){
        if(player.state === null || gap(player.state.p, st.p) > REACH) return false;
        if(entity.stateAt === 0) return true;
        const seconds = Math.max(now - entity.stateAt, 0) / 1000;
        return gap(entity.p, st.p) <= MAX_ENTITY_SPEED * seconds + SPEED_SLACK;
    }

    #candidates(): Candidate[]{
        const found: Candidate[] = [];
        for(const player of this.#host.players()) if(player.state !== null && !player.dead) found.push({ id: player.id, p: player.state.p });
        return found;
    }

    #assign(now: number, gone?: Player){
        const candidates = this.#candidates();
        for(const entity of this.#entities.values()){
            const driving = entity.driver !== null && !candidates.some((candidate) => candidate.id === entity.driver);
            if(driving){
                entity.driver = null;
                entity.rev++;
            }
            const chosen = chooseOwner(entity, candidates, now);
            if(chosen !== entity.owner) this.#setOwner(entity, chosen, now, entity.owner === gone?.id ? gone : undefined);
        }
    }

    #setOwner(entity: Entity, id: number | null, now: number, gone?: Player){
        const previous = gone ?? (entity.owner === null ? null : this.#host.find(entity.owner) ?? null);
        const owner = id === null ? null : this.#host.find(id) ?? null;
        entity.owner = id;
        entity.ownedAt = now;
        entity.stateAt = 0;
        if(previous !== null && previous !== gone) this.#controls.push({ player: previous, id: entity.id, own: false, g: entity.gen });
        if(owner !== null) this.#controls.push({ player: owner, id: entity.id, own: true, g: entity.gen });
        this.#host.ownerChanged?.(viewOf(entity), owner, previous);
    }

    #flush(){
        const pending = this.#controls;
        this.#controls = [];
        for(const control of pending){
            const entity = this.#entities.get(control.id);
            if(entity === undefined) continue;
            if(!control.own){
                this.#host.send({ t: 'ctrl', id: control.id, own: false, g: entity.gen }, control.player);
            }else if(entity.owner === control.player.id){
                if(this.#cast.knows(control.player.id, entity.id)) this.#host.send({ t: 'ctrl', id: control.id, own: true, g: entity.gen }, control.player);
                else this.#controls.push(control);
            }
        }
    }
}
