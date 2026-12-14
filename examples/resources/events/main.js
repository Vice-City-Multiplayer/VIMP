// Events: timed server events announced with toasts and paid through the economy resource (economy:add).
//   loot  a marker object appears at a spot; the first player to come within `radius` takes it
//   hunt  a random player is announced as the target; killing them pays out, surviving pays a little
// Other resources may start one at once with vimp.emit('events:start', 'loot' | 'hunt').
const raw = vimp.getConfig() || {};
const GOLD = 'ffd24dff';
const RED = 'f87171ff';
const GREEN = '4ade80ff';

const num = (value, fallback, min, max) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);

// A number or a [min, max] pair.
const range = (value, fallback) => {
    const pair = Array.isArray(value) ? value : [value, value];
    const a = num(pair[0], fallback[0], 0, 1e12);
    const b = num(pair[1], fallback[1], 0, 1e12);
    return a <= b ? [a, b] : [b, a];
};

const between = ([a, b]) => a + Math.floor(Math.random() * (b - a + 1));

// Balance numbers can be changed live in tunables.json (events.loot.<key>, events.hunt.<key>); config.json is the fallback.
const tuned = (key, fallback) => vimp.tunables.get('events.' + key, fallback);

const lootRaw = raw.loot || {};
const huntRaw = raw.hunt || {};
const loot = {
    get enabled(){ return tuned('loot.enabled', lootRaw.enabled) !== false; },
    get minPlayers(){ return Math.floor(num(tuned('loot.minPlayers'), num(lootRaw.minPlayers, 1, 1, 100), 1, 100)); },
    get interval(){ return range(tuned('loot.intervalMs', lootRaw.intervalMs), [300000, 600000]); },
    get lifetimeMs(){ return num(tuned('loot.lifetimeMs'), num(lootRaw.lifetimeMs, 120000, 1000, 3600000), 1000, 3600000); },
    get radius(){ return num(tuned('loot.radius'), num(lootRaw.radius, 3, 0.5, 50), 0.5, 50); },
    model: typeof lootRaw.model === 'string' ? lootRaw.model : '113fd533',
    get money(){ return range(tuned('loot.money', lootRaw.money), [200, 600]); },
    get xp(){ return range(tuned('loot.xp', lootRaw.xp), [10, 30]); },
    scatter: range(lootRaw.scatter, [40, 120]),
    spots: (Array.isArray(lootRaw.spots) ? lootRaw.spots : []).filter((spot) => spot !== null && typeof spot === 'object' && Array.isArray(spot.p) && spot.p.length === 3 && spot.p.every(Number.isFinite))
};
const hunt = {
    get enabled(){ return tuned('hunt.enabled', huntRaw.enabled) !== false; },
    get minPlayers(){ return Math.floor(num(tuned('hunt.minPlayers'), num(huntRaw.minPlayers, 2, 2, 100), 2, 100)); },
    get interval(){ return range(tuned('hunt.intervalMs', huntRaw.intervalMs), [600000, 900000]); },
    get durationMs(){ return num(tuned('hunt.durationMs'), num(huntRaw.durationMs, 180000, 1000, 3600000), 1000, 3600000); },
    get pingMs(){ return num(tuned('hunt.pingMs'), num(huntRaw.pingMs, 30000, 250, 600000), 250, 600000); },
    get killMoney(){ return range(tuned('hunt.killMoney', huntRaw.killMoney), [500, 1000]); },
    get killXp(){ return range(tuned('hunt.killXp', huntRaw.killXp), [50, 100]); },
    get surviveMoney(){ return range(tuned('hunt.surviveMoney', huntRaw.surviveMoney), [100, 200]); },
    get surviveXp(){ return range(tuned('hunt.surviveXp', huntRaw.surviveXp), [20, 40]); }
};

const alive = (player) => player.position !== null && !player.dead;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const byName = (name) => vimp.players().find((player) => player.name === name);

const announce = (text, ms, color) => {
    for(const player of vimp.players()) player.ui.toast(text, ms, color);
};

const pay = (name, money, xp) => vimp.emit('economy:add', name, money, xp);

// ---- loot ---------------------------------------------------------------------------------------------------------

let drop = null;

const placeLoot = () => {
    const players = vimp.players().filter(alive);
    if(players.length < loot.minPlayers) return null;
    if(loot.spots.length > 0){
        const spot = loot.spots[Math.floor(Math.random() * loot.spots.length)];
        return { p: spot.p, hint: typeof spot.hint === 'string' ? spot.hint : String(spot.name || 'a secret place') };
    }
    // No spots configured: scatter it around a random player.
    const near = players[Math.floor(Math.random() * players.length)];
    const angle = Math.random() * Math.PI * 2;
    const far = between(loot.scatter);
    return { p: [near.position[0] + Math.cos(angle) * far, near.position[1] + Math.sin(angle) * far, near.position[2]], hint: 'about ' + far + ' m from ' + near.name };
};

const endLoot = () => {
    if(drop === null) return;
    clearTimeout(drop.timer);
    drop.entity.destroy();
    drop = null;
};

const startLoot = () => {
    if(drop !== null) return false;
    const place = placeLoot();
    if(place === null) return false;
    const entity = vimp.createObject(loot.model, place.p, 0, { fixed: true });
    const money = between(loot.money);
    const xp = between(loot.xp);
    const timer = setTimeout(() => {
        if(drop === null || drop.entity !== entity) return;
        endLoot();
        announce('The loot drop was not claimed', 4000, RED);
    }, loot.lifetimeMs);
    drop = { entity, p: place.p, money, xp, timer };
    announce('Loot drop! Look ' + place.hint + '.', 8000, GOLD);
    vimp.broadcast('A loot drop appeared ' + place.hint + '. First to reach it keeps it!');
    return true;
};

const checkLoot = () => {
    if(drop === null) return;
    let winner = null;
    let best = Infinity;
    for(const player of vimp.players()){
        if(!alive(player)) continue;
        const d = distance(player.position, drop.p);
        if(d <= loot.radius && d < best){
            winner = player;
            best = d;
        }
    }
    if(winner === null) return;
    const { money, xp } = drop;
    endLoot();
    pay(winner.name, money, xp);
    winner.ui.toast('You took the loot: +' + money + ' money, +' + xp + ' xp', 5000, GREEN);
    for(const player of vimp.players()) if(player.id !== winner.id) player.ui.toast(winner.name + ' took the loot drop', 4000, GOLD);
};

// ---- hunt ---------------------------------------------------------------------------------------------------------

let target = null;

const endHunt = () => {
    if(target === null) return;
    clearTimeout(target.endTimer);
    clearInterval(target.pingTimer);
    target = null;
};

const startHunt = () => {
    if(target !== null) return false;
    const players = vimp.players();
    const candidates = players.filter(alive);
    if(players.length < hunt.minPlayers || candidates.length === 0) return false;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    const state = {
        id: chosen.id,
        name: chosen.name,
        killMoney: between(hunt.killMoney),
        killXp: between(hunt.killXp),
        endTimer: setTimeout(() => {
            if(target !== state) return;
            const name = state.name;
            endHunt();
            const who = byName(name);
            if(who === undefined) return;
            const money = between(hunt.surviveMoney);
            const xp = between(hunt.surviveXp);
            pay(name, money, xp);
            who.ui.toast('You survived the hunt: +' + money + ' money, +' + xp + ' xp', 5000, GREEN);
            announce(name + ' survived the hunt', 4000, GOLD);
        }, hunt.durationMs),
        pingTimer: setInterval(() => {
            const who = target === state ? byName(state.name) : undefined;
            if(who === undefined || who.position === null) return;
            const grid = (value) => Math.round(value / 100) * 100;
            announce('Hunt: ' + state.name + ' was last seen around X ' + grid(who.position[0]) + ', Y ' + grid(who.position[1]), 5000, RED);
        }, hunt.pingMs)
    };
    target = state;
    announce('HUNT! Kill ' + chosen.name + ' for ' + state.killMoney + ' money and ' + state.killXp + ' xp', 8000, RED);
    chosen.ui.toast('You are being hunted! Survive ' + Math.round(hunt.durationMs / 1000) + ' s', 8000, RED);
    vimp.broadcast('Hunt started: ' + chosen.name + ' is the target for ' + state.killMoney + ' money.');
    return true;
};

vimp.on('playerDeath', (victim, killer) => {
    if(target === null || victim.id !== target.id) return;
    const { name, killMoney, killXp } = target;
    endHunt();
    if(killer !== null && killer.id !== victim.id){
        pay(killer.name, killMoney, killXp);
        killer.ui.toast('You got ' + name + ': +' + killMoney + ' money, +' + killXp + ' xp', 5000, GREEN);
        announce(killer.name + ' hunted down ' + name, 5000, GOLD);
    }else{
        announce(name + ' escaped the hunt', 4000, GOLD);
    }
});

vimp.on('playerLeave', (player) => {
    if(target !== null && player.id === target.id){
        const name = target.name;
        endHunt();
        announce('The hunt is over: ' + name + ' left', 4000, GOLD);
    }
});

// ---- scheduling ---------------------------------------------------------------------------------------------------

vimp.on('tick', checkLoot);

const KINDS = {
    loot: { settings: loot, start: startLoot },
    hunt: { settings: hunt, start: startHunt }
};

const timers = {};

const schedule = (kind) => {
    const { settings, start } = KINDS[kind];
    clearTimeout(timers[kind]);
    timers[kind] = null;
    if(!settings.enabled) return;
    timers[kind] = setTimeout(() => {
        start();
        schedule(kind);
    }, between(settings.interval));
};

// A changed interval or switch takes effect now, not after the wait that is already running.
vimp.on('tunablesChanged', (keys) => {
    for(const kind of Object.keys(KINDS)){
        if(keys.some((key) => key === 'events.' + kind + '.enabled' || key === 'events.' + kind + '.intervalMs')) schedule(kind);
    }
});

vimp.on('events:start', (kind) => {
    if(typeof kind === 'string' && Object.prototype.hasOwnProperty.call(KINDS, kind)) KINDS[kind].start();
});

schedule('loot');
schedule('hunt');
