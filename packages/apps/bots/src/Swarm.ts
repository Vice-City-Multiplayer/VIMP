import { PlayerState, SnapPlayer, Vector } from '@vimp/contracts/wire/messages';
import Bot, { Log } from './Bot';
import { durationOf, loadTrace, stateAt, Trace } from './trace';
import { SPEEDS, actionOf, onCircle, ringSpot } from './motion';
import { Options } from './options';
import { poseAt, poseFields } from './pose';
import { extrasOf } from './vehicle';

export const TICK_MS = 66;
const JOIN_BATCH = 50;
const QUIET_ABOVE = 16;
const LANE_GAP = 6;
const FOLLOW_GAP = 2.5;
const PASSENGER_SEATS = 3;
const CHAT_EVERY_MS = 15_000;
const CHURN_STAY_MS = [8000, 20_000] as const;
const CHURN_AWAY_MS = 3000;
const FIGHT_WEAPON = 'a1';
const FIGHT_EVERY_MS = 400;
const FIGHT_DAMAGE = 20;
const LINES = ['hi from a bot', 'testing the chat', 'is anyone driving?', 'nice weather', 'lag check'];
const STOLEN = ['got a car!', 'nice ride, mine now', 'borrowing this one', 'hop in!'];
const REPLAY_PROBE_MS = 100;
const CHAOS_CYCLE = 36;
const CHAOS_ON_FOOT = 14;
const CHAOS_STAGGER = 5;
const CHAOS_JUMP_EVERY = 2.6;
const CHAOS_JUMP_FOR = 0.7;

export interface Plan{
    state: PlayerState | null;
    say?: string;
    shoot?: number;
}

const between = (low: number, high: number) => low + Math.random() * (high - low);

export default class Swarm{
    bots: Bot[];
    #options: Options;
    #log: Log;
    #center: Vector | null;
    #vehicle: string | undefined;
    #started = Date.now();
    #saidAt = new Map<number, number>();
    #angles = new Map<number, number>();
    #stole = new Set<number>();
    #vticks = new Map<number, number>();
    #warned = new Set<string>();
    #timer: NodeJS.Timeout | null = null;
    #churn: NodeJS.Timeout[] = [];
    #trace: Trace | null = null;

    constructor(options: Options, log: Log){
        this.#options = options;
        this.#log = log;
        this.#center = options.at ?? null;
        this.#vehicle = options.vehicle;
        if(options.mode === 'replay'){
            if(!options.replay) throw new Error('--mode replay needs --replay <trace.json>');
            this.#trace = loadTrace(options.replay);
        }
        this.bots = Array.from({ length: options.count }, (_, index) =>
            new Bot(options.host, options.port, `${options.name}${index + 1}`, log, options.password, index === 0 || options.count <= QUIET_ABOVE, options.binary === true));
    }

    async start(){
        const failures: string[] = [];
        for(let start = 0; start < this.bots.length; start += JOIN_BATCH){
            await Promise.all(this.bots.slice(start, start + JOIN_BATCH).map(async (bot) => {
                try{
                    await bot.join();
                }catch(error){
                    failures.push((error as Error).message);
                    return;
                }
                if(this.bots.length <= QUIET_ABOVE) this.#log(`${bot.name} joined as #${bot.id}`);
                if(this.#options.mode === 'churn') this.#scheduleChurn(bot);
            }));
        }
        const joined = this.bots.length - failures.length;
        if(failures.length > 0) this.#log(`${failures.length} bots could not join, e.g. ${failures[0]}`);
        if(joined === 0) throw new Error('no bot could join');
        if(this.bots.length > QUIET_ABOVE) this.#log(`${joined} bots joined`);
        this.#timer = setInterval(() => this.tick(Date.now()), TICK_MS);
    }

    stop(){
        if(this.#timer) clearInterval(this.#timer);
        for(const timer of this.#churn) clearTimeout(timer);
        for(const bot of this.bots) bot.leave();
    }

    realPlayers(): SnapPlayer[]{
        const ours = new Set(this.bots.map((bot) => bot.name));
        const seen = new Map<number, SnapPlayer>();
        for(const bot of this.bots) for(const [id, player] of bot.players) if(!ours.has(player.n)) seen.set(id, player);
        return [...seen.values()];
    }

    target(): SnapPlayer | null{
        const real = this.realPlayers();
        const wanted = this.#options.near?.toLowerCase();
        return (wanted ? real.find((player) => player.n.toLowerCase() === wanted) ?? real.find((player) => player.n.toLowerCase().startsWith(wanted)) : real[0]) ?? null;
    }

    tick(now: number){
        const seconds = (now - this.#started) / 1000;
        const target = this.target();
        if(!this.#vehicle){
            const driven = this.realPlayers().find((player) => player.veh)?.veh?.m;
            if(driven){
                this.#vehicle = driven;
                this.#log(`using the vehicle model ${driven} seen on the server`);
            }
        }
        if(!this.#center){
            const spawn = this.bots.find((bot) => bot.spawn)?.spawn?.p;
            const found = this.#options.near || !spawn ? target?.p : spawn;
            if(found){
                this.#center = [found[0], found[1], found[2]];
                this.#log(`bots gather around ${this.#center.join(', ')}`);
            }
        }
        this.bots.forEach((bot, index) => {
            if(!bot.online) return;
            const plan = this.plan(index, seconds, target, now);
            if(plan.state) bot.send(plan.state);
            if(plan.say) bot.say(plan.say);
            if(plan.shoot !== undefined) bot.hit(plan.shoot, FIGHT_WEAPON, FIGHT_DAMAGE, Math.random() < 0.2);
        });
    }

    plan(index: number, seconds: number, target: SnapPlayer | null, now: number): Plan{
        const { mode, ped, radius } = this.#options;
        if(mode === 'follow') return { state: this.#follow(index, target) };
        if(mode === 'replay') return { state: this.#replay(index, seconds) };
        const center = this.#center;
        if(!center){
            this.#warn('center', 'waiting for a spawn point or a player to gather around (or pass --at x,y,z)');
            return { state: null };
        }
        const phase = (2 * Math.PI * index) / this.bots.length;
        if(mode === 'idle') return { state: { p: ringSpot(center, index, this.bots.length, Math.max(radius, 2)), h: 0, m: ped, a: 'idle', sp: 0 } };
        if(mode === 'drive') return { state: this.#drive(index, center, seconds) };
        if(mode === 'chaos') return this.#chaos(index, center, seconds);
        if(mode === 'fight') return this.#fight(index, center, now);
        if(mode === 'pose') return { state: this.#pose(index, center, seconds) };
        const gait = mode === 'run' || mode === 'sprint' ? mode : 'walk';
        const pose = onCircle(center, radius + index * 0.5, SPEEDS[gait], seconds, phase);
        const state: PlayerState = { ...pose, m: ped, a: actionOf(SPEEDS[gait]), sp: SPEEDS[gait] };
        if(mode !== 'chat') return { state };
        const last = this.#saidAt.get(index) ?? now - CHAT_EVERY_MS + index * 1500;
        if(now - last < CHAT_EVERY_MS) return { state };
        this.#saidAt.set(index, now);
        return { state, say: LINES[Math.floor(Math.random() * LINES.length)] };
    }

    #replay(index: number, seconds: number): PlayerState | null{
        const trace = this.#trace;
        if(!trace) return null;
        const length = durationOf(trace);
        const offset = (length * index) / this.bots.length;
        const state = stateAt(trace, seconds * 1000 + offset);
        const shown = state && this.#options.ped !== '0' ? { ...state, m: this.#options.ped } : state;
        return shown?.veh ? { ...shown, veh: { ...shown.veh, x: this.#replayExtras(index, trace, seconds * 1000 + offset) } } : shown;
    }

    #extras(index: number, speed: number, yawRate: number){
        const tick = this.#vticks.get(index) ?? 0;
        this.#vticks.set(index, tick + 1);
        return extrasOf(index, speed, yawRate, tick);
    }

    #replayExtras(index: number, trace: Trace, ms: number){
        const [before, now] = [stateAt(trace, ms - REPLAY_PROBE_MS), stateAt(trace, ms)];
        const [from, to] = [before?.veh?.p, now?.veh?.p];
        if(!before || !now || !from || !to) return this.#extras(index, 0, 0);
        const seconds = REPLAY_PROBE_MS / 1000;
        const speed = Math.hypot(to[0] - from[0], to[1] - from[1]) / seconds;
        const turn = ((((now.h - before.h) % 360) + 540) % 360) - 180;
        return this.#extras(index, speed, (turn * Math.PI) / 180 / seconds);
    }

    #drive(index: number, center: Vector, seconds: number): PlayerState{
        const { ped, radius } = this.#options;
        const vehicle = this.#vehicle;
        const driverIndex = index - (index % 2);
        const lane = radius + (driverIndex / 2) * LANE_GAP;
        const phase = (2 * Math.PI * driverIndex) / this.bots.length;
        const pose = onCircle(center, lane, SPEEDS.drive, seconds, phase);
        if(!vehicle){
            this.#warn('vehicle', 'no vehicle model yet: drive any car on the server or pass --vehicle <hex>; running meanwhile');
            return { ...onCircle(center, lane, SPEEDS.run, seconds, phase), m: ped, a: 'run', sp: SPEEDS.run };
        }
        const owner = this.bots[driverIndex]?.id;
        const passenger = index % 2 === 1 && owner !== null && owner !== undefined;
        return {
            p: pose.p, h: pose.h, m: ped, sp: SPEEDS.drive,
            veh: { m: vehicle, p: pose.p, r: [0, 0, pose.h], ...(passenger ? { o: owner, s: 0 } : { s: -1, x: this.#extras(index, SPEEDS.drive, SPEEDS.drive / lane) }) }
        };
    }

    #fight(index: number, center: Vector, now: number): Plan{
        const { ped, radius } = this.#options;
        const bot = this.bots[index];
        const p = ringSpot(center, index, this.bots.length, Math.max(radius, 2));
        const state: PlayerState = { p, h: 0, m: ped, a: 'idle', sp: 0, hp: bot.health, w: FIGHT_WEAPON, dead: bot.dead };
        const last = this.#saidAt.get(index) ?? 0;
        if(bot.dead || now - last < FIGHT_EVERY_MS) return { state };
        const foes = this.bots.filter((other, at) => at !== index && other.online && !other.dead && other.id !== null);
        const foe = foes[Math.floor(Math.random() * foes.length)];
        if(!foe) return { state };
        this.#saidAt.set(index, now);
        return { state: { ...state, fire: true }, shoot: foe.id ?? undefined };
    }

    #pose(index: number, center: Vector, seconds: number): PlayerState{
        const { ped, radius } = this.#options;
        const buddy = this.bots[(index + 1) % this.bots.length]?.id ?? undefined;
        const p = ringSpot(center, index, this.bots.length, Math.max(radius, 2));
        return { p, h: (index * 40) % 360, m: ped, sp: 0, ...poseFields(poseAt(seconds, index), seconds, index, buddy) };
    }

    #chaos(index: number, center: Vector, seconds: number): Plan{
        const { ped, radius } = this.#options;
        const t = (seconds + index * CHAOS_STAGGER) % CHAOS_CYCLE;
        const driving = t >= CHAOS_ON_FOOT && !!this.#vehicle;
        const gait = driving ? 'drive' : t < CHAOS_ON_FOOT / 2 ? 'run' : 'sprint';
        const speed = SPEEDS[gait];
        const lane = radius + index * 1.5;
        const angle = (this.#angles.get(index) ?? (2 * Math.PI * index) / this.bots.length) + (speed / lane) * (TICK_MS / 1000);
        this.#angles.set(index, angle);
        const pose = onCircle(center, lane, 0, 0, angle);
        const line = driving && !this.#stole.has(index) ? STOLEN[Math.floor(Math.random() * STOLEN.length)] : undefined;
        if(driving) this.#stole.add(index);
        else this.#stole.delete(index);
        if(driving && this.#vehicle){
            return { state: { p: pose.p, h: pose.h, m: ped, sp: speed, veh: { m: this.#vehicle, p: pose.p, r: [0, 0, pose.h], s: -1, x: this.#extras(index, speed, speed / lane) } }, say: line };
        }
        const jumping = t % CHAOS_JUMP_EVERY < CHAOS_JUMP_FOR;
        return { state: { p: pose.p, h: pose.h, m: ped, a: jumping ? 'jump' : actionOf(speed), sp: speed } };
    }

    #follow(index: number, target: SnapPlayer | null): PlayerState | null{
        if(!target){
            this.#warn('target', this.#options.near ? `waiting for ${this.#options.near} to join` : 'waiting for a player to follow');
            return null;
        }
        const { ped } = this.#options;
        if(target.veh && index < PASSENGER_SEATS){
            return { p: target.veh.p, h: target.h, m: ped, veh: { m: target.veh.m, p: target.veh.p, r: target.veh.r, o: target.id, s: index } };
        }
        const speed = target.sp ?? 0;
        return { p: ringSpot(target.p, index, this.bots.length, FOLLOW_GAP + Math.floor(index / 8) * FOLLOW_GAP), h: target.h, m: ped, a: target.a ?? actionOf(speed), sp: speed };
    }

    #scheduleChurn(bot: Bot){
        const stay = setTimeout(() => {
            bot.leave();
            this.#log(`${bot.name} left`);
            const back = setTimeout(() => {
                bot.join().then(() => {
                    this.#log(`${bot.name} is back as #${bot.id}`);
                    this.#scheduleChurn(bot);
                }, (error: Error) => this.#log(error.message));
            }, CHURN_AWAY_MS);
            this.#churn.push(back);
        }, between(...CHURN_STAY_MS));
        this.#churn.push(stay);
    }

    #warn(key: string, line: string){
        if(this.#warned.has(key)) return;
        this.#warned.add(key);
        this.#log(line);
    }
}
