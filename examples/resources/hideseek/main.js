// Hide and Seek. Phases: waiting -> lobby -> hiding -> round -> results -> waiting.
const DEFAULTS = {
    seekerSpawn: [-2406.41, -5684.52, 3.02],
    hideSpawns: [[-2360, -5640, 3.02], [-2450, -5640, 3.02], [-2360, -5730, 3.02], [-2450, -5730, 3.02]],
    minPlayers: 2,
    lobbyMs: 10000,
    headStartMs: 20000,
    roundMs: 180000,
    resultsMs: 8000,
    foundRadius: 3,
    hitFinds: true,
    seekerWeapon: '',
    hintEveryMs: 30000,
    hintWhenLeftMs: 60000,
    reward: { winner: [300, 60], find: [50, 10] }
};
// Balance numbers can be changed live in tunables.json as hideseek.<key> (numbers and booleans) and hideseek.reward.<name>
// ([money, xp]); config.json and the defaults above are the fallback. Values are read where they are used.
const base = Object.assign({}, DEFAULTS, vimp.getConfig() || {});
const tuned = (key) => vimp.tunables.get('hideseek.' + key);
let phaseMs = 0; // length the current phase started with
const FLOORS = { minPlayers: 1 };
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

let phase = 'waiting';
let left = 0; // ms left in lobby / hiding / round / results
let hintIn = 0;
let lastFound = null; // name of the last hider who was found
const roles = new Map(); // id -> 'seeker' | 'hider'
const names = new Map(); // id -> name, for players that left
const turns = new Map(); // player name -> how often they were the first seeker
const hudCache = new Map();

const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0));
const toastAll = (text, ms, color) => {
    for(const player of vimp.players()) player.ui.toast(text, ms, color);
};
const reward = (name, pair) => {
    if(Array.isArray(pair)) vimp.emit('economy:add', name, pair[0], pair[1]);
};
const winsOf = () => vimp.storage.get('wins') || {};
const addWin = (name) => {
    const wins = winsOf();
    wins[name] = (wins[name] || 0) + 1;
    vimp.storage.set('wins', wins);
};
const idsWith = (role) => [...roles.entries()].filter((entry) => entry[1] === role).map((entry) => entry[0]);
const present = (id) => vimp.getPlayer(id);

const pickSeeker = (players) => {
    // rotate: only players with the fewest turns can be picked, then random
    const fewest = Math.min(...players.map((player) => turns.get(player.name) || 0));
    const pool = players.filter((player) => (turns.get(player.name) || 0) === fewest);
    return pool[Math.floor(Math.random() * pool.length)];
};

const blind = (player, on) => {
    if(on){
        player.ui.set('hs.blind', { k: 'rect', x: 0, y: 0, w: 1, h: 1, color: '000000ff' });
        player.ui.set('hs.blindtext', { k: 'text', x: 0.5, y: 0.45, text: 'You are the seeker. Hiders are getting away...', size: 0.03, align: 'c' });
    }else{
        player.ui.remove('hs.blind');
        player.ui.remove('hs.blindtext');
    }
};

const makeSeeker = (player, announce) => {
    roles.set(player.id, 'seeker');
    if(cfg.seekerWeapon){
        player.removeWeapons();
        player.giveWeapon(cfg.seekerWeapon, 50);
    }
    if(announce) player.ui.toast('You are a seeker now. Find the rest!', 4000, 'f87171ff');
};

const setPhase = (next, ms) => {
    phase = next;
    left = ms;
    phaseMs = ms;
};

// A running phase picks up a changed length: the time left moves by the difference.
const PHASE_KEY = { lobby: 'lobbyMs', hiding: 'headStartMs', round: 'roundMs', results: 'resultsMs' };
vimp.on('tunablesChanged', (keys) => {
    const key = PHASE_KEY[phase];
    if(key === undefined || !keys.includes('hideseek.' + key)) return;
    left = Math.max(0, left + cfg[key] - phaseMs);
    phaseMs = cfg[key];
});

const startHiding = () => {
    roles.clear();
    names.clear();
    lastFound = null;
    const players = vimp.players();
    const seeker = pickSeeker(players);
    turns.set(seeker.name, (turns.get(seeker.name) || 0) + 1);
    let slot = 0;
    for(const player of players){
        names.set(player.id, player.name);
        if(player.id === seeker.id){
            makeSeeker(player, false);
            const at = cfg.seekerSpawn;
            player.teleport(at[0], at[1], at[2]);
            player.freeze(true);
            blind(player, true);
            player.ui.toast('You seek. Frozen for ' + secs(cfg.headStartMs) + 's', 4000, 'f87171ff');
        }else{
            roles.set(player.id, 'hider');
            const at = cfg.hideSpawns[slot++ % cfg.hideSpawns.length];
            player.teleport(at[0], at[1], at[2]);
            player.ui.toast(seeker.name + ' seeks. Hide! You have ' + secs(cfg.headStartMs) + 's', 4000, '4ade80ff');
        }
    }
    setPhase('hiding', cfg.headStartMs);
};

const startRound = () => {
    for(const id of idsWith('seeker')){
        const player = present(id);
        if(player !== undefined){
            player.freeze(false);
            blind(player, false);
        }
    }
    toastAll('The seeker is loose!', 2500, 'f87171ff');
    hintIn = cfg.hintEveryMs;
    setPhase('round', cfg.roundMs);
};

const finish = (winners, why) => {
    for(const player of vimp.players()){
        if(roles.get(player.id) === 'seeker'){
            player.freeze(false);
            blind(player, false);
        }
    }
    if(winners.length > 0){
        toastAll(winners.join(', ') + ' wins! ' + why, 6000, 'ffd24dff');
        vimp.broadcast('[Hide and Seek] ' + winners.join(', ') + ' wins (' + why + ')');
        for(const name of winners){
            addWin(name);
            reward(name, cfg.reward && cfg.reward.winner);
        }
    }else{
        toastAll('Round over: ' + why, 5000);
    }
    setPhase('results', cfg.resultsMs);
};

const found = (hider, seeker) => {
    if(roles.get(hider.id) !== 'hider') return;
    makeSeeker(hider, true);
    lastFound = hider.name;
    toastAll(hider.name + ' was found' + (seeker ? ' by ' + seeker.name : ''), 2500, 'f87171ff');
    if(seeker) reward(seeker.name, cfg.reward && cfg.reward.find);
    if(idsWith('hider').length === 0) finish([lastFound], 'last hider found, held out longest');
};

const nearest = (seeker, hiders) => {
    let best = Infinity;
    for(const hider of hiders){
        if(hider.position === null || seeker.position === null) continue;
        best = Math.min(best, dist(seeker.position, hider.position));
    }
    return best;
};

const judge = (dt) => {
    // players that left
    for(const id of [...roles.keys()]){
        if(present(id) !== undefined) continue;
        const role = roles.get(id);
        roles.delete(id);
        if(role === 'hider') lastFound = names.get(id) || lastFound;
    }
    const hiders = idsWith('hider').map(present).filter((player) => player !== undefined);
    const seekers = idsWith('seeker').map(present).filter((player) => player !== undefined);
    if(hiders.length === 0){
        finish(lastFound === null ? [] : [lastFound], 'all hiders gone');
        return;
    }
    if(seekers.length === 0){
        // the seeker left: a random hider takes over
        const next = hiders[Math.floor(Math.random() * hiders.length)];
        makeSeeker(next, true);
        return;
    }
    for(const hider of hiders){
        if(hider.position === null || hider.dead) continue;
        for(const seeker of seekers){
            if(seeker.position !== null && dist(seeker.position, hider.position) <= cfg.foundRadius){
                found(hider, seeker);
                break;
            }
        }
        if(phase !== 'round') return;
    }
    left -= dt;
    if(left <= 0){
        const survivors = idsWith('hider').map(present).filter((player) => player !== undefined).map((player) => player.name);
        finish(survivors, 'time is up');
        return;
    }
    if(left <= cfg.hintWhenLeftMs){
        hintIn -= dt;
        if(hintIn <= 0){
            hintIn = cfg.hintEveryMs;
            const remaining = idsWith('hider').map(present).filter((player) => player !== undefined);
            for(const seeker of idsWith('seeker').map(present)){
                if(seeker === undefined) continue;
                const meters = nearest(seeker, remaining);
                if(meters !== Infinity) seeker.ui.toast('Hint: nearest hider is ' + Math.round(meters) + ' m away', 4000, 'fbbf24ff');
            }
        }
    }
};

const statusText = () => {
    const count = vimp.players().length;
    if(phase === 'waiting') return count < cfg.minPlayers ? 'Waiting for players ' + count + '/' + cfg.minPlayers : 'Get ready';
    if(phase === 'lobby') return 'Hide and Seek starts in ' + secs(left);
    if(phase === 'hiding') return 'Hide! Seeker released in ' + secs(left);
    if(phase === 'round') return 'Hiders: ' + idsWith('hider').length + '   ' + secs(left) + 's';
    return 'Round over';
};

const drawHud = () => {
    const status = statusText();
    for(const player of vimp.players()){
        const role = roles.get(player.id);
        const key = status + '#' + (role || '');
        if(hudCache.get(player.id) === key) continue;
        hudCache.set(player.id, key);
        player.ui.set('hs.back', { k: 'rect', x: 0.3, y: 0.01, w: 0.4, h: 0.04, color: '000000a0' });
        player.ui.set('hs.status', { k: 'text', x: 0.5, y: 0.018, text: status, size: 0.02, align: 'c' });
        player.ui.set('hs.role', { k: 'text', x: 0.02, y: 0.9, text: role === undefined ? '' : 'You are a ' + role.toUpperCase(), size: 0.025, color: role === 'seeker' ? 'f87171ff' : '4ade80ff' });
    }
    for(const id of [...hudCache.keys()]) if(present(id) === undefined) hudCache.delete(id);
};

vimp.on('tick', (dt) => {
    const count = vimp.players().length;
    if(phase === 'waiting'){
        if(count >= cfg.minPlayers) setPhase('lobby', cfg.lobbyMs);
    }else if(phase === 'lobby'){
        if(count < cfg.minPlayers) setPhase('waiting', 0);
        else{
            left -= dt;
            if(left <= 0) startHiding();
        }
    }else if(phase === 'hiding'){
        if(count < cfg.minPlayers){
            for(const player of vimp.players()){
                player.freeze(false);
                blind(player, false);
            }
            roles.clear();
            toastAll('Not enough players, round cancelled', 3000, 'f87171ff');
            setPhase('waiting', 0);
        }else{
            left -= dt;
            if(left <= 0) startRound();
        }
    }else if(phase === 'round'){
        judge(dt);
    }else{
        left -= dt;
        if(left <= 0){
            roles.clear();
            setPhase('waiting', 0);
        }
    }
    drawHud();
});

vimp.on('playerHit', (attacker, victim) => {
    if(!cfg.hitFinds || phase !== 'round' || attacker === null) return;
    if(roles.get(attacker.id) === 'seeker' && roles.get(victim.id) === 'hider') found(victim, attacker);
});

vimp.on('playerJoin', (player) => {
    if(vimp.players().length < cfg.minPlayers) player.message('Hide and Seek needs at least ' + cfg.minPlayers + ' players. Waiting for others, the round starts by itself.');
    else player.message('Hide and Seek: the next round starts soon. The seeker rotates every round.');
});

vimp.on('playerLeave', (player) => {
    hudCache.delete(player.id);
    names.set(player.id, player.name);
});

vimp.registerCommand('hs', (player) => {
    const wins = winsOf();
    const role = roles.get(player.id);
    player.message('Hide and Seek: ' + statusText() + (role ? ', you are a ' + role : '') + '. Your wins: ' + (wins[player.name] || 0));
}, { help: 'hide and seek status and your wins' });
