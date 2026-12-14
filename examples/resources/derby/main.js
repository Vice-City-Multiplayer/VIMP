// Destruction Derby. Phases: waiting -> lobby -> countdown -> round -> results -> waiting.
const DEFAULTS = {
    vehicle: '18f25ac7',
    center: [-2406.41, -5684.52, 3.02],
    ringRadius: 45,
    arenaRadius: 90,
    minPlayers: 2,
    lobbyMs: 10000,
    countdownMs: 5000,
    graceMs: 6000,
    outOfVehicleMs: 10000,
    roundMaxMs: 300000,
    resultsMs: 8000,
    reward: { winner: [500, 100], participant: [50, 10] }
};
// Balance numbers can be changed live in tunables.json as derby.<key> (numbers and booleans) and derby.reward.<name>
// ([money, xp]); config.json and the defaults above are the fallback. Values are read where they are used.
const base = Object.assign({}, DEFAULTS, vimp.getConfig() || {});
const tuned = (key) => vimp.tunables.get('derby.' + key);
let phaseMs = 0; // length the current phase started with
const FLOORS = { minPlayers: 1, ringRadius: 1, arenaRadius: 1 };
const isPair = (value) => Array.isArray(value) && value.length === 2 && value.every((part) => typeof part === 'number' && Number.isFinite(part) && part >= 0);
const cfg = new Proxy(base, {
    get: (target, key) => {
        const value = target[key];
        if(typeof key !== 'string') return value;
        if(typeof value === 'number'){
            const live = tuned(key);
            return typeof live === 'number' && Number.isFinite(live) && live >= (FLOORS[key] || 0) ? live : value;
        }
        if(typeof value === 'boolean'){
            const live = tuned(key);
            return typeof live === 'boolean' ? live : value;
        }
        if(key === 'reward' && value !== null && typeof value === 'object'){
            const out = {};
            for(const prize of Object.keys(value)){
                const live = tuned('reward.' + prize);
                out[prize] = isPair(live) ? live : value[prize];
            }
            return out;
        }
        return value;
    }
});
const MAX_LINES = 8;

let phase = 'waiting';
let left = 0; // ms left in the current phase
let elapsed = 0; // ms since the round started
const entrants = new Map(); // id -> { name, alive, outMs, warned }
const hudCache = new Map(); // player id -> last drawn key
let lastLines = 0;

const winsOf = () => vimp.storage.get('wins') || {};
const addWin = (name) => {
    const wins = winsOf();
    wins[name] = (wins[name] || 0) + 1;
    vimp.storage.set('wins', wins);
};
const reward = (name, pair) => {
    if(!Array.isArray(pair)) return;
    vimp.emit('economy:add', name, pair[0], pair[1]);
};
const alive = () => [...entrants.values()].filter((entry) => entry.alive);
const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));
const toastAll = (text, ms, color) => {
    for(const player of vimp.players()) player.ui.toast(text, ms, color);
};

const dist2d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const spawnPoint = (index, total) => {
    const angle = (index / total) * Math.PI * 2;
    const [cx, cy, cz] = cfg.center;
    const x = cx + Math.cos(angle) * cfg.ringRadius;
    const y = cy + Math.sin(angle) * cfg.ringRadius;
    // face the centre; heading 0 is north, clockwise positive
    const heading = (Math.atan2(cx - x, cy - y) * 180) / Math.PI;
    return { p: [x, y, cz + 0.5], heading };
};

const statusText = () => {
    const count = vimp.players().length;
    if(phase === 'waiting') return count < cfg.minPlayers ? 'Waiting for players ' + count + '/' + cfg.minPlayers : 'Get ready';
    if(phase === 'lobby') return 'Derby starts in ' + secs(left);
    if(phase === 'countdown') return 'GO in ' + secs(left);
    if(phase === 'round') return 'Survivors: ' + alive().length + '   ' + secs(cfg.roundMaxMs - elapsed) + 's';
    return 'Round over';
};

const drawHud = () => {
    const lines = phase === 'round' || phase === 'countdown'
        ? alive().slice(0, MAX_LINES).map((entry) => entry.name)
        : [];
    const status = statusText();
    const wins = winsOf();
    const players = vimp.players();
    const board = lines.join('|');
    const sharedKey = status + '#' + board + '#' + lines.length;
    for(const player of players){
        const key = sharedKey + '#' + (wins[player.name] || 0);
        if(hudCache.get(player.id) === key) continue;
        hudCache.set(player.id, key);
        player.ui.set('derby.back', { k: 'rect', x: 0.3, y: 0.01, w: 0.4, h: 0.04, color: '000000a0' });
        player.ui.set('derby.status', { k: 'text', x: 0.5, y: 0.018, text: status, size: 0.02, align: 'c' });
        player.ui.set('derby.you', { k: 'text', x: 0.02, y: 0.9, text: 'Derby wins: ' + (wins[player.name] || 0), size: 0.025, color: 'ffd24dff' });
        for(let i = 0; i < lines.length; i++){
            player.ui.set('derby.l' + i, { k: 'text', x: 0.98, y: 0.3 + i * 0.03, text: lines[i], size: 0.02, align: 'r', color: 'ffffffff' });
        }
        for(let i = lines.length; i < Math.max(lastLines, lines.length); i++) player.ui.remove('derby.l' + i);
    }
    lastLines = lines.length;
    for(const id of [...hudCache.keys()]) if(vimp.getPlayer(id) === undefined) hudCache.delete(id);
};

const setPhase = (next, ms) => {
    phase = next;
    left = ms;
    phaseMs = ms;
};

// A running phase picks up a changed length: the time left moves by the difference.
const PHASE_KEY = { lobby: 'lobbyMs', countdown: 'countdownMs', round: 'roundMaxMs', results: 'resultsMs' };
vimp.on('tunablesChanged', (keys) => {
    const key = PHASE_KEY[phase];
    if(key === undefined || !keys.includes('derby.' + key)) return;
    left = Math.max(0, left + cfg[key] - phaseMs);
    phaseMs = cfg[key];
});

const startCountdown = () => {
    entrants.clear();
    const players = vimp.players();
    players.forEach((player, index) => {
        const spot = spawnPoint(index, players.length);
        entrants.set(player.id, { name: player.name, alive: true, outMs: -cfg.graceMs, warned: false });
        player.freeze(true);
        player.spawnVehicle(cfg.vehicle, spot.p, spot.heading);
        player.ui.toast('Derby! Same car for everyone. Last one standing wins.', 4000);
    });
    elapsed = 0;
    setPhase('countdown', cfg.countdownMs);
};

const startRound = () => {
    for(const id of entrants.keys()){
        const player = vimp.getPlayer(id);
        if(player !== undefined) player.freeze(false);
    }
    toastAll('GO!', 1500, '4ade80ff');
    setPhase('round', cfg.roundMaxMs);
};

const eliminate = (id, why) => {
    const entry = entrants.get(id);
    if(entry === undefined || !entry.alive) return;
    entry.alive = false;
    const player = vimp.getPlayer(id);
    if(player !== undefined) {
        player.ui.toast('You are out: ' + why, 4000, 'f87171ff');
        player.freeze(false);
    }
    toastAll(entry.name + ' is out (' + why + '). ' + alive().length + ' left', 2500);
};

const finish = (winner) => {
    if(winner !== null){
        addWin(winner.name);
        reward(winner.name, cfg.reward && cfg.reward.winner);
        toastAll(winner.name + ' wins the derby!', 6000, 'ffd24dff');
        vimp.broadcast('[Derby] ' + winner.name + ' wins the round');
    }else{
        toastAll('Round over, no winner', 5000);
    }
    for(const entry of entrants.values()){
        if(winner !== null && entry.name === winner.name) continue;
        reward(entry.name, cfg.reward && cfg.reward.participant);
    }
    setPhase('results', cfg.resultsMs);
};

const judge = (dt) => {
    elapsed += dt;
    const center = cfg.center;
    for(const [id, entry] of entrants){
        if(!entry.alive) continue;
        const player = vimp.getPlayer(id);
        if(player === undefined){
            eliminate(id, 'left the server');
            continue;
        }
        if(player.dead){
            eliminate(id, 'died');
            continue;
        }
        const vehicle = player.vehicle;
        if(vehicle !== null){
            entry.outMs = Math.min(entry.outMs, 0);
            entry.warned = false;
            if(vehicle.engineHealth === 0 || vehicle.bodyHealth === 0){
                eliminate(id, 'car destroyed');
                continue;
            }
        }else{
            entry.outMs += dt;
            if(entry.outMs > 0 && !entry.warned){
                entry.warned = true;
                player.ui.toast('Get back in your car! ' + secs(cfg.outOfVehicleMs) + 's', 3000, 'fbbf24ff');
            }
            if(entry.outMs > cfg.outOfVehicleMs){
                eliminate(id, 'left the car');
                continue;
            }
        }
        const at = vehicle !== null ? vehicle.position : player.position;
        if(at !== null && dist2d(at, center) > cfg.arenaRadius) eliminate(id, 'left the arena');
    }
    const survivors = alive();
    if(survivors.length <= 1){
        const last = survivors[0];
        finish(last === undefined ? null : { name: last.name });
    }else if(elapsed >= cfg.roundMaxMs){
        finish(null);
    }
};

const sweepCountdown = () => {
    // players who left during the countdown are dropped; too few left cancels the round
    for(const id of [...entrants.keys()]){
        if(vimp.getPlayer(id) === undefined) entrants.delete(id);
    }
    if(entrants.size < cfg.minPlayers){
        for(const player of vimp.players()) player.freeze(false);
        toastAll('Not enough players, derby cancelled', 3000, 'f87171ff');
        setPhase('waiting', 0);
        return false;
    }
    return true;
};

vimp.on('tick', (dt) => {
    const count = vimp.players().length;
    if(phase === 'waiting'){
        if(count >= cfg.minPlayers) setPhase('lobby', cfg.lobbyMs);
    }else if(phase === 'lobby'){
        if(count < cfg.minPlayers) setPhase('waiting', 0);
        else{
            left -= dt;
            if(left <= 0) startCountdown();
        }
    }else if(phase === 'countdown'){
        if(sweepCountdown()){
            const before = secs(left);
            left -= dt;
            const now = secs(left);
            if(now !== before && now > 0) toastAll(String(now), 900);
            if(left <= 0) startRound();
        }
    }else if(phase === 'round'){
        judge(dt);
    }else if(phase === 'results'){
        left -= dt;
        if(left <= 0){
            for(const player of vimp.players()) player.ui.toast('Next derby soon', 2000);
            setPhase('waiting', 0);
        }
    }
    drawHud();
});

vimp.on('playerJoin', (player) => {
    if(vimp.players().length < cfg.minPlayers){
        player.message('Destruction Derby needs at least ' + cfg.minPlayers + ' players. Waiting for someone to join, the round starts by itself.');
    }else{
        player.message('Destruction Derby: the next round starts soon. Stay in your car and inside the arena.');
    }
});

vimp.on('playerLeave', (player) => {
    hudCache.delete(player.id);
    if(phase === 'round') eliminate(player.id, 'left the server');
    else if(phase === 'countdown') entrants.delete(player.id);
});

vimp.registerCommand('derby', (player) => {
    const wins = winsOf();
    player.message('Derby: ' + statusText() + '. Your wins: ' + (wins[player.name] || 0));
}, { help: 'derby status and your wins' });
