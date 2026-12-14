export const CONTEXT_SOURCE = String.raw`(function(native, initJson){
'use strict';
const init = JSON.parse(initJson);
const send = (message) => { native(JSON.stringify(message)); };
const MAX_TIMERS = 256;
const listeners = new Map();
const commands = new Map();
const players = new Map();
const timers = new Map();
const store = init.storage;
let tunableValues = new Map(Object.entries(init.tunables || {}));
const TUNABLE_KEY = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const FORBIDDEN_KEYS = ['__proto__', 'constructor', 'prototype'];
let timerSeq = 0;

const render = (value) => {
    if(typeof value === 'string') return value;
    if(value instanceof Error) return String(value.stack || value.message);
    try{
        const json = JSON.stringify(value);
        return json === undefined ? String(value) : json;
    }catch{
        return String(value);
    }
};

const report = (error) => {
    send({ op: 'log', level: 'error', text: render(error) });
};

const clone = (value) => {
    const json = JSON.stringify(value);
    return json === undefined ? undefined : JSON.parse(json);
};

const hex = (value) => {
    if(typeof value === 'number') return Math.trunc(value >>> 0).toString(16);
    return String(value).replace(/^0x/i, '');
};

const apply = (player, snapshot) => {
    player.id = snapshot.id;
    player.name = snapshot.name;
    player.position = snapshot.position;
    player.heading = snapshot.heading;
    player.model = snapshot.model;
    player.look = snapshot.look;
    player.health = snapshot.health;
    player.armour = snapshot.armour;
    player.weapon = snapshot.weapon;
    player.dead = snapshot.dead;
    player.vehicle = snapshot.vehicle;
};

class PlayerUi{
    #id;

    constructor(id){
        this.#id = id;
    }

    set(id, element){
        send({ op: 'ui', id: this.#id, message: { t: 'ui', op: 'set', id: String(id), el: clone(element) } });
    }

    remove(id){
        send({ op: 'ui', id: this.#id, message: { t: 'ui', op: 'del', id: String(id) } });
    }

    clear(){
        send({ op: 'ui', id: this.#id, message: { t: 'ui', op: 'clear' } });
    }

    menu(id, title, items, selected){
        this.set(id, { k: 'menu', title: String(title), items: Array.from(items, String), sel: selected });
    }

    toast(text, ms, color){
        this.set('toast', { k: 'toast', text: String(text), ms, color });
    }
}

class Player{
    #ui;

    constructor(snapshot){
        apply(this, snapshot);
        this.#ui = new PlayerUi(snapshot.id);
    }

    get ui(){
        return this.#ui;
    }

    #act(action){
        send({ op: 'act', id: this.id, action });
    }

    message(text){
        send({ op: 'msg', id: this.id, text: String(text) });
    }

    notify(text){
        this.#act({ a: 'notify', text: String(text) });
    }

    teleport(x, y, z, heading){
        this.#act({ a: 'tp', p: [x, y, z], h: heading });
    }

    setHealth(hp){
        this.#act({ a: 'health', hp });
    }

    setArmour(armour){
        this.#act({ a: 'health', ar: armour });
    }

    giveWeapon(weapon, ammo){
        this.#act({ a: 'weapon', w: hex(weapon), ammo: ammo === undefined ? 100 : ammo, equip: true });
    }

    removeWeapons(){
        this.#act({ a: 'strip' });
    }

    freeze(on){
        this.#act({ a: 'freeze', on: on === undefined ? true : Boolean(on) });
    }

    spawnVehicle(model, position, heading){
        this.#act({ a: 'vehicle', m: hex(model), p: position, h: heading });
    }

    vehicleSet(options){
        const o = options || {};
        const action = { a: 'vehicleset' };
        const pair = (value) => (Array.isArray(value) ? [value[0], value[1]] : [value, value]);
        if(o.colour !== undefined) action.c = pair(o.colour);
        if(o.rgb !== undefined) action.k = pair(o.rgb).map((value) => String(value).replace(/^#/, ''));
        if(o.plate !== undefined) action.pl = String(o.plate).slice(0, 8);
        if(o.bodyHealth !== undefined) action.bh = o.bodyHealth;
        if(o.engineHealth !== undefined) action.eh = o.engineHealth;
        if(o.engineOn !== undefined) action.e = Boolean(o.engineOn);
        if(o.lights !== undefined) action.l = o.lights;
        if(o.doors !== undefined) action.d = o.doors;
        if(o.brokenDoors !== undefined) action.db = o.brokenDoors;
        if(o.brokenWindows !== undefined) action.wn = o.brokenWindows;
        if(o.burstTyres !== undefined) action.ty = o.burstTyres;
        if(o.livery !== undefined) action.lv = o.livery;
        if(o.fix !== undefined) action.fix = Boolean(o.fix);
        this.#act(action);
    }

    revive(position, heading){
        this.#act({ a: 'revive', p: position, h: heading });
    }

    kill(){
        this.#act({ a: 'kill' });
    }

    setLook(look){
        send({ op: 'look', id: this.id, look: { m: hex(look.m), c: Array.from(look.c || [], Number), p: Array.from(look.p || [], Number) } });
    }

    getLook(){
        return this.look === null || this.look === undefined ? null : clone(this.look);
    }

    setModel(model){
        send({ op: 'look', id: this.id, look: { m: hex(model), c: [], p: [] } });
    }

    kick(reason){
        send({ op: 'kick', id: this.id, reason: reason === undefined ? 'Kicked' : String(reason) });
    }

    toJSON(){
        return { id: this.id, name: this.name };
    }
}

const entities = new Map();
let entitySeq = init.entityBase;

class Entity{
    constructor(snapshot){
        this.destroyed = false;
        applyEntity(this, snapshot);
    }

    get owner(){
        return this.ownerId === null ? null : (players.get(this.ownerId) || null);
    }

    destroy(){
        if(this.destroyed) return;
        this.destroyed = true;
        entities.delete(this.id);
        send({ op: 'edestroy', id: this.id });
    }

    setPosition(x, y, z, heading){
        if(this.destroyed) return;
        this.position = [x, y, z];
        if(heading !== undefined) this.heading = heading;
        send({ op: 'emove', id: this.id, p: [x, y, z], h: heading });
    }

    toJSON(){
        return { id: this.id, type: this.type, model: this.model };
    }
}

const applyEntity = (entity, snapshot) => {
    entity.id = snapshot.id;
    entity.type = snapshot.type;
    entity.model = snapshot.model;
    entity.position = snapshot.position;
    entity.heading = snapshot.heading;
    entity.ownerId = snapshot.owner;
};

const upsertEntity = (snapshot) => {
    const known = entities.get(snapshot.id);
    if(known !== undefined){
        applyEntity(known, snapshot);
        return known;
    }
    const created = new Entity(snapshot);
    entities.set(snapshot.id, created);
    return created;
};

const createEntity = (type, model, position, heading, opts) => {
    const id = ++entitySeq;
    const at = Array.from(position || [0, 0, 0], Number);
    const h = heading === undefined ? 0 : Number(heading);
    const entity = new Entity({ id, type, model: hex(model), position: at, heading: h, owner: null });
    entities.set(id, entity);
    send({ op: 'ecreate', id, ty: type, m: hex(model), p: at, h, fixed: Boolean(opts && opts.fixed) });
    return entity;
};

const syncEntities = (snapshots) => {
    for(const snapshot of snapshots || []) upsertEntity(snapshot);
};

const upsert = (snapshot) => {
    const known = players.get(snapshot.id);
    if(known !== undefined){
        apply(known, snapshot);
        return known;
    }
    const created = new Player(snapshot);
    players.set(snapshot.id, created);
    return created;
};

const sync = (snapshots) => {
    const alive = new Set();
    for(const snapshot of snapshots){
        alive.add(snapshot.id);
        upsert(snapshot);
    }
    for(const id of Array.from(players.keys())){
        if(!alive.has(id)) players.delete(id);
    }
};

const revive = (value) => {
    if(value !== null && typeof value === 'object' && !Array.isArray(value) && value.__player !== undefined) return upsert(value.__player);
    if(value !== null && typeof value === 'object' && !Array.isArray(value) && value.__entity !== undefined) return upsertEntity(value.__entity);
    return value;
};

const fire = (event, args) => {
    for(const handler of Array.from(listeners.get(event) || [])){
        try{
            handler(...args);
        }catch(error){
            report(error);
        }
    }
};

const find = (key) => {
    if(typeof key === 'number') return players.get(key);
    const text = String(key);
    if(/^[0-9]+$/.test(text) && players.has(Number(text))) return players.get(Number(text));
    const lower = text.toLowerCase();
    const all = Array.from(players.values());
    const exact = all.find((player) => player.name.toLowerCase() === lower);
    if(exact !== undefined) return exact;
    const partial = all.filter((player) => player.name.toLowerCase().startsWith(lower));
    return partial.length === 1 ? partial[0] : undefined;
};

const addTimer = (callback, ms, repeat, extra) => {
    if(typeof callback !== 'function') throw new TypeError('timer callback must be a function');
    if(timers.size >= MAX_TIMERS) throw new Error('too many timers');
    const id = ++timerSeq;
    timers.set(id, { callback, extra, repeat });
    send({ op: 'timer', id, ms: Number(ms) || 0, repeat });
    return id;
};

const clearTimer = (id) => {
    if(timers.delete(id)) send({ op: 'clear', id });
};

const storage = {
    get: (key) => (Object.prototype.hasOwnProperty.call(store, String(key)) ? clone(store[String(key)]) : undefined),
    set: (key, value) => {
        const json = JSON.stringify(value);
        if(json === undefined){
            delete store[String(key)];
            send({ op: 'store', key: String(key), value: null });
            return;
        }
        store[String(key)] = JSON.parse(json);
        send({ op: 'store', key: String(key), value: json });
    },
    delete: (key) => {
        delete store[String(key)];
        send({ op: 'store', key: String(key), value: null });
    },
    keys: () => Object.keys(store)
};

const tunableError = (value, depth) => {
    if(typeof value === 'number') return Number.isFinite(value) ? null : 'numbers must be finite';
    if(typeof value === 'boolean') return null;
    if(typeof value === 'string') return value.length <= 1000 ? null : 'strings are limited to 1000 characters';
    if(depth >= 6) return 'nested too deeply';
    if(Array.isArray(value)){
        if(value.length > 256) return 'arrays are limited to 256 items';
        for(const item of value){
            const error = tunableError(item, depth + 1);
            if(error !== null) return error;
        }
        return null;
    }
    if(value !== null && typeof value === 'object' && depth > 0){
        for(const name of Object.keys(value)){
            if(FORBIDDEN_KEYS.includes(name)) return 'bad property name';
            const error = tunableError(value[name], depth + 1);
            if(error !== null) return error;
        }
        return null;
    }
    return 'only numbers, strings, booleans and arrays are allowed';
};

const tunables = {
    get: (key, fallback) => (tunableValues.has(String(key)) ? clone(tunableValues.get(String(key))) : fallback),
    all: () => clone(Object.fromEntries(tunableValues)),
    set: (key, value) => {
        const name = String(key);
        if(name.length > 128 || !TUNABLE_KEY.test(name) || name.split('.').some((part) => FORBIDDEN_KEYS.includes(part))) throw new TypeError('bad tunable key: ' + name.slice(0, 60));
        const error = tunableError(value, 0);
        if(error !== null) throw new TypeError('bad tunable value for ' + name + ': ' + error);
        const json = JSON.stringify(value);
        tunableValues.set(name, JSON.parse(json));
        send({ op: 'tunable', key: name, value: json });
    }
};

const vimp = {
    resource: Object.freeze({ name: init.name }),
    on: (event, handler) => {
        if(typeof handler !== 'function') throw new TypeError('handler must be a function');
        const key = String(event);
        if(!listeners.has(key)) listeners.set(key, new Set());
        listeners.get(key).add(handler);
    },
    off: (event, handler) => {
        const set = listeners.get(String(event));
        if(set !== undefined) set.delete(handler);
    },
    emit: (event, ...args) => {
        send({ op: 'emit', name: String(event), args: args.map(clone) });
    },
    registerCommand: (name, handler, options) => {
        if(typeof handler !== 'function') throw new TypeError('handler must be a function');
        const key = String(name).toLowerCase().replace(/^\//, '');
        commands.set(key, handler);
        send({ op: 'command', name: key, help: options && options.help ? String(options.help) : '' });
    },
    players: () => Array.from(players.values()),
    getPlayer: (key) => find(key),
    createVehicle: (model, position, heading, opts) => createEntity('veh', model, position, heading, opts),
    createObject: (model, position, heading, opts) => createEntity('obj', model, position, heading, opts),
    createPed: (model, position, heading, opts) => createEntity('ped', model, position, heading, opts),
    getEntity: (id) => entities.get(Number(id)),
    entities: () => Array.from(entities.values()),
    broadcast: (text) => { send({ op: 'broadcast', text: String(text) }); },
    setTime: (time, speed) => { send({ op: 'world', change: { time: String(time), speed } }); },
    setWeather: (name) => { send({ op: 'world', change: { weather: String(name) } }); },
    getConfig: (name) => {
        const config = init.configs[name === undefined ? init.name : String(name)];
        return config === undefined ? null : clone(config);
    },
    storage: Object.freeze(storage),
    tunables: Object.freeze(tunables)
};

const write = (level) => (...args) => { send({ op: 'log', level, text: args.map(render).join(' ') }); };

const scope = globalThis;
const expose = (key, value) => {
    Object.defineProperty(scope, key, { value, writable: false, configurable: false, enumerable: true });
};

expose('vimp', Object.freeze(vimp));
expose('console', Object.freeze({ log: write('log'), info: write('log'), warn: write('warn'), error: write('error'), debug: write('log') }));
expose('setTimeout', (callback, ms, ...extra) => addTimer(callback, ms, false, extra));
expose('setInterval', (callback, ms, ...extra) => addTimer(callback, ms, true, extra));
expose('clearTimeout', clearTimer);
expose('clearInterval', clearTimer);
Object.freeze(Error);
Object.freeze(Error.prototype);

const dispatch = (raw) => {
    const message = JSON.parse(raw);
    if(message.k === 'timer'){
        const timer = timers.get(message.id);
        if(timer === undefined) return '{}';
        if(!timer.repeat) timers.delete(message.id);
        try{
            timer.callback(...timer.extra);
        }catch(error){
            report(error);
        }
        return '{}';
    }
    if(message.k === 'tunables'){
        tunableValues = new Map(Object.entries(message.values));
        if(message.keys.length > 0) fire('tunablesChanged', [message.keys]);
        return '{}';
    }
    if(message.k === 'tick'){
        sync(message.players);
        syncEntities(message.entities);
        fire('tick', [message.dt]);
        return '{}';
    }
    if(message.players !== undefined) for(const snapshot of message.players) upsert(snapshot);
    syncEntities(message.entities);
    const args = message.args.map(revive);
    if(message.ev === 'entityDestroyed') args[0].destroyed = true;
    let cancelled = false;
    const cancel = () => { cancelled = true; };
    if(message.cancellable){
        fire(message.ev, [...args, cancel]);
        if(message.ev === 'playerCommand' && !cancelled){
            const command = commands.get(args[1]);
            if(command !== undefined){
                cancelled = true;
                try{
                    command(args[0], args[2], args[1]);
                }catch(error){
                    report(error);
                }
            }
        }
    }else{
        fire(message.ev, args);
    }
    if(message.ev === 'playerLeave') players.delete(args[0].id);
    if(message.ev === 'entityDestroyed') entities.delete(args[0].id);
    return cancelled ? '{"c":true}' : '{}';
};

return dispatch;
})`;
