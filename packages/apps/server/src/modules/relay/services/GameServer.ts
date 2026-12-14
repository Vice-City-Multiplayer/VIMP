import { GameListener, HostPlayer } from '../contracts/events';
import { Player } from '../contracts/player';
import { RelayLog, RelaySettings, WorldSettings } from '../contracts/settings';
import Combat, { HITS_PER_SECOND } from './Combat';
import Entities from './Entities';
import LagComp from './LagComp';
import EventBus, { after } from './EventBus';
import relayHostOf from './relayHost';
import { HostEntity, HostEntitySpec, RelayHost } from '../../scripting/contracts/host';
import { hostOf } from './hostPlayer';
import Announcer from './Announcer';
import BinaryLinks from './BinaryLinks';
import ResourceHost from './ResourceHost';
import { acceptClientMessage, readClientMessage } from './inbound';
import Looks, { isValidLook, normalLook } from './Looks';
import Roster from './Roster';
import RosterCast from './RosterCast';
import Snapshots from './snapshots';
import WorldClock from './world';
import VoteKick, { KICKED_REASON, VOTE_KICK_COMMAND } from './VoteKick';
import { ChatRequest, HelloMessage, InfoMessage, PlayerAction, PROTOCOL_VERSION, ServerMessage, UiMessage, Vector } from '@vimp/contracts/wire/messages';
import { Look } from '@vimp/contracts/wire/look';
import { higherVersion, MINIMUM_VIMP_VERSION } from '@vimp/contracts/wire/version';
import { encode } from '@vimp/udp/codec';
import { isBinary } from '@vimp/udp/binary/index';
import dgram from 'node:dgram';
import { performance } from 'node:perf_hooks';
import { trackExtras } from './vehicleExtras';

export const RELAY_VERSION = '0.10.1';

const TICK_HZ = 30;
const INFO_NAMES = 64;
export const NOTICES_UP_TO = 100;
const SOCKET_BUFFER_BYTES = 8 * 1024 * 1024;
const SWEEP_MS = 1000;
const SILENCE_LIMIT_MS = 10_000;
const MESSAGES_PER_SECOND = 60;
const SEQUENCE_HALF = 0x7fffffff;
const CHAT_GAP_MS = 750;
const WORLD_EVERY_MS = 5000;
const COMMAND_PREFIX = '/';
const ENTITY_STATE_REFUND = 0.75;

export const COMMAND_HINTS = [
    `Server commands: ${VOTE_KICK_COMMAND} <name or id> starts or joins a vote to kick a player.`,
    'Your commands: /tp <name> goes to a player (as a passenger if they drive), /spawn, /pos and /help.'
];

const commandKey = (name: string) => name.replace(/^\/+/, '').toLowerCase();

const keyOf = (host: string, port: number) => `${host}:${port}`;

const binaryOf = (bin: number | undefined) => (bin === undefined ? {} : { bin });

const isNewer = (seq: number, last: number) => last === 0 || ((seq - last) >>> 0) <= SEQUENCE_HALF;

export default class GameServer{
    #settings: RelaySettings;
    #log: RelayLog;
    #socket = dgram.createSocket({ type: 'udp4', recvBufferSize: SOCKET_BUFFER_BYTES, sendBufferSize: SOCKET_BUFFER_BYTES });
    #roster = new Roster();
    #cast = new RosterCast();
    #announcer: Announcer;
    #resources: ResourceHost;
    #world: WorldClock;
    #timers: NodeJS.Timeout[] = [];
    #ticks = 0;
    #binary = new BinaryLinks({
        send: (frame, host, port) => this.#socket.send(frame, port, host),
        byId: (id) => this.#roster.byId(id),
        accept: acceptClientMessage
    });
    #snapshots = new Snapshots((recipient, ids) => this.#binary.snaps(recipient, ids, performance.now()));
    #looks = new Looks();
    #bus: EventBus;
    #combat: Combat;
    #lag: LagComp;
    #entities: Entities;
    #commands = new Map<string, string>();
    #tickedAt = performance.now();
    #port = 0;
    #votes = new VoteKick({
        announce: (text) => this.#broadcast({ t: 'sys', text }),
        tell: (player, text) => this.#send({ t: 'sys', text }, player.host, player.port),
        kick: (player) => {
            this.#send({ t: 'deny', reason: KICKED_REASON }, player.host, player.port);
            this.#drop(player.key, KICKED_REASON);
        }
    });

    constructor(settings: RelaySettings, log: RelayLog){
        this.#settings = settings;
        this.#log = log;
        this.#announcer = new Announcer(settings, log);
        this.#resources = new ResourceHost(settings.resources, log);
        this.#world = new WorldClock(settings.world, performance.now());
        this.#bus = new EventBus(log);
        this.#lag = new LagComp(Date.now());
        this.#entities = new Entities({
            players: () => this.#roster.players,
            find: (id) => this.#roster.byId(id),
            send: (message, player) => this.#send(message, player.host, player.port),
            created: (entity) => this.#bus.emit({ type: 'entityCreated', entity }),
            destroyed: (entity) => this.#bus.emit({ type: 'entityDestroyed', entity }),
            ownerChanged: (entity, owner, previous) => this.#bus.emit({ type: 'ownerChanged', entity, owner: owner && hostOf(owner), previous: previous && hostOf(previous) })
        });
        this.#combat = new Combat({
            lag: this.#lag,
            pvp: settings.pvp !== false,
            players: () => this.#roster.players,
            find: (id) => this.#roster.byId(id),
            send: (message, player) => this.#send(message, player.host, player.port)
        }, this.#bus);
    }

    get port(){
        return this.#port;
    }

    get names(){
        return this.#roster.players.map((player) => player.name);
    }

    start(): Promise<number>{
        return new Promise((resolve, reject) => {
            this.#socket.once('error', reject);
            this.#socket.on('message', (packet, remote) => this.#receive(packet, remote.address, remote.port));
            this.#socket.bind(this.#settings.port, this.#settings.host, async () => {
                this.#socket.off('error', reject);
                this.#socket.on('error', (error) => this.#log(`socket error: ${error.message}`));
                this.#port = this.#socket.address().port;
                await this.#resources.start(this.#settings.host, this.#port);
                this.#timers.push(setInterval(() => this.#tick(), Math.round(1000 / TICK_HZ)));
                this.#timers.push(setInterval(() => this.#sweep(), SWEEP_MS));
                this.#timers.push(setInterval(() => this.#world.active && this.#broadcastWorld(), WORLD_EVERY_MS));
                this.#announcer.start(this.#port);
                this.#log(`"${this.#settings.name}" listening on udp ${this.#settings.host}:${this.#port}, up to ${this.#settings.max} players`);
                resolve(this.#port);
            });
        });
    }

    async stop(): Promise<void>{
        this.#announcer.stop();
        for(const timer of this.#timers) clearInterval(timer);
        this.#timers = [];
        await this.#resources.stop();
        await new Promise<void>((resolve) => this.#socket.close(() => resolve()));
    }

    info(n?: number): InfoMessage{
        return {
            t: 'info',
            n,
            name: this.#settings.name,
            desc: this.#settings.desc,
            players: this.#roster.size,
            max: this.#settings.max,
            ver: RELAY_VERSION,
            proto: PROTOCOL_VERSION,
            pw: this.#settings.password !== '',
            names: this.names.slice(0, INFO_NAMES),
            need: higherVersion(MINIMUM_VIMP_VERSION, this.#settings.need ?? MINIMUM_VIMP_VERSION),
            ...(this.#resources.count > 0 ? { res: this.#resources.count } : {})
        };
    }

    players(): HostPlayer[]{
        return this.#roster.players.map(hostOf);
    }

    player(id: number): HostPlayer | undefined{
        const found = this.#roster.byId(id);
        return found && hostOf(found);
    }

    onEvent(listener: GameListener): () => void{
        return this.#bus.on(listener);
    }

    registerCommand(name: string, help: string){
        this.#commands.set(commandKey(name), help);
    }

    unregisterCommand(name: string){
        this.#commands.delete(commandKey(name));
    }

    get relayHost(): RelayHost{
        return relayHostOf(this);
    }

    createEntity(spec: HostEntitySpec): boolean{
        return this.#entities.create(spec) !== null;
    }

    destroyEntity(id: number): boolean{
        return this.#entities.destroy(id);
    }

    moveEntity(id: number, position: Vector, heading?: number): boolean{
        return this.#entities.move(id, position, heading);
    }

    destroyEntitiesBy(maker: string){
        this.#entities.destroyBy(maker);
    }

    entities(): HostEntity[]{
        return this.#entities.list();
    }

    sendAction(id: number, action: PlayerAction){
        if(action.a === 'look') return this.setLook(id, action.look);
        this.#sendTo(id, { t: 'act', ...action });
    }

    setLook(id: number, look: Look){
        const player = this.#roster.byId(id);
        if(!player || !isValidLook(look)) return;
        this.#looks.store(player, look);
        this.#sendTo(id, { t: 'act', a: 'look', look: player.look ?? normalLook(look) });
    }

    sendUi(id: number, message: UiMessage){
        this.#sendTo(id, message);
    }

    systemMessage(id: number, text: string){
        this.#sendTo(id, { t: 'sys', text });
    }

    broadcastChat(text: string){
        this.#broadcast({ t: 'sys', text });
    }

    kick(id: number, reason: string){
        const player = this.#roster.byId(id);
        if(!player) return;
        this.#send({ t: 'deny', reason }, player.host, player.port);
        this.#drop(player.key, reason);
    }

    setWorld(partial: WorldSettings){
        this.#world.change(partial, performance.now());
        this.#broadcastWorld();
    }

    #sendTo(id: number, message: ServerMessage){
        const player = this.#roster.byId(id);
        if(player) this.#send(message, player.host, player.port);
    }

    #hints(){
        if(this.#commands.size === 0) return COMMAND_HINTS;
        const extra = [...this.#commands].map(([name, help]) => `/${name} ${help}`.trim()).join('; ');
        return [...COMMAND_HINTS, `Script commands: ${extra}`];
    }

    #send(message: ServerMessage, host: string, port: number){
        this.#socket.send(this.#binary.encode(keyOf(host, port), message) ?? encode(message), port, host);
    }

    #broadcast(message: ServerMessage, except?: Player){
        for(const player of this.#roster.players){
            if(player !== except) this.#send(message, player.host, player.port);
        }
    }

    #receive(packet: Buffer, host: string, port: number){
        const message = isBinary(packet) ? this.#binary.read(keyOf(host, port), packet) : readClientMessage(packet);
        if(message === null) return;
        if(message.t === 'info') return this.#send(this.info(message.n), host, port);
        if(message.t === 'hello') return this.#hello(message, host, port);

        const key = keyOf(host, port);
        const player = this.#roster.find(key);
        if(!player || !this.#spend(player)) return;

        switch(message.t){
            case 'st':
                if(!isNewer(message.s, player.lastSeq)) return;
                player.lastSeq = message.s;
                this.#combat.observe(player, trackExtras(player, message.st), Date.now());
                return;
            case 'ping':
                this.#lag.setRtt(player.id, message.rtt);
                return this.#send({ t: 'pong', c: message.c, ts: this.#lag.serverTime(Date.now()) }, host, port);
            case 'bye':
                return this.#drop(key, 'left');
            case 'chat':
                return this.#chat(player, message);
            case 'hit':
                return this.#combat.hit(player, message, Date.now());
            case 'entst':
                player.tokens = Math.min(MESSAGES_PER_SECOND, player.tokens + ENTITY_STATE_REFUND);
                this.#entities.state(player, message, Date.now());
                return;
            case 'entdrv':
                this.#entities.drive(player, message, Date.now());
                return;
            case 'dead':
                return this.#combat.death(player, message, Date.now());
            case 'look':
                this.#looks.accept(player, message.look, Date.now());
                return;
            case 'lookreq':
                return this.#lookReply(player, message.id);
            case 'uie':
                this.#bus.emit({ type: 'uiEvent', player: hostOf(player), id: message.id, ...(message.item === undefined ? {} : { item: message.item }), ...(message.closed === undefined ? {} : { closed: message.closed }) });
                return;
        }
    }

    #lookReply(player: Player, id: number){
        const reply = this.#looks.reply(player, this.#roster.byId(id));
        if(reply !== null) this.#send(reply, player.host, player.port);
    }

    #chat(player: Player, message: ChatRequest){
        const now = Date.now();
        if(now - player.chattedAt < CHAT_GAP_MS) return;
        player.chattedAt = now;
        const text = message.text.trim();
        if(text.startsWith(COMMAND_PREFIX)) return this.#command(player, text, now);
        after(this.#bus.arbitrate({ type: 'chat', player: hostOf(player), text }), () => {
            this.#broadcast({ t: 'chat', id: player.id, name: player.name, text });
            this.#log(`<${player.name}> ${text}`);
        });
    }

    #command(player: Player, text: string, now: number){
        const [name = '', ...rest] = text.split(/\s+/);
        this.#log(`${player.name}: ${text}`);
        if(name.toLowerCase() === VOTE_KICK_COMMAND) return this.#votes.vote(player, rest.join(' '), this.#roster.players, now);
        const args = rest.filter((part) => part !== '');
        after(this.#bus.arbitrate({ type: 'command', player: hostOf(player), name: commandKey(name), args }), () => {
            this.#send({ t: 'sys', text: `Unknown command ${name}. ${this.#hints().join(' ')}` }, player.host, player.port);
        });
    }

    #spend(player: Player){
        const now = Date.now();
        player.tokens = Math.min(MESSAGES_PER_SECOND, player.tokens + ((now - player.seenAt) / 1000) * MESSAGES_PER_SECOND);
        player.seenAt = now;
        if(player.tokens < 1) return false;
        player.tokens -= 1;
        return true;
    }

    #hello(hello: HelloMessage, host: string, port: number){
        const key = keyOf(host, port);
        const known = this.#roster.find(key);
        if(known){
            known.seenAt = Date.now();
            this.#binary.enable(known, hello.v2 === true);
            return this.#welcome(known);
        }

        const refusal = this.#refusalFor(hello, host);
        if(refusal !== null) return this.#send({ t: 'deny', reason: refusal }, host, port);

        const player = this.#roster.admit(key, hello.name.trim(), host, port, Date.now());
        player.tokens = MESSAGES_PER_SECOND;
        player.hitTokens = HITS_PER_SECOND;
        this.#binary.enable(player, hello.v2 === true);
        this.#welcome(player);
        for(const text of this.#hints()) this.#send({ t: 'sys', text }, host, port);
        if(this.#roster.size <= NOTICES_UP_TO) this.#broadcast({ t: 'join', id: player.id, name: player.name }, player);
        this.#bus.emit({ type: 'join', player: hostOf(player) });
        this.#log(`+ ${player.name} (${key}) ${this.#roster.size}/${this.#settings.max}`);
    }

    #refusalFor(hello: HelloMessage, host: string): string | null{
        if(hello.v !== PROTOCOL_VERSION) return `protocol mismatch (server ${PROTOCOL_VERSION}, you ${hello.v}): update VIMP`;
        if(this.#settings.password !== '' && hello.pw !== this.#settings.password) return 'wrong password';
        const kicked = this.#votes.refusalFor(host, Date.now());
        if(kicked !== null) return kicked;
        if(this.#roster.size >= this.#settings.max) return 'server full';
        return null;
    }

    #welcome(player: Player){
        const spawn = this.#settings.spawn;
        this.#send({ t: 'welcome', id: player.id, server: this.#settings.name, motd: this.#settings.motd, ...(spawn === null ? {} : { spawn }), ...binaryOf(this.#binary.version(player.key)) }, player.host, player.port);
        if(this.#world.active) this.#send(this.#world.messageAt(performance.now()), player.host, player.port);
    }

    #broadcastWorld(){
        this.#broadcast(this.#world.messageAt(performance.now()));
    }

    #drop(key: string, why: string){
        const player = this.#roster.remove(key);
        if(!player) return;
        this.#binary.drop(key);
        this.#lag.forget(player.id);
        this.#entities.leave(player, Date.now());
        this.#votes.left(player, this.#roster.players, Date.now());
        if(this.#roster.size < NOTICES_UP_TO) this.#broadcast({ t: 'left', id: player.id, name: player.name });
        this.#bus.emit({ type: 'leave', player: hostOf(player), why });
        this.#log(`- ${player.name} (${why}) ${this.#roster.size}/${this.#settings.max}`);
    }

    #sweep(){
        const now = Date.now();
        for(const player of this.#roster.silentSince(now - SILENCE_LIMIT_MS)) this.#drop(player.key, 'timed out');
        this.#votes.expire(now, this.#roster.players);
    }

    #tick(){
        const now = performance.now();
        this.#bus.emit({ type: 'tick', dt: (now - this.#tickedAt) / 1000 });
        this.#tickedAt = now;
        const players = this.#roster.players;
        this.#ticks = (this.#ticks + 1) >>> 0;
        this.#binary.beginTick();
        for(const [recipient, packets] of this.#snapshots.plan(players, this.#ticks, this.#lag.serverTime(Date.now()))){
            for(const packet of packets) this.#socket.send(packet, recipient.port, recipient.host);
        }
        this.#entities.tick(Date.now(), this.#lag.serverTime(Date.now()));
        this.#cast.tick(players, now, (datagram, id) => {
            const target = this.#roster.byId(id);
            if(target) this.#socket.send(this.#binary.roster(target.key, datagram) ?? datagram, target.port, target.host);
        });
        this.#binary.tick(now);
    }
}
