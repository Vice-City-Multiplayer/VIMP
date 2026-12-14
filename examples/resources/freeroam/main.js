// Free roam: no rounds, players pick a job from /job. Jobs: taxi, delivery, mechanic.
const DEFAULTS = {
    maxSpeed: 80,
    taxi: {
        pickups: [[-2406, -5684, 3.02], [-2300, -5600, 3.02]],
        dropoffs: [[-2150, -5650, 3.02], [-2350, -5850, 3.02]],
        pickupRadius: 7, dropRadius: 9, minTripMeters: 150, base: 40, perMeter: 0.4, maxPay: 600, xp: 6,
        cooldownMs: 8000, timeoutMs: 300000, passengerModel: ''
    },
    delivery: {
        pickups: [[-2380, -5700, 3.02]],
        dropoffs: [[-2200, -5760, 3.02], [-2420, -5420, 3.02]],
        pickupRadius: 5, dropRadius: 7, minTripMeters: 200, base: 60, perMeter: 0.5, maxPay: 800, xp: 8,
        cooldownMs: 10000, timeoutMs: 420000
    },
    mechanic: { fee: 150, xp: 5, maxDistance: 15, requestTtlMs: 90000, requestCooldownMs: 30000, pairCooldownMs: 120000, cooldownMs: 5000 }
};
const loaded = vimp.getConfig() || {};
// Every number of a job (pay, xp, fee, radii, cooldowns) can be changed live in tunables.json as
// freeroam.<job>.<key>, e.g. freeroam.taxi.maxPay; config.json and the defaults above are the fallback.
// The values are read at the moment they are used, so a running job is paid with the current ones.
const tuned = (path, fallback) => {
    const value = vimp.tunables.get('freeroam.' + path);
    return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : fallback;
};
const live = (section, base) => new Proxy(base, {
    get: (target, key) => (typeof key === 'string' && typeof target[key] === 'number' ? tuned(section + '.' + key, target[key]) : target[key])
});
const cfg = {
    taxi: live('taxi', Object.assign({}, DEFAULTS.taxi, loaded.taxi)),
    delivery: live('delivery', Object.assign({}, DEFAULTS.delivery, loaded.delivery)),
    mechanic: live('mechanic', Object.assign({}, DEFAULTS.mechanic, loaded.mechanic))
};
Object.defineProperty(cfg, 'maxSpeed', { get: () => tuned('maxSpeed', loaded.maxSpeed || DEFAULTS.maxSpeed), enumerable: true });
const LABEL = { taxi: 'Taxi', delivery: 'Delivery', mechanic: 'Mechanic' };
const MENU = ['Taxi driver', 'Delivery courier', 'Mechanic (on duty)', 'Quit job', 'My stats'];

let now = 0; // ms, advanced by tick
const active = new Map(); // id -> { kind, stage, target, from, startedAt, stageAt, expiresAt, trip }
const cooldownUntil = new Map(); // id -> now when the next job may be paid / started
const duty = new Set(); // mechanics on duty
const requests = new Map(); // target id -> { at }
const requestCool = new Map(); // target id -> now
const pairCool = new Map(); // 'mech:target' -> now
const hudCache = new Map();

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0));
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const reward = (name, amount, xp) => {
    vimp.emit('economy:add', name, amount, xp);
};
const statsOf = () => vimp.storage.get('stats') || {};
const bump = (name, kind, earned) => {
    const all = statsOf();
    const mine = all[name] || { taxi: 0, delivery: 0, mechanic: 0, earned: 0 };
    mine[kind] = (mine[kind] || 0) + 1;
    mine.earned = (mine.earned || 0) + earned;
    all[name] = mine;
    vimp.storage.set('stats', all);
};
const compass = (from, to) => {
    const angle = (Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI; // 0 north, clockwise
    return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(((angle + 360) % 360) / 45) % 8];
};
const ready = (id) => (cooldownUntil.get(id) || 0) <= now;

const passengerEntity = new Map(); // id -> entity
const clearMarker = (id) => {
    const entity = passengerEntity.get(id);
    if(entity && !entity.destroyed) entity.destroy();
    passengerEntity.delete(id);
};

const chooseStop = (list, from, minMeters) => {
    const far = list.filter((point) => dist2(point, from) >= minMeters);
    return pick(far.length > 0 ? far : list);
};

const startRoute = (player, kind) => {
    const job = cfg[kind];
    if(!ready(player.id)){
        player.message('Cooldown: wait ' + Math.ceil(((cooldownUntil.get(player.id) || 0) - now) / 1000) + 's before the next job.');
        return;
    }
    if(kind === 'taxi' && player.vehicle === null){
        player.message('Get into a vehicle first, then start the taxi job.');
        return;
    }
    if(player.position === null) return;
    duty.delete(player.id);
    const target = pick(job.pickups);
    active.set(player.id, { kind, stage: 'pickup', target, from: player.position.slice(), startedAt: now, stageAt: now, expiresAt: now + job.timeoutMs, trip: null });
    clearMarker(player.id);
    if(kind === 'taxi' && job.passengerModel){
        try{
            passengerEntity.set(player.id, vimp.createPed(job.passengerModel, target, 0, { fixed: true }));
        }catch(error){
            console.warn('passenger entity unavailable: ' + error);
        }
    }
    player.ui.toast(kind === 'taxi' ? 'Taxi: a passenger is waiting' : 'Delivery: pick up the package', 3500, 'fbbf24ff');
};

const quit = (player, silent) => {
    const had = active.delete(player.id) || duty.delete(player.id);
    clearMarker(player.id);
    player.ui.remove('fr.job');
    hudCache.delete(player.id);
    if(!silent) player.message(had ? 'You quit your job.' : 'You do not have a job.');
};

const toggleMechanic = (player) => {
    if(duty.has(player.id)){
        duty.delete(player.id);
        player.message('You are off duty.');
        return;
    }
    active.delete(player.id);
    clearMarker(player.id);
    duty.add(player.id);
    player.message('Mechanic on duty. Use /fix <player> near a player who asked with /repair.');
    player.ui.toast('On duty as mechanic', 3000, '4ade80ff');
};

const choose = (player, kind) => {
    if(kind === 'quit') quit(player, false);
    else if(kind === 'mechanic') toggleMechanic(player);
    else if(kind === 'taxi' || kind === 'delivery') startRoute(player, kind);
    else if(kind === 'stats') showStats(player);
    else player.message('Usage: /job [taxi|delivery|mechanic|quit|stats]');
};

const showStats = (player) => {
    const mine = statsOf()[player.name] || { taxi: 0, delivery: 0, mechanic: 0, earned: 0 };
    player.message('Jobs done: taxi ' + mine.taxi + ', delivery ' + mine.delivery + ', mechanic ' + mine.mechanic + ', earned ' + mine.earned);
};

const complete = (player, run) => {
    const job = cfg[run.kind];
    const meters = dist2(run.trip.from, run.trip.to);
    const minMs = (meters / cfg.maxSpeed) * 1000; // anti teleport: faster than maxSpeed m/s is not paid
    const took = now - run.stageAt;
    active.delete(player.id);
    clearMarker(player.id);
    player.ui.remove('fr.job');
    hudCache.delete(player.id);
    cooldownUntil.set(player.id, now + job.cooldownMs);
    if(took < minMs){
        player.message('That trip was too fast to be real, no payment.');
        return;
    }
    const pay = Math.min(job.maxPay, Math.round(job.base + meters * job.perMeter));
    reward(player.name, pay, job.xp);
    bump(player.name, run.kind, pay);
    player.ui.toast(LABEL[run.kind] + ' done: $' + pay + ' for ' + Math.round(meters) + ' m', 4000, '4ade80ff');
};

const markerText = (player, run) => {
    if(player.position === null) return '';
    const meters = Math.round(dist2(player.position, run.target) / 5) * 5;
    const step = run.kind === 'taxi' ? (run.stage === 'pickup' ? 'Pick up passenger' : 'Drop off passenger') : (run.stage === 'pickup' ? 'Collect package' : 'Deliver package');
    return step + ': ' + meters + ' m ' + compass(player.position, run.target);
};

const radiusOf = (job, stage) => (stage === 'pickup' ? job.pickupRadius : job.dropRadius);

const progress = (player, run) => {
    const job = cfg[run.kind];
    if(now > run.expiresAt){
        active.delete(player.id);
        clearMarker(player.id);
        player.ui.remove('fr.job');
        player.message('The ' + LABEL[run.kind].toLowerCase() + ' job timed out.');
        return;
    }
    if(player.position === null || player.dead) return;
    if(dist(player.position, run.target) > radiusOf(job, run.stage)) return;
    if(run.kind === 'taxi' && player.vehicle === null) return;
    if(run.stage === 'pickup'){
        const to = chooseStop(job.dropoffs, run.target, job.minTripMeters);
        run.trip = { from: run.target, to };
        run.stage = 'drop';
        run.target = to;
        run.stageAt = now;
        clearMarker(player.id);
        player.ui.toast(run.kind === 'taxi' ? 'Passenger on board' : 'Package collected', 3000, 'fbbf24ff');
    }else{
        complete(player, run);
    }
};

const damaged = (vehicle) => {
    if(vehicle.bodyHealth === null && vehicle.engineHealth === null) return true; // client did not report: cannot tell
    return (vehicle.bodyHealth !== null && vehicle.bodyHealth < 950) || (vehicle.engineHealth !== null && vehicle.engineHealth < 950)
        || vehicle.burstTyres > 0 || vehicle.brokenDoors > 0 || vehicle.brokenWindows > 0;
};

vimp.on('tick', (dt) => {
    now += dt;
    const ids = new Set();
    for(const player of vimp.players()){
        ids.add(player.id);
        const run = active.get(player.id);
        if(run !== undefined){
            progress(player, run);
            const live = active.get(player.id);
            if(live !== undefined){
                const text = markerText(player, live);
                if(hudCache.get(player.id) !== text){
                    hudCache.set(player.id, text);
                    player.ui.set('fr.job', { k: 'text', x: 0.5, y: 0.93, text, size: 0.022, align: 'c', color: 'fbbf24ff' });
                }
            }
        }
    }
    for(const id of [...active.keys()]) if(!ids.has(id)){
        active.delete(id);
        clearMarker(id);
    }
    for(const id of [...requests.keys()]){
        if(!ids.has(id) || now - requests.get(id).at > cfg.mechanic.requestTtlMs) requests.delete(id);
    }
    for(const id of [...duty]) if(!ids.has(id)) duty.delete(id);
    for(const id of [...hudCache.keys()]) if(!ids.has(id)) hudCache.delete(id);
});

vimp.registerCommand('job', (player, args) => {
    if(args.length === 0){
        player.ui.menu('job', 'Jobs', MENU);
        return;
    }
    choose(player, String(args[0]).toLowerCase());
}, { help: 'job menu: /job [taxi|delivery|mechanic|quit|stats]' });

vimp.on('playerUiEvent', (player, id, item) => {
    if(id !== 'job' || item === null) return;
    choose(player, ['taxi', 'delivery', 'mechanic', 'quit', 'stats'][item]);
});

vimp.registerCommand('repair', (player) => {
    if(player.vehicle === null){
        player.message('You must be in a vehicle to ask for a mechanic.');
        return;
    }
    if((requestCool.get(player.id) || 0) > now){
        player.message('You asked recently, please wait a moment.');
        return;
    }
    const mechanics = [...duty].map((id) => vimp.getPlayer(id)).filter((mechanic) => mechanic !== undefined && mechanic.id !== player.id);
    if(mechanics.length === 0){
        player.message('No mechanic is on duty right now.');
        return;
    }
    requestCool.set(player.id, now + cfg.mechanic.requestCooldownMs);
    requests.set(player.id, { at: now });
    for(const mechanic of mechanics) mechanic.ui.toast(player.name + ' needs a mechanic. Use /fix ' + player.name, 5000, 'fbbf24ff');
    player.message('Mechanics were notified.');
}, { help: 'ask the mechanics on duty to repair your vehicle' });

vimp.registerCommand('fix', (player, args) => {
    if(!duty.has(player.id)){
        player.message('You are not on duty. Use /job mechanic.');
        return;
    }
    if(!ready(player.id)){
        player.message('Cooldown, wait a few seconds.');
        return;
    }
    const target = args.length > 0 ? vimp.getPlayer(String(args[0])) : [...requests.keys()].map((id) => vimp.getPlayer(id)).find((other) => other !== undefined);
    if(target === undefined || target.id === player.id){
        player.message('Usage: /fix <player> (a player who asked with /repair, not yourself)');
        return;
    }
    if(!requests.has(target.id)){
        player.message(target.name + ' did not ask for a mechanic.');
        return;
    }
    if(player.position === null || target.position === null || dist(player.position, target.position) > cfg.mechanic.maxDistance){
        player.message('Get closer to ' + target.name + ' (within ' + cfg.mechanic.maxDistance + ' m).');
        return;
    }
    if(target.vehicle === null){
        player.message(target.name + ' is not in a vehicle.');
        return;
    }
    const pair = player.id + ':' + target.id;
    if((pairCool.get(pair) || 0) > now){
        player.message('You repaired this player recently.');
        return;
    }
    const needs = damaged(target.vehicle);
    requests.delete(target.id);
    target.vehicleSet({ fix: true });
    target.ui.toast(player.name + ' repaired your vehicle', 3500, '4ade80ff');
    cooldownUntil.set(player.id, now + cfg.mechanic.cooldownMs);
    pairCool.set(pair, now + cfg.mechanic.pairCooldownMs);
    if(!needs){
        player.message('The vehicle was fine, no payment.');
        return;
    }
    reward(player.name, cfg.mechanic.fee, cfg.mechanic.xp);
    bump(player.name, 'mechanic', cfg.mechanic.fee);
    player.ui.toast('Repair done: $' + cfg.mechanic.fee, 3500, '4ade80ff');
}, { help: 'mechanic: repair the vehicle of a player who used /repair' });

vimp.on('playerJoin', (player) => {
    player.message('Free roam: type /job to pick a job (taxi, delivery, mechanic). Players with a damaged car can use /repair. Nobody else is needed, jobs work solo.');
});

vimp.on('playerLeave', (player) => {
    active.delete(player.id);
    duty.delete(player.id);
    requests.delete(player.id);
    clearMarker(player.id);
    hudCache.delete(player.id);
});
