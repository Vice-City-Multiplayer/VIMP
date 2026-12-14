// Capture the Flag. Phases: waiting -> lobby -> countdown -> round -> results -> waiting.
const DEFAULTS = {
    teams: [
        { name: 'Red', color: 'ef4444ff', base: [-2480, -5684.5, 3.02] },
        { name: 'Blue', color: '3b82f6ff', base: [-2330, -5684.5, 3.02] }
    ],
    capturesToWin: 3,
    pickupRadius: 4,
    captureRadius: 6,
    spawnSpread: 8,
    flagReturnMs: 30000,
    flagModel: '42a20f83',
    weapon: '1b06d571',
    ammo: 120,
    respawnMs: 4000,
    minPlayers: 2,
    lobbyMs: 10000,
    countdownMs: 5000,
    roundMaxMs: 900000,
    resultsMs: 10000,
    reward: { winner: [400, 80], capture: [100, 20] }
};
// Balance numbers can be changed live in tunables.json as ctf.<key> (numbers and booleans) and ctf.reward.<name>
// ([money, xp]); config.json and the defaults above are the fallback. Values are read where they are used.
const base = Object.assign({}, DEFAULTS, vimp.getConfig() || {});
const tuned = (key) => vimp.tunables.get('ctf.' + key);
let phaseMs = 0; // length the current phase started with
const FLOORS = { minPlayers: 1, capturesToWin: 1 };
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
const teams = cfg.teams;

let phase = 'waiting';
let left = 0;
let elapsed = 0;
const teamOf = new Map(); // player id -> team index
const lastPos = new Map(); // player id -> last known position
const hudCache = new Map();
const scores = [0, 0];
// flag state per team: home | carried | dropped
const flags = teams.map((team) => ({ state: 'home', carrier: null, pos: team.base.slice(), dropMs: 0, entity: null }));

const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], (a[2] || 0) - (b[2] || 0));
const toastAll = (text, ms, color) => {
    for(const player of vimp.players()) player.ui.toast(text, ms, color);
};
const reward = (name, pair) => {
    if(Array.isArray(pair)) vimp.emit('economy:add', name, pair[0], pair[1]);
};
const stats = () => vimp.storage.get('stats') || { wins: {}, captures: {} };
const bump = (kind, name) => {
    const data = stats();
    data[kind][name] = (data[kind][name] || 0) + 1;
    vimp.storage.set('stats', data);
};

// Team assignment: the smaller team, ties go to the one with the lower score then a random pick.
const sizes = () => {
    const sizes = [0, 0];
    for(const index of teamOf.values()) sizes[index]++;
    return sizes;
};
const assign = (player) => {
    const size = sizes();
    let index;
    if(size[0] !== size[1]) index = size[0] < size[1] ? 0 : 1;
    else if(scores[0] !== scores[1]) index = scores[0] < scores[1] ? 0 : 1;
    else index = Math.random() < 0.5 ? 0 : 1;
    teamOf.set(player.id, index);
    vimp.emit('arena:team', player.name, teams[index].name);
    return index;
};
const rebalance = () => {
    // shuffle the roster and deal it alternately so teams differ by at most one
    const players = vimp.players().slice();
    for(let i = players.length - 1; i > 0; i--){
        const j = Math.floor(Math.random() * (i + 1));
        [players[i], players[j]] = [players[j], players[i]];
    }
    teamOf.clear();
    const flip = Math.random() < 0.5 ? 1 : 0;
    players.forEach((player, i) => {
        const index = (i + flip) % 2;
        teamOf.set(player.id, index);
        vimp.emit('arena:team', player.name, teams[index].name);
    });
};

const makeEntity = (index) => {
    try{
        const flag = flags[index];
        if(flag.entity === null) flag.entity = vimp.createObject(cfg.flagModel, flag.pos, 0, { fixed: true });
    }catch(error){
        console.warn('flag entity unavailable: ' + error);
    }
};
const moveEntity = (index) => {
    const entity = flags[index].entity;
    if(entity && !entity.destroyed) entity.setPosition(flags[index].pos[0], flags[index].pos[1], flags[index].pos[2]);
};

const sendHome = (index, why) => {
    const flag = flags[index];
    flag.state = 'home';
    flag.carrier = null;
    flag.pos = teams[index].base.slice();
    flag.dropMs = 0;
    moveEntity(index);
    if(why) toastAll(teams[index].name + ' flag ' + why, 2500, teams[index].color);
};
const dropFlag = (index, at) => {
    const flag = flags[index];
    const name = flag.carrier === null ? null : (vimp.getPlayer(flag.carrier) || { name: 'Someone' }).name;
    flag.state = 'dropped';
    flag.carrier = null;
    flag.pos = at.slice();
    flag.dropMs = 0;
    moveEntity(index);
    toastAll((name || 'Someone') + ' dropped the ' + teams[index].name + ' flag', 2500, teams[index].color);
};
const carrying = (id) => flags.findIndex((flag) => flag.carrier === id);

const spawnAt = (player, index) => {
    const base = teams[index].base;
    const angle = Math.random() * Math.PI * 2;
    const spread = Math.random() * cfg.spawnSpread;
    return [base[0] + Math.cos(angle) * spread, base[1] + Math.sin(angle) * spread, base[2]];
};
const arm = (player) => {
    player.removeWeapons();
    player.giveWeapon(cfg.weapon, cfg.ammo);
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
    if(key === undefined || !keys.includes('ctf.' + key)) return;
    left = Math.max(0, left + cfg[key] - phaseMs);
    phaseMs = cfg[key];
});

const resetFlags = () => {
    for(let i = 0; i < flags.length; i++) sendHome(i, null);
};

const startCountdown = () => {
    scores[0] = 0;
    scores[1] = 0;
    elapsed = 0;
    rebalance();
    resetFlags();
    for(let i = 0; i < teams.length; i++) makeEntity(i);
    for(const player of vimp.players()){
        const index = teamOf.get(player.id);
        const at = spawnAt(player, index);
        player.teleport(at[0], at[1], at[2]);
        arm(player);
        player.freeze(true);
        player.ui.toast('You are on team ' + teams[index].name + '. Steal the enemy flag!', 4000, teams[index].color);
    }
    setPhase('countdown', cfg.countdownMs);
};

const startRound = () => {
    for(const player of vimp.players()) player.freeze(false);
    toastAll('GO! First to ' + cfg.capturesToWin + ' captures', 2000, '4ade80ff');
    setPhase('round', cfg.roundMaxMs);
};

const finish = (winner) => {
    if(winner === null){
        toastAll('Draw, no team wins', 6000);
    }else{
        toastAll('Team ' + teams[winner].name + ' wins ' + scores[winner] + '-' + scores[1 - winner] + '!', 6000, teams[winner].color);
        vimp.broadcast('[CTF] Team ' + teams[winner].name + ' wins ' + scores[winner] + '-' + scores[1 - winner]);
        for(const player of vimp.players()){
            if(teamOf.get(player.id) !== winner) continue;
            bump('wins', player.name);
            reward(player.name, cfg.reward && cfg.reward.winner);
        }
    }
    resetFlags();
    setPhase('results', cfg.resultsMs);
};

const capture = (player, enemyIndex, ownIndex) => {
    scores[ownIndex]++;
    bump('captures', player.name);
    reward(player.name, cfg.reward && cfg.reward.capture);
    toastAll(player.name + ' captured the ' + teams[enemyIndex].name + ' flag! ' + scores[0] + ' - ' + scores[1], 3000, teams[ownIndex].color);
    sendHome(enemyIndex, null);
    if(scores[ownIndex] >= cfg.capturesToWin) finish(ownIndex);
};

const judge = (dt) => {
    elapsed += dt;
    const here = new Set();
    for(const player of vimp.players()){
        here.add(player.id);
        const index = teamOf.get(player.id);
        if(index === undefined || player.position === null) continue;
        if(player.dead){
            const held = carrying(player.id);
            if(held >= 0) dropFlag(held, lastPos.get(player.id) || player.position);
            continue;
        }
        lastPos.set(player.id, player.position);
        const enemy = 1 - index;
        // flag actions of this player
        const own = flags[index];
        const target = flags[enemy];
        if(target.state !== 'carried' && carrying(player.id) < 0 && dist(player.position, target.pos) <= cfg.pickupRadius){
            target.state = 'carried';
            target.carrier = player.id;
            toastAll(player.name + ' took the ' + teams[enemy].name + ' flag!', 2500, teams[enemy].color);
        }
        if(own.state === 'dropped' && dist(player.position, own.pos) <= cfg.pickupRadius) sendHome(index, 'was returned by ' + player.name);
        if(target.carrier === player.id && own.state === 'home' && dist(player.position, teams[index].base) <= cfg.captureRadius){
            capture(player, enemy, index);
            if(phase !== 'round') return;
        }else if(target.carrier === player.id){
            target.pos = player.position.slice();
        }
    }
    // carriers who vanished (left the server)
    for(let i = 0; i < flags.length; i++){
        const flag = flags[i];
        if(flag.state === 'carried' && !here.has(flag.carrier)) dropFlag(i, lastPos.get(flag.carrier) || flag.pos);
        else if(flag.state === 'dropped'){
            flag.dropMs += dt;
            if(flag.dropMs >= cfg.flagReturnMs) sendHome(i, 'returned after a timeout');
        }
        if(flag.state === 'carried') moveEntity(i);
    }
    if(elapsed >= cfg.roundMaxMs) finish(scores[0] === scores[1] ? null : (scores[0] > scores[1] ? 0 : 1));
};

const flagText = (index) => {
    const flag = flags[index];
    const name = teams[index].name;
    if(flag.state === 'home') return name + ' flag: at base';
    if(flag.state === 'carried'){
        const carrier = vimp.getPlayer(flag.carrier);
        return name + ' flag: ' + (carrier ? carrier.name : '?');
    }
    return name + ' flag: dropped ' + secs(cfg.flagReturnMs - flag.dropMs) + 's';
};

const statusText = () => {
    const count = vimp.players().length;
    if(phase === 'waiting') return count < cfg.minPlayers ? 'Waiting for players ' + count + '/' + cfg.minPlayers : 'Get ready';
    if(phase === 'lobby') return 'CTF starts in ' + secs(left);
    if(phase === 'countdown') return 'GO in ' + secs(left);
    if(phase === 'round') return teams[0].name + ' ' + scores[0] + ' - ' + scores[1] + ' ' + teams[1].name;
    return 'Round over';
};

const hint = (player) => {
    const index = teamOf.get(player.id);
    if(index === undefined || phase !== 'round' || player.position === null) return '';
    if(carrying(player.id) >= 0) return flags[index].state === 'home' ? 'Bring the flag to your base!' : 'Recover your flag first!';
    const target = flags[1 - index];
    return 'Enemy flag ' + Math.round(dist(player.position, target.pos)) + ' m';
};

const drawHud = () => {
    const status = statusText();
    const active = phase === 'round' || phase === 'countdown';
    const f0 = active ? flagText(0) : '';
    const f1 = active ? flagText(1) : '';
    for(const player of vimp.players()){
        const index = teamOf.get(player.id);
        const key = [status, f0, f1, index, hint(player)].join('#');
        if(hudCache.get(player.id) === key) continue;
        hudCache.set(player.id, key);
        player.ui.set('ctf.back', { k: 'rect', x: 0.3, y: 0.01, w: 0.4, h: 0.04, color: '000000a0' });
        player.ui.set('ctf.status', { k: 'text', x: 0.5, y: 0.018, text: status, size: 0.02, align: 'c' });
        player.ui.set('ctf.f0', { k: 'text', x: 0.02, y: 0.3, text: f0, size: 0.018, color: teams[0].color });
        player.ui.set('ctf.f1', { k: 'text', x: 0.02, y: 0.33, text: f1, size: 0.018, color: teams[1].color });
        player.ui.set('ctf.you', { k: 'text', x: 0.5, y: 0.9, text: index === undefined ? '' : 'Team ' + teams[index].name + '   ' + hint(player), size: 0.022, align: 'c', color: index === undefined ? 'ffffffff' : teams[index].color });
    }
    for(const id of [...hudCache.keys()]) if(vimp.getPlayer(id) === undefined) hudCache.delete(id);
};

vimp.on('tick', (dt) => {
    const count = vimp.players().length;
    for(const player of vimp.players()) if(!teamOf.has(player.id)) assign(player);
    if(phase === 'waiting'){
        if(count >= cfg.minPlayers) setPhase('lobby', cfg.lobbyMs);
    }else if(phase === 'lobby'){
        if(count < cfg.minPlayers) setPhase('waiting', 0);
        else{
            left -= dt;
            if(left <= 0) startCountdown();
        }
    }else if(phase === 'countdown'){
        if(count < cfg.minPlayers){
            for(const player of vimp.players()) player.freeze(false);
            toastAll('Not enough players, round cancelled', 3000, 'f87171ff');
            setPhase('waiting', 0);
        }else{
            left -= dt;
            if(left <= 0) startRound();
        }
    }else if(phase === 'round'){
        if(count < cfg.minPlayers){
            toastAll('Not enough players, round ended', 3000, 'f87171ff');
            resetFlags();
            setPhase('waiting', 0);
        }else judge(dt);
    }else{
        left -= dt;
        if(left <= 0) setPhase('waiting', 0);
    }
    drawHud();
});

vimp.on('playerJoin', (player) => {
    assign(player);
    if(vimp.players().length < cfg.minPlayers) player.message('Capture the Flag needs at least ' + cfg.minPlayers + ' players. Waiting for others, the round starts by itself.');
    else player.message('Capture the Flag: you are on team ' + teams[teamOf.get(player.id)].name + '.');
    if(phase === 'round' || phase === 'countdown'){
        const index = teamOf.get(player.id);
        const at = spawnAt(player, index);
        player.teleport(at[0], at[1], at[2]);
        arm(player);
    }
});

vimp.on('playerLeave', (player) => {
    const held = carrying(player.id);
    if(held >= 0 && phase === 'round') dropFlag(held, lastPos.get(player.id) || player.position || flags[held].pos);
    teamOf.delete(player.id);
    lastPos.delete(player.id);
    hudCache.delete(player.id);
});

vimp.on('playerDeath', (victim) => {
    const held = carrying(victim.id);
    if(held >= 0) dropFlag(held, victim.position || lastPos.get(victim.id) || flags[held].pos);
    setTimeout(() => {
        if(vimp.getPlayer(victim.id) === undefined) return;
        const index = teamOf.get(victim.id);
        if(index === undefined) return;
        victim.revive(spawnAt(victim, index));
        arm(victim);
    }, cfg.respawnMs);
});

vimp.registerCommand('ctf', (player) => {
    const index = teamOf.get(player.id);
    const data = stats();
    player.message('CTF: ' + statusText() + (index === undefined ? '' : ', you are team ' + teams[index].name) + '. Your captures: ' + (data.captures[player.name] || 0) + ', team wins: ' + (data.wins[player.name] || 0));
}, { help: 'CTF status and your stats' });
