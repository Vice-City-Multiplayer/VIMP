import { Player } from '../contracts/player';
import { DeathReport, HitRequest, PlayerState, ServerMessage } from '@vimp/contracts/wire/messages';
import EventBus, { after } from './EventBus';
import LagComp from './LagComp';
import { hostOf } from './hostPlayer';

export const MAX_HIT_DAMAGE = 200;
export const MAX_HIT_RANGE = 400;
export const HITS_PER_SECOND = 30;
export const REVIVE_GRACE_MS = 1000;
export const KILL_NOTICES_UP_TO = 100;

export interface CombatHost{
    pvp: boolean;
    lag: LagComp;
    players(): Player[];
    find(id: number): Player | undefined;
    send(message: ServerMessage, player: Player): void;
}

const distance = (a: PlayerState, b: PlayerState) => Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1], a.p[2] - b.p[2]);

export default class Combat{
    #host: CombatHost;
    #bus: EventBus;

    constructor(host: CombatHost, bus: EventBus){
        this.#host = host;
        this.#bus = bus;
    }

    observe(player: Player, state: PlayerState, now: number){
        player.state = state;
        this.#host.lag.record(player.id, now, state.p);
        if(state.hp !== undefined) player.health = state.hp;
        if(state.ar !== undefined) player.armour = state.ar;
        if(state.w !== undefined) player.weapon = state.w;
        if(!player.dead) return;
        const alive = state.dead !== true && (state.hp === undefined || state.hp > 0);
        if(alive && now - player.diedAt >= REVIVE_GRACE_MS) player.dead = false;
    }

    hit(attacker: Player, request: HitRequest, now: number){
        if(!this.#host.pvp || attacker.dead || request.id === attacker.id) return;
        if(request.dmg > MAX_HIT_DAMAGE || !this.#spend(attacker, now)) return;
        const victim = this.#host.find(request.id);
        if(!victim || victim.dead || !attacker.state || !victim.state) return;
        if(!this.#inRange(attacker, victim, request.ts, now)) return;
        const head = request.head === true;
        const cancelled = this.#bus.arbitrate({ type: 'hit', attacker: hostOf(attacker), victim: hostOf(victim), weapon: request.w, damage: request.dmg, head });
        after(cancelled, () => this.#host.send({ t: 'dmg', by: attacker.id, w: request.w, dmg: request.dmg, ...(head ? { head } : {}) }, victim));
    }

    #inRange(attacker: Player, victim: Player, ts: number | undefined, now: number){
        const lag = this.#host.lag;
        const at = lag.positionAt(victim.id, now, lag.rewind(attacker.id, now, ts)) ?? (victim.state as PlayerState).p;
        return distance(attacker.state as PlayerState, { ...(victim.state as PlayerState), p: at }) <= MAX_HIT_RANGE;
    }

    death(victim: Player, report: DeathReport, now: number){
        if(victim.dead) return;
        victim.dead = true;
        victim.diedAt = now;
        victim.deaths++;
        const killer = report.by !== undefined && report.by !== victim.id ? this.#host.find(report.by) : undefined;
        if(killer) killer.kills++;
        const message: ServerMessage = {
            t: 'kill',
            id: victim.id,
            ...(killer ? { by: killer.id } : {}),
            ...(report.w === undefined ? {} : { w: report.w })
        };
        const everyone = this.#host.players();
        if(everyone.length <= KILL_NOTICES_UP_TO){
            for(const player of everyone) this.#host.send(message, player);
        }else{
            this.#host.send(message, victim);
            if(killer) this.#host.send(message, killer);
        }
        this.#bus.emit({ type: 'death', victim: hostOf(victim), killer: killer ? hostOf(killer) : null, weapon: report.w ?? null });
    }

    #spend(attacker: Player, now: number){
        attacker.hitTokens = Math.min(HITS_PER_SECOND, attacker.hitTokens + ((now - attacker.hitAt) / 1000) * HITS_PER_SECOND);
        attacker.hitAt = now;
        if(attacker.hitTokens < 1) return false;
        attacker.hitTokens -= 1;
        return true;
    }
}
