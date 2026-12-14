// Garage: persistent personal vehicles, kept per player name in vimp.storage ("g:<name>").
//
// Money goes through the economy resource (economy:spend -> economy:spent | economy:denied, refunds with economy:add).
// Events in:  shop:vehicle(name, model, colour, plate, price, label, rgb)   a vehicle bought or given to a player
//             property:state(name, [{ id, name, kind, slots }])             the properties a player owns
// Events out: property:query(name)                                          asks the properties resource
//             garage:state(name, count, capacity)                           after every change of the collection
//
// A vehicle is spawned with vimp.createVehicle (an entity the script can destroy again). vehicleSet only reaches the
// vehicle a player sits in, so the stored look is applied once the owner is in the car and read back from
// player.vehicle when it is parked.
const raw = vimp.getConfig() || {};
const num = (value, fallback, min, max) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);
const config = {
    currency: typeof raw.currency === 'string' ? raw.currency.slice(0, 4) : '$',
    streetSlots: Math.floor(num(raw.streetSlots, 1, 0, 50)),
    maxVehicles: Math.floor(num(raw.maxVehicles, 18, 1, 100)),
    saveIntervalMs: num(raw.saveIntervalMs, 30000, 100, 3600000),
    plateFee: Math.floor(num(raw.plateFee, 500, 1, 1e9)),
    repairFee: Math.floor(num(raw.repairFee, 300, 1, 1e9)),
    recoverFee: Math.floor(num(raw.recoverFee, 1000, 1, 1e9)),
    parkRadius: num(raw.parkRadius, 40, 2, 1000),
    wreckBelow: num(raw.wreckBelow, 10, 0, 500),
    settleMs: num(raw.settleMs, 3000, 0, 60000),
    claimMs: num(raw.claimMs, 120000, 1000, 3600000),
    timeoutMs: num(raw.timeoutMs, 3000, 200, 30000),
    spawnAhead: num(raw.spawnAhead, 4, 0, 30),
    staff: Array.isArray(raw.staff) ? raw.staff.filter((name) => typeof name === 'string').map((name) => name.toLowerCase()) : []
};
const labels = raw.models !== null && typeof raw.models === 'object' && !Array.isArray(raw.models) ? raw.models : {};
const EXPIRE_MS = 60000;
const KEY = 'g:';
const STREET = 'Street';
const hexRule = /^[0-9a-fA-F]{1,8}$/;
const plateRule = /^[A-Za-z0-9 ]{1,8}$/;

// property positions come from the config of the properties resource (the garage never reads its storage)
const places = new Map();
const propertyConfig = vimp.getConfig('properties');
for(const entry of propertyConfig !== null && Array.isArray(propertyConfig.properties) ? propertyConfig.properties : []){
    if(entry !== null && typeof entry === 'object' && typeof entry.id === 'string' && Array.isArray(entry.entrance) && Array.isArray(entry.exit)) places.set(entry.id, entry);
}

// ---- state --------------------------------------------------------------------------------------------------------

// records: player name -> { next, vehicles: [{ id, model, label, colour, rgb, plate, livery, bodyHealth, engineHealth,
//                                              brokenDoors, brokenWindows, burstTyres, slot, wrecked }] }
const records = new Map();
const owned = new Map();
const live = new Map();
const dirty = new Set();
const pending = new Map();
const busy = new Map();
const context = new Map();
const boot = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
let sequence = 0;

const clamp = (value, fallback = null) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(1000, Math.max(0, Math.round(value))) : fallback);
const mask = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);

const clean = (vehicle) => {
    if(vehicle === null || typeof vehicle !== 'object' || typeof vehicle.model !== 'string' || !hexRule.test(vehicle.model)) return null;
    return {
        id: Number.isSafeInteger(vehicle.id) ? vehicle.id : 0,
        model: vehicle.model.toLowerCase(),
        label: typeof vehicle.label === 'string' ? vehicle.label.slice(0, 30) : vehicle.model,
        colour: vehicle.colour === undefined ? null : vehicle.colour,
        rgb: vehicle.rgb === undefined ? null : vehicle.rgb,
        plate: typeof vehicle.plate === 'string' && plateRule.test(vehicle.plate) ? vehicle.plate.toUpperCase() : 'VIMP',
        livery: Number.isSafeInteger(vehicle.livery) ? vehicle.livery : null,
        bodyHealth: clamp(vehicle.bodyHealth, 1000),
        engineHealth: clamp(vehicle.engineHealth, 1000),
        brokenDoors: mask(vehicle.brokenDoors),
        brokenWindows: mask(vehicle.brokenWindows),
        burstTyres: mask(vehicle.burstTyres),
        slot: typeof vehicle.slot === 'string' ? vehicle.slot : null,
        wrecked: vehicle.wrecked === true
    };
};

for(const key of vimp.storage.keys()){
    if(!key.startsWith(KEY)) continue;
    const value = vimp.storage.get(key);
    if(value === null || typeof value !== 'object' || !Array.isArray(value.vehicles)) continue;
    const record = { next: Number.isSafeInteger(value.next) ? value.next : 1, vehicles: [] };
    for(const stored of value.vehicles.slice(0, config.maxVehicles)){
        const vehicle = clean(stored);
        if(vehicle !== null) record.vehicles.push(vehicle);
    }
    for(const vehicle of record.vehicles) if(vehicle.id >= record.next) record.next = vehicle.id + 1;
    for(const vehicle of record.vehicles) if(vehicle.id === 0) vehicle.id = record.next++;
    records.set(key.slice(KEY.length), record);
}

const recordOf = (name) => {
    let record = records.get(name);
    if(record === undefined){
        record = { next: 1, vehicles: [] };
        records.set(name, record);
    }
    return record;
};

const markDirty = (name) => dirty.add(name);

const saveOne = (name) => {
    dirty.delete(name);
    const record = records.get(name);
    if(record === undefined) return;
    if(record.vehicles.length === 0){
        records.delete(name);
        vimp.storage.delete(KEY + name);
    }else vimp.storage.set(KEY + name, record);
};

const saveAll = () => {
    for(const name of Array.from(dirty)) saveOne(name);
};

const money = (value) => config.currency + String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const exact = (name) => vimp.players().find((player) => player.name === name);
const vehiclesOf = (name) => (records.get(name) || { vehicles: [] }).vehicles;
const findVehicle = (name, id) => vehiclesOf(name).find((vehicle) => vehicle.id === id);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// ---- slots ----------------------------------------------------------------------------------------------------------

const slotsOf = new Map();

const capacities = (name) => {
    const map = new Map([[null, config.streetSlots]]);
    for(const property of slotsOf.get(name) || []) map.set(property.id, property.slots);
    return map;
};

const capacity = (name) => Array.from(capacities(name).values()).reduce((sum, value) => sum + value, 0);
const used = (name, slot, except) => vehiclesOf(name).filter((vehicle) => vehicle.slot === slot && vehicle !== except).length;
const slotName = (name, slot) => (slot === null ? STREET : ((slotsOf.get(name) || []).find((property) => property.id === slot) || { name: slot }).name);

// a free slot, preferring the given one, then properties, then the street
const freeSlot = (name, preferred, except) => {
    const map = capacities(name);
    const order = [preferred, ...Array.from(map.keys()).filter((slot) => slot !== null), null].filter((slot, index, all) => slot !== undefined && all.indexOf(slot) === index);
    for(const slot of order) if(map.has(slot) && used(name, slot, except) < map.get(slot)) return { slot };
    return undefined;
};

const announce = (name) => vimp.emit('garage:state', name, vehiclesOf(name).length, capacity(name));

// properties that are gone leave their cars on the street, even if that is more than the street holds
const rehome = (name) => {
    const map = capacities(name);
    let changed = false;
    for(const vehicle of vehiclesOf(name)){
        if(vehicle.slot !== null && !map.has(vehicle.slot)){
            const found = freeSlot(name, undefined, vehicle);
            vehicle.slot = found === undefined ? null : found.slot;
            changed = true;
        }
    }
    if(changed) markDirty(name);
};

vimp.on('property:state', (name, list) => {
    if(typeof name !== 'string' || !Array.isArray(list)) return;
    slotsOf.set(name, list.filter((entry) => entry !== null && typeof entry === 'object' && typeof entry.id === 'string' && Number.isSafeInteger(entry.slots) && entry.slots >= 0).map((entry) => ({ id: entry.id, name: String(entry.name || entry.id), slots: entry.slots })));
    rehome(name);
    announce(name);
});

// ---- appearance -----------------------------------------------------------------------------------------------------

const appearance = (vehicle) => {
    const set = { plate: vehicle.plate, bodyHealth: vehicle.bodyHealth, engineHealth: vehicle.engineHealth };
    if(vehicle.colour !== null) set.colour = vehicle.colour;
    if(vehicle.rgb !== null) set.rgb = vehicle.rgb;
    if(vehicle.livery !== null) set.livery = vehicle.livery;
    if(vehicle.brokenDoors > 0) set.brokenDoors = vehicle.brokenDoors;
    if(vehicle.brokenWindows > 0) set.brokenWindows = vehicle.brokenWindows;
    if(vehicle.burstTyres > 0) set.burstTyres = vehicle.burstTyres;
    if(vehicle.bodyHealth >= 1000 && vehicle.engineHealth >= 1000) set.fix = true;
    return set;
};

// copies what the mod reported into the stored vehicle; fields the client did not send stay as they are
const read = (vehicle, seen) => {
    if(Array.isArray(seen.colour)) vehicle.colour = seen.colour;
    if(Array.isArray(seen.rgb) && seen.rgb.every((value) => typeof value === 'string')) vehicle.rgb = seen.rgb;
    if(typeof seen.plate === 'string' && plateRule.test(seen.plate)) vehicle.plate = seen.plate.toUpperCase();
    const body = clamp(seen.bodyHealth);
    if(body !== null) vehicle.bodyHealth = body;
    const engine = clamp(seen.engineHealth);
    if(engine !== null) vehicle.engineHealth = engine;
    if(Number.isSafeInteger(seen.brokenDoors)) vehicle.brokenDoors = mask(seen.brokenDoors);
    if(Number.isSafeInteger(seen.brokenWindows)) vehicle.brokenWindows = mask(seen.brokenWindows);
    if(Number.isSafeInteger(seen.burstTyres)) vehicle.burstTyres = mask(seen.burstTyres);
};

const settled = (entry) => entry.applied && Date.now() - entry.appliedAt >= config.settleMs;

// stores the current state of a live vehicle if the owner sits in it and the applied look has been echoed back
const snapshot = (name, who) => {
    const entry = live.get(name);
    const player = who || exact(name);
    if(entry === undefined || player === undefined || !settled(entry)) return;
    const seen = player.vehicle;
    const vehicle = findVehicle(name, entry.vid);
    if(vehicle === undefined || seen === null || seen === undefined || seen.model.toLowerCase() !== vehicle.model) return;
    read(vehicle, seen);
    markDirty(name);
};

const despawn = (name) => {
    const entry = live.get(name);
    if(entry === undefined) return;
    live.delete(name);
    if(!entry.entity.destroyed) entry.entity.destroy();
};

// ---- adding vehicles --------------------------------------------------------------------------------------------------

const labelFor = (model, label) => (typeof label === 'string' && label.length > 0 ? label : typeof labels[model] === 'string' ? labels[model] : model).slice(0, 30);

const randomPlate = (name) => {
    for(let tries = 0; tries < 50; tries++){
        const plate = 'GA' + Math.floor(Math.random() * 1e6).toString().padStart(6, '0');
        if(!vehiclesOf(name).some((vehicle) => vehicle.plate === plate)) return plate;
    }
    return 'GARAGE';
};

// returns the stored vehicle, or a reason string when it does not fit
const addVehicle = (name, spec) => {
    if(typeof name !== 'string' || name.length === 0) return 'bad player';
    if(spec === null || typeof spec !== 'object' || typeof spec.model !== 'string' || !hexRule.test(spec.model)) return 'bad model';
    if(vehiclesOf(name).length >= config.maxVehicles) return 'the garage of ' + name + ' is full (' + config.maxVehicles + ' vehicles)';
    const found = freeSlot(name, undefined, undefined);
    if(found === undefined) return name + ' has no free parking slot (' + vehiclesOf(name).length + ' of ' + capacity(name) + ')';
    const record = recordOf(name);
    const model = spec.model.toLowerCase();
    const wanted = typeof spec.plate === 'string' && plateRule.test(spec.plate) ? spec.plate.toUpperCase() : null;
    const plate = wanted !== null && !vehiclesOf(name).some((vehicle) => vehicle.plate === wanted) ? wanted : randomPlate(name);
    const vehicle = clean({
        id: record.next++,
        model,
        label: labelFor(model, spec.label),
        colour: spec.colour === undefined ? null : spec.colour,
        rgb: spec.rgb === undefined ? null : spec.rgb,
        plate,
        slot: found.slot
    });
    record.vehicles.push(vehicle);
    markDirty(name);
    saveOne(name);
    announce(name);
    return vehicle;
};

vimp.on('shop:vehicle', (name, model, colour, plate, price, label, rgb) => {
    const result = addVehicle(name, {
        model: typeof model === 'number' ? model.toString(16) : model,
        colour: colour === null || colour === undefined ? undefined : colour,
        rgb: rgb === null || rgb === undefined ? undefined : rgb,
        plate: plate === null ? undefined : plate,
        label
    });
    const player = exact(name);
    if(typeof result === 'string'){
        console.warn('shop:vehicle not stored: ' + result);
        if(Number.isSafeInteger(price) && price > 0) vimp.emit('economy:add', name, price, 0);
        if(player !== undefined) player.message('Your new vehicle does not fit in your garage' + (Number.isSafeInteger(price) && price > 0 ? ': ' + money(price) + ' refunded.' : '.') + ' (' + result + ')');
        return;
    }
    if(player !== undefined) player.message(vehicle_text(result) + ' was added to your garage. Open /garage to take it out.');
});

const vehicle_text = (vehicle) => vehicle.label + ' [' + vehicle.plate + ']';

// ---- payments ---------------------------------------------------------------------------------------------------------

const handlers = {};

const charge = (player, amount, kind, data) => {
    if(busy.has(player.name)){
        player.message('Your last payment is still being processed.');
        return;
    }
    const request = { id: 'garage:' + boot + ':' + (++sequence), name: player.name, kind, amount, data };
    pending.set(request.id, request);
    busy.set(player.name, request.id);
    setTimeout(() => {
        if(!pending.has(request.id)) return;
        if(busy.get(request.name) === request.id) busy.delete(request.name);
        const who = exact(request.name);
        if(who !== undefined) who.message('The bank is not answering. If you are charged you will still get what you paid for.');
        setTimeout(() => pending.delete(request.id), EXPIRE_MS);
    }, config.timeoutMs);
    vimp.emit('economy:spend', request.id, player.name, amount);
};

vimp.on('economy:spent', (requestId, name) => {
    const request = pending.get(requestId);
    if(request === undefined || request.name !== name) return;
    pending.delete(requestId);
    if(busy.get(name) === requestId) busy.delete(name);
    // a handler returns false when it can no longer deliver: the money goes back
    if(handlers[request.kind](exact(name), request) === false){
        vimp.emit('economy:add', name, request.amount, 0);
        const player = exact(name);
        if(player !== undefined) player.message('That is no longer possible, ' + money(request.amount) + ' refunded.');
    }
});

vimp.on('economy:denied', (requestId, name) => {
    const request = pending.get(requestId);
    if(request === undefined || request.name !== name) return;
    pending.delete(requestId);
    if(busy.get(name) === requestId) busy.delete(name);
    const player = exact(name);
    if(player !== undefined){
        player.message('You cannot afford that (' + money(request.amount) + ').');
        player.ui.toast('Not enough money', 2500, 'f87171ff');
    }
});

// ---- actions ---------------------------------------------------------------------------------------------------------

const liveOf = (player) => {
    const entry = live.get(player.name);
    return entry === undefined ? undefined : { entry, vehicle: findVehicle(player.name, entry.vid) };
};

const sitting = (player, entry) => {
    if(entry === undefined || !entry.applied) return false;
    const seen = player.vehicle;
    return seen !== null && seen !== undefined && seen.model.toLowerCase() === entry.model;
};

const nearPlace = (player, id) => {
    const place = places.get(id);
    if(place === undefined || player.position === null) return false;
    return distance(player.position, place.entrance) <= config.parkRadius || distance(player.position, place.exit) <= config.parkRadius;
};

const spawn = (player, vehicle) => {
    if(player.dead || player.position === null) return player.message('You cannot do that right now.');
    if(live.has(player.name)) return player.message('You already have a vehicle out. Park it first (/garage park).');
    if(vehicle.wrecked) return player.message(vehicle_text(vehicle) + ' is wrecked. Use /garage recover ' + (vehiclesOf(player.name).indexOf(vehicle) + 1) + ' (' + money(config.recoverFee) + ').');
    if(vehicle.slot !== null && !nearPlace(player, vehicle.slot)) return player.message(vehicle_text(vehicle) + ' is parked at ' + slotName(player.name, vehicle.slot) + '. Go there to take it out.');
    const heading = typeof player.heading === 'number' ? player.heading : 0;
    const rad = heading * Math.PI / 180;
    const at = [player.position[0] - Math.sin(rad) * config.spawnAhead, player.position[1] + Math.cos(rad) * config.spawnAhead, player.position[2]];
    const entity = vimp.createVehicle(vehicle.model, at, heading);
    live.set(player.name, { vid: vehicle.id, model: vehicle.model, entity, applied: false, appliedAt: 0, spawnedAt: Date.now() });
    player.message(vehicle_text(vehicle) + ' is out. Get in: colour, plate and damage are applied when you sit in it.');
};

const park = (player) => {
    const found = liveOf(player);
    if(found === undefined || found.vehicle === undefined) return player.message('You have no vehicle out.');
    const { vehicle } = found;
    snapshot(player.name);
    // prefer the property the player stands at when it has room, else keep the current slot
    let target = null;
    for(const [id] of places) if(nearPlace(player, id) && (slotsOf.get(player.name) || []).some((property) => property.id === id)) {
        const free = freeSlot(player.name, id, vehicle);
        if(free !== undefined && free.slot === id){
            target = id;
            break;
        }
    }
    if(target !== null) vehicle.slot = target;
    despawn(player.name);
    markDirty(player.name);
    saveOne(player.name);
    player.message(vehicle_text(vehicle) + ' parked at ' + slotName(player.name, vehicle.slot) + '.');
};

handlers.plate = (player, request) => {
    const vehicle = findVehicle(request.name, request.data.vid);
    if(vehicle === undefined) return false;
    vehicle.plate = request.data.plate;
    markDirty(request.name);
    saveOne(request.name);
    if(player !== undefined){
        const entry = live.get(request.name);
        if(entry !== undefined && entry.vid === vehicle.id && sitting(player, entry)) player.vehicleSet({ plate: vehicle.plate });
        player.message('The plate of ' + vehicle.label + ' is now ' + vehicle.plate + '.');
    }
    return true;
};

handlers.repair = (player, request) => {
    const vehicle = findVehicle(request.name, request.data.vid);
    if(vehicle === undefined || vehicle.wrecked) return false;
    vehicle.bodyHealth = 1000;
    vehicle.engineHealth = 1000;
    vehicle.brokenDoors = 0;
    vehicle.brokenWindows = 0;
    vehicle.burstTyres = 0;
    markDirty(request.name);
    saveOne(request.name);
    const entry = live.get(request.name);
    if(player !== undefined){
        if(entry !== undefined && entry.vid === vehicle.id) player.vehicleSet({ fix: true, bodyHealth: 1000, engineHealth: 1000 });
        player.message(vehicle_text(vehicle) + ' was repaired.');
    }
    return true;
};

handlers.recover = (player, request) => {
    const vehicle = findVehicle(request.name, request.data.vid);
    if(vehicle === undefined || !vehicle.wrecked) return false;
    vehicle.wrecked = false;
    vehicle.bodyHealth = 1000;
    vehicle.engineHealth = 1000;
    vehicle.brokenDoors = 0;
    vehicle.brokenWindows = 0;
    vehicle.burstTyres = 0;
    const found = freeSlot(request.name, vehicle.slot, vehicle);
    vehicle.slot = found === undefined ? null : found.slot;
    markDirty(request.name);
    saveOne(request.name);
    if(player !== undefined) player.message(vehicle_text(vehicle) + ' was recovered and is parked at ' + slotName(request.name, vehicle.slot) + '.');
    return true;
};

const pickVehicle = (player, word) => {
    const list = vehiclesOf(player.name);
    if(list.length === 0){
        player.message('Your garage is empty. Buy a vehicle in /shop.');
        return undefined;
    }
    if(word === undefined){
        if(list.length === 1) return list[0];
        player.message('Which one? Add its number from /garage list.');
        return undefined;
    }
    const vehicle = list[Number(word) - 1];
    if(vehicle === undefined) player.message('No vehicle number ' + word + '.');
    return vehicle;
};

const doPlate = (player, text) => {
    const found = liveOf(player);
    if(found === undefined || found.vehicle === undefined || !sitting(player, found.entry)) return player.message('Sit in your vehicle (taken out with /garage spawn) to change its plate.');
    const plate = String(text || '').toUpperCase();
    if(!plateRule.test(plate)) return player.message('A plate is 1 to 8 letters, digits or spaces.');
    if(vehiclesOf(player.name).some((vehicle) => vehicle.plate === plate)) return player.message('You already have a vehicle with that plate.');
    charge(player, config.plateFee, 'plate', { vid: found.vehicle.id, plate });
};

const doRepair = (player) => {
    const found = liveOf(player);
    if(found === undefined || found.vehicle === undefined || !sitting(player, found.entry)) return player.message('Sit in your vehicle (taken out with /garage spawn) to repair it.');
    const seen = player.vehicle;
    const damaged = [seen.bodyHealth, seen.engineHealth].some((value) => typeof value === 'number' && value < 1000) || seen.brokenDoors > 0 || seen.brokenWindows > 0 || seen.burstTyres > 0;
    if(!damaged) return player.message('Your vehicle is not damaged.');
    charge(player, config.repairFee, 'repair', { vid: found.vehicle.id });
};

const doRecover = (player, word) => {
    const vehicle = pickVehicle(player, word);
    if(vehicle === undefined) return;
    if(!vehicle.wrecked) return player.message(vehicle_text(vehicle) + ' is not wrecked.');
    charge(player, config.recoverFee, 'recover', { vid: vehicle.id });
};

// ---- menus and commands -----------------------------------------------------------------------------------------------

const status = (name, vehicle) => {
    const entry = live.get(name);
    if(vehicle.wrecked) return 'WRECKED';
    if(entry !== undefined && entry.vid === vehicle.id) return 'out';
    return slotName(name, vehicle.slot);
};

const openMain = (player) => {
    const list = vehiclesOf(player.name);
    if(list.length === 0){
        player.message('Your garage is empty. Buy a vehicle in /shop.');
        return;
    }
    const items = list.slice(0, 19).map((vehicle, index) => ((index + 1) + '. ' + vehicle_text(vehicle) + ' - ' + status(player.name, vehicle)).slice(0, 80));
    items.push('Close');
    player.ui.menu('garage.main', 'Garage ' + list.length + '/' + capacity(player.name), items);
};

const openVehicle = (player, vehicle) => {
    context.set(player.name, vehicle.id);
    player.ui.menu('garage.vehicle', vehicle_text(vehicle), [
        'Take out',
        'Park',
        'Change plate: /garage plate <text> (' + money(config.plateFee) + ')',
        'Repair (' + money(config.repairFee) + ')',
        'Recover if wrecked (' + money(config.recoverFee) + ')',
        'Back'
    ]);
};

vimp.on('playerUiEvent', (player, id, item, closed) => {
    if(closed === true || item === null || item === undefined || typeof id !== 'string' || !id.startsWith('garage.')) return;
    if(id === 'garage.main'){
        const vehicle = vehiclesOf(player.name)[item];
        if(vehicle !== undefined) openVehicle(player, vehicle);
        return;
    }
    if(id === 'garage.vehicle'){
        const vehicle = findVehicle(player.name, context.get(player.name));
        if(vehicle === undefined) return;
        const number = String(vehiclesOf(player.name).indexOf(vehicle) + 1);
        if(item === 0) spawn(player, vehicle);
        else if(item === 1) park(player);
        else if(item === 2) player.message('Use /garage plate <text> while sitting in the vehicle.');
        else if(item === 3) doRepair(player);
        else if(item === 4) doRecover(player, number);
        else if(item === 5) openMain(player);
    }
});

const isStaff = (name) => {
    const key = name.toLowerCase();
    if(config.staff.includes(key)) return true;
    const admin = vimp.getConfig('admin');
    return admin !== null && admin.roles !== undefined && Array.isArray(admin.roles.admin) && admin.roles.admin.some((entry) => String(entry).toLowerCase() === key);
};

vimp.registerCommand('garage', (player, args) => {
    const sub = (args[0] || '').toLowerCase();
    if(sub === '') return openMain(player);
    if(sub === 'list'){
        const list = vehiclesOf(player.name);
        if(list.length === 0) return player.message('Your garage is empty. Buy a vehicle in /shop.');
        player.message('Garage ' + list.length + '/' + capacity(player.name) + ':');
        list.forEach((vehicle, index) => player.message((index + 1) + '. ' + vehicle_text(vehicle) + ' - ' + status(player.name, vehicle) + ', body ' + vehicle.bodyHealth + '/1000'));
        return;
    }
    if(sub === 'spawn' || sub === 'out'){
        const vehicle = pickVehicle(player, args[1]);
        if(vehicle !== undefined) spawn(player, vehicle);
        return;
    }
    if(sub === 'park') return park(player);
    if(sub === 'plate') return doPlate(player, args.slice(1).join(' '));
    if(sub === 'repair') return doRepair(player);
    if(sub === 'recover') return doRecover(player, args[1]);
    player.message('Usage: /garage [list|spawn [n]|park|plate <text>|repair|recover [n]]');
}, { help: 'your persistent vehicles: list, spawn, park, plate, repair, recover' });

vimp.registerCommand('givecar', (player, args) => {
    if(!isStaff(player.name)) return player.message('Only staff can give vehicles.');
    const target = vimp.getPlayer(args[0] || '');
    if(target === undefined || args[1] === undefined || !hexRule.test(args[1])) return player.message('Usage: /givecar <player> <model hex> [plate]');
    const result = addVehicle(target.name, { model: args[1], plate: args[2] });
    if(typeof result === 'string') return player.message('Not given: ' + result);
    player.message('Gave ' + vehicle_text(result) + ' to ' + target.name + '.');
    target.message(player.name + ' gave you ' + vehicle_text(result) + '. Open /garage.');
}, { help: 'staff: /givecar <player> <model hex> [plate]' });

// ---- tick: apply the stored look, watch damage ------------------------------------------------------------------------

vimp.on('tick', () => {
    const now = Date.now();
    for(const [name, entry] of Array.from(live)){
        const player = exact(name);
        const vehicle = findVehicle(name, entry.vid);
        if(player === undefined || vehicle === undefined || entry.entity.destroyed){
            // gone, or destroyed by someone else: what was stored last stays
            live.delete(name);
            if(!entry.entity.destroyed) entry.entity.destroy();
            continue;
        }
        const seen = player.vehicle;
        const inside = seen !== null && seen !== undefined && seen.model.toLowerCase() === entry.model;
        if(!entry.applied){
            if(inside && distance(player.position, entry.entity.position) <= 30){
                entry.applied = true;
                entry.appliedAt = now;
                player.vehicleSet(appearance(vehicle));
            }else if(now - entry.spawnedAt > config.claimMs){
                despawn(name);
                player.message('Nobody got into ' + vehicle_text(vehicle) + ', it went back to its parking slot.');
            }
            continue;
        }
        if(!inside || !settled(entry)) continue;
        const wrecked = [seen.bodyHealth, seen.engineHealth].some((value) => typeof value === 'number' && value <= config.wreckBelow);
        if(wrecked){
            vehicle.wrecked = true;
            vehicle.bodyHealth = 0;
            vehicle.engineHealth = 0;
            despawn(name);
            markDirty(name);
            saveOne(name);
            player.message(vehicle_text(vehicle) + ' was wrecked. Recover it with /garage recover (' + money(config.recoverFee) + ').');
        }
    }
});

// ---- lifecycle --------------------------------------------------------------------------------------------------------

setInterval(() => {
    for(const name of Array.from(live.keys())) snapshot(name);
    saveAll();
}, config.saveIntervalMs);

vimp.on('playerJoin', (player) => {
    vimp.emit('property:query', player.name);
    announce(player.name);
});

vimp.on('playerLeave', (player) => {
    snapshot(player.name, player);
    despawn(player.name);
    busy.delete(player.name);
    context.delete(player.name);
    saveOne(player.name);
});

vimp.on('resourceStart', (name) => {
    if(name !== vimp.resource.name) return;
    for(const player of vimp.players()) vimp.emit('property:query', player.name);
});

vimp.on('resourceStop', (name) => {
    if(name !== vimp.resource.name) return;
    for(const key of Array.from(live.keys())) snapshot(key);
    for(const key of Array.from(live.keys())) despawn(key);
    saveAll();
});
