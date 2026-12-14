const raw = vimp.getConfig() || {};

const number = (value, fallback, min = 0) => (typeof value === 'number' && Number.isFinite(value) && value >= min ? value : fallback);
const isVector = (value) => Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === 'number' && Number.isFinite(part));
const colorOf = (value, fallback) => (typeof value === 'string' && /^[0-9a-fA-F]{8}$/.test(value) ? value : fallback);
const vectors = (list) => (Array.isArray(list) ? list.filter(isVector) : []);

// Balance numbers can be changed live in tunables.json (arena.<key>, e.g. arena.rewards.kill); config.json is the fallback.
const tuned = (key, fallback) => vimp.tunables.get('arena.' + key, fallback);

const rewards = raw.rewards || {};
const settings = {
    weapon: typeof raw.weapon === 'string' || typeof raw.weapon === 'number' ? raw.weapon : '1b06d571',
    get ammo(){ return number(tuned('ammo'), number(raw.ammo, 200)); },
    get respawnMs(){ return number(tuned('respawnMs'), number(raw.respawnMs, 3000)); },
    get spawnProtectionMs(){ return number(tuned('spawnProtectionMs'), number(raw.spawnProtectionMs, 4000)); },
    get roundEndMs(){ return number(tuned('roundEndMs'), number(raw.roundEndMs, 8000)); },
    hudMs: Math.max(50, number(raw.hudMs, 500)),
    exit: isVector(raw.exit) ? raw.exit : null,
    get kill(){ return number(tuned('rewards.kill'), number(rewards.kill, 150)); },
    get killXp(){ return number(tuned('rewards.killXp'), number(rewards.killXp, 20)); },
    get streakBonus(){ return number(tuned('rewards.streakBonus'), number(rewards.streakBonus, 50)); },
    get win(){ return number(tuned('rewards.win'), number(rewards.win, 1000)); },
    get winXp(){ return number(tuned('rewards.winXp'), number(rewards.winXp, 100)); }
};

const streakNames = new Map();
for(const [count, text] of Object.entries(raw.streaks || {})){
    if(Number.isInteger(Number(count)) && typeof text === 'string') streakNames.set(Number(count), text);
}

const safeZones = (Array.isArray(raw.safeZones) ? raw.safeZones : []).filter((zone) => zone && isVector(zone.pos) && number(zone.radius, 0) > 0);

const dm = raw.deathmatch || {};
const deathmatch = {
    get killsToWin(){ return Math.max(1, Math.floor(number(tuned('killsToWin'), number(dm.killsToWin, 20)))); },
    spawns: vectors(dm.spawns)
};

const tm = raw.teams || {};
const teamSetup = {
    get winScore(){ return Math.max(1, number(tuned('winScore'), number(tm.winScore, 100))); },
    scoreTickMs: Math.max(100, number(tm.scoreTickMs, 1000)),
    get pointsPerTick(){ return number(tuned('pointsPerTick'), number(tm.pointsPerTick, 1)); },
    captureMs: Math.max(100, number(tm.captureMs, 5000)),
    teams: (Array.isArray(tm.teams) ? tm.teams : []).slice(0, 2).map((team, index) => ({
        id: String(team && team.id !== undefined ? team.id : 'team' + index),
        name: String(team && team.name !== undefined ? team.name : 'Team ' + (index + 1)),
        color: colorOf(team && team.color, index === 0 ? 'ef4444ff' : '3b82f6ff'),
        spawns: vectors(team && team.spawns)
    })),
    points: (Array.isArray(tm.points) ? tm.points : []).filter((point) => point && isVector(point.pos) && number(point.radius, 0) > 0).map((point) => ({ name: String(point.name || 'Point'), pos: point.pos, radius: point.radius }))
};

let mode = raw.mode === 'teams' ? 'teams' : 'deathmatch';
if(mode === 'teams' && (teamSetup.teams.length !== 2 || teamSetup.teams.some((team) => team.spawns.length === 0) || teamSetup.points.length === 0)){
    console.error('the teams mode needs two teams with spawns and at least one point; falling back to deathmatch');
    mode = 'deathmatch';
}
if(mode === 'deathmatch' && deathmatch.spawns.length === 0){
    console.error('the deathmatch mode needs at least one spawn');
}

const HUD = ['arena.back', 'arena.board', 'arena.points', 'arena.you'];
const members = new Map();
const stats = vimp.storage.get('stats') || {};
let statsDirty = false;
let statsAcc = 0;
let hudAcc = 0;
let round = null;

const newRound = () => ({
    state: 'playing',
    scores: [0, 0],
    points: teamSetup.points.map(() => ({ owner: -1, capturer: -1, progress: 0 })),
    scoreAcc: 0
});
round = newRound();

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const now = () => Date.now();

const inSafeZone = (position) => position !== null && position !== undefined && safeZones.some((zone) => distance(position, zone.pos) <= zone.radius);
const isProtected = (member) => now() < member.protectedUntil;

const statOf = (name) => {
    if(!Object.prototype.hasOwnProperty.call(stats, name)) stats[name] = { kills: 0, deaths: 0, wins: 0 };
    return stats[name];
};

const flushStats = () => {
    if(!statsDirty) return;
    statsDirty = false;
    const names = Object.keys(stats);
    if(names.length > 200){
        names.sort((a, b) => stats[b].kills - stats[a].kills);
        for(const name of names.slice(200)) delete stats[name];
    }
    vimp.storage.set('stats', stats);
};

const toastAll = (text, ms, color) => {
    for(const id of members.keys()){
        const player = vimp.getPlayer(id);
        if(player !== undefined) player.ui.toast(text, ms, color);
    }
};

const teamOf = (member) => (member.team === null ? null : teamSetup.teams[member.team]);

const emitTeam = (member) => {
    if(mode !== 'teams') return;
    const team = teamOf(member);
    vimp.emit('arena:team', member.name, team === null ? null : team.id);
};

const spawnPoint = (member) => {
    if(mode === 'teams') return pick(teamOf(member).spawns);
    if(deathmatch.spawns.length === 0) return null;
    // Of three random spawns take the one furthest from every other living player.
    const others = vimp.players().filter((player) => player.id !== member.id && members.has(player.id) && !player.dead && player.position !== null);
    let best = null;
    let bestGap = -1;
    for(let i = 0; i < 3; i++){
        const spawn = pick(deathmatch.spawns);
        const gap = others.reduce((low, player) => Math.min(low, distance(spawn, player.position)), Infinity);
        if(gap > bestGap){
            best = spawn;
            bestGap = gap;
        }
    }
    return best;
};

const place = (member, player, revive) => {
    const spawn = spawnPoint(member);
    if(revive) player.revive(spawn === null ? undefined : spawn);
    else if(spawn !== null) player.teleport(spawn[0], spawn[1], spawn[2]);
    player.removeWeapons();
    player.giveWeapon(settings.weapon, settings.ammo);
    player.setHealth(100);
    member.protectedUntil = now() + settings.spawnProtectionMs;
};

const show = (member, player, id, element) => {
    const key = JSON.stringify(element);
    if(member.shown[id] === key) return;
    member.shown[id] = key;
    player.ui.set(id, element);
};

const percent = (progress) => Math.round(progress * 100);

const pointsLine = () => teamSetup.points.map((point, index) => {
    const state = round.points[index];
    const owner = state.owner < 0 ? '-' : teamSetup.teams[state.owner].name;
    const capture = state.progress > 0 && state.capturer >= 0 ? ' (' + teamSetup.teams[state.capturer].name + ' ' + percent(state.progress) + '%)' : '';
    return point.name + ': ' + owner + capture;
}).join('   ');

const draw = () => {
    const here = new Map(vimp.players().map((player) => [player.id, player]));
    const list = [...members.values()];
    let leader = null;
    for(const member of list){
        if(leader === null || member.kills > leader.kills) leader = member;
    }
    for(const member of list){
        const player = here.get(member.id);
        if(player === undefined) continue;
        let board = '';
        if(mode === 'teams'){
            board = teamSetup.teams.map((team, index) => team.name + ' ' + Math.floor(round.scores[index])).join('  -  ') + '  (first to ' + teamSetup.winScore + ')';
        }else{
            board = 'First to ' + deathmatch.killsToWin + ' kills' + (leader === null ? '' : '   Leader: ' + leader.name + ' ' + leader.kills);
        }
        const team = teamOf(member);
        show(member, player, 'arena.back', { k: 'rect', x: 0.25, y: 0.01, w: 0.5, h: mode === 'teams' ? 0.075 : 0.045, color: '000000a0' });
        show(member, player, 'arena.board', { k: 'text', x: 0.5, y: 0.018, text: board, size: 0.02, align: 'c' });
        if(mode === 'teams') show(member, player, 'arena.points', { k: 'text', x: 0.5, y: 0.05, text: pointsLine(), size: 0.016, align: 'c', color: 'c0c0c0ff' });
        const mine = (team === null ? '' : team.name + '  ') + 'Kills ' + member.kills + '  Deaths ' + member.deaths + (member.streak >= 2 ? '  Streak ' + member.streak : '') + (isProtected(member) ? '  [protected]' : '');
        show(member, player, 'arena.you', { k: 'text', x: 0.02, y: 0.9, text: mine, size: 0.022, color: team === null ? 'ffd24dff' : team.color });
    }
};

const hudOff = (id) => {
    const player = vimp.getPlayer(id);
    if(player === undefined) return;
    for(const element of HUD) player.ui.remove(element);
};

const sizes = () => {
    const counts = [0, 0];
    for(const member of members.values()) if(member.team !== null) counts[member.team]++;
    return counts;
};

const assignTeam = () => {
    const counts = sizes();
    if(counts[0] !== counts[1]) return counts[0] < counts[1] ? 0 : 1;
    return round.scores[0] === round.scores[1] ? Math.floor(Math.random() * 2) : round.scores[0] < round.scores[1] ? 0 : 1;
};

const rebalance = () => {
    if(mode !== 'teams') return;
    for(;;){
        const counts = sizes();
        if(Math.abs(counts[0] - counts[1]) < 2) return;
        const from = counts[0] > counts[1] ? 0 : 1;
        const list = [...members.values()].filter((member) => member.team === from);
        const moved = list[list.length - 1];
        moved.team = 1 - from;
        emitTeam(moved);
        const player = vimp.getPlayer(moved.id);
        if(player !== undefined){
            player.message('You were moved to team ' + teamOf(moved).name + ' to balance the teams.');
            place(moved, player, false);
        }
    }
};

const startRound = () => {
    round = newRound();
    for(const member of members.values()){
        member.kills = 0;
        member.deaths = 0;
        member.streak = 0;
        const player = vimp.getPlayer(member.id);
        if(player !== undefined){
            place(member, player, player.dead);
            player.ui.toast('New round!', 2000, '4ade80ff');
        }
    }
    draw();
};

const endRound = (title, winners) => {
    if(round.state !== 'playing') return;
    round.state = 'ended';
    vimp.broadcast('Arena: ' + title);
    for(const member of winners){
        statOf(member.name).wins++;
        vimp.emit('economy:add', member.name, settings.win, settings.winXp);
    }
    statsDirty = true;
    flushStats();
    toastAll(title, 5000, 'ffd24dff');
    const current = round;
    setTimeout(() => {
        if(round === current && members.size > 0) startRound();
        else if(round === current) round = newRound();
    }, settings.roundEndMs);
};

const winCheckDeathmatch = (member) => {
    if(member.kills >= deathmatch.killsToWin) endRound(member.name + ' wins the deathmatch with ' + member.kills + ' kills', [member]);
};

const winCheckTeams = () => {
    const winner = round.scores[0] >= teamSetup.winScore ? 0 : round.scores[1] >= teamSetup.winScore ? 1 : -1;
    if(winner < 0) return;
    const team = teamSetup.teams[winner];
    endRound(team.name + ' wins ' + Math.floor(round.scores[winner]) + ' to ' + Math.floor(round.scores[1 - winner]), [...members.values()].filter((member) => member.team === winner));
};

// A lowered target can already be met by a running round.
vimp.on('tunablesChanged', (keys) => {
    if(round === null || round.state !== 'playing') return;
    if(!keys.some((key) => key === 'arena.killsToWin' || key === 'arena.winScore')) return;
    if(mode === 'teams') winCheckTeams();
    else for(const member of Array.from(members.values())) winCheckDeathmatch(member);
});

const addMember = (player) => {
    const member = { id: player.id, name: player.name, team: null, kills: 0, deaths: 0, streak: 0, protectedUntil: 0, shown: {} };
    if(mode === 'teams') member.team = assignTeam();
    members.set(player.id, member);
    if(mode === 'teams') emitTeam(member);
    place(member, player, player.dead);
    const team = teamOf(member);
    player.message(mode === 'teams' ? 'You joined team ' + team.name + '. Capture points and hold them to score.' : 'Deathmatch: first to ' + deathmatch.killsToWin + ' kills wins.');
    rebalance();
    draw();
};

const removeMember = (id, connected) => {
    const member = members.get(id);
    if(member === undefined) return;
    members.delete(id);
    if(mode === 'teams' && member.team !== null) vimp.emit('arena:team', member.name, null);
    if(connected){
        hudOff(id);
        const player = vimp.getPlayer(id);
        if(player !== undefined){
            player.removeWeapons();
            if(settings.exit !== null) player.teleport(settings.exit[0], settings.exit[1], settings.exit[2]);
        }
    }
    rebalance();
    if(members.size === 0) round = newRound();
    flushStats();
};

const announceKill = (killer, victim) => {
    const reward = settings.kill + settings.streakBonus * Math.min(Math.max(killer.streak - 1, 0), 9);
    vimp.emit('economy:add', killer.name, reward, settings.killXp);
    toastAll(killer.name + ' killed ' + victim.name, 2500, 'ff9a9aff');
    const phrase = streakNames.get(killer.streak);
    if(phrase !== undefined) vimp.broadcast('Arena: ' + killer.name + ' ' + phrase + ' (' + killer.streak + ' kills in a row)');
};

vimp.on('playerHit', (attacker, victim) => {
    const target = members.get(victim.id);
    if(target === undefined) return;
    const source = attacker === null ? undefined : members.get(attacker.id);
    if(source === target) return;
    let blocked = isProtected(target) || inSafeZone(victim.position) || (attacker !== null && inSafeZone(attacker.position));
    if(!blocked && mode === 'teams' && source !== undefined && source.team === target.team) blocked = true;
    // The damage is already applied when this event arrives, and it cannot be cancelled: undo it.
    if(blocked) victim.setHealth(100);
});

vimp.on('playerDeath', (victim, killer) => {
    const dead = members.get(victim.id);
    if(dead === undefined) return;
    const source = killer === null ? undefined : members.get(killer.id);
    const voided = isProtected(dead) || inSafeZone(victim.position) || (killer !== null && inSafeZone(killer.position))
        || (mode === 'teams' && source !== undefined && source !== dead && source.team === dead.team);
    if(!voided && round.state === 'playing'){
        dead.deaths++;
        statOf(dead.name).deaths++;
        const lostStreak = dead.streak;
        dead.streak = 0;
        if(source !== undefined && source !== dead){
            source.kills++;
            source.streak++;
            statOf(source.name).kills++;
            announceKill(source, dead);
            if(lostStreak >= 3) vimp.broadcast('Arena: ' + source.name + ' ended the streak of ' + dead.name + ' (' + lostStreak + ')');
            if(mode === 'deathmatch') winCheckDeathmatch(source);
        }else{
            toastAll(dead.name + ' died', 2000, 'c0c0c0ff');
        }
        statsDirty = true;
    }
    setTimeout(() => {
        const member = members.get(victim.id);
        const player = vimp.getPlayer(victim.id);
        if(member === undefined || player === undefined) return;
        place(member, player, true);
    }, settings.respawnMs);
});

const updatePoints = (dt) => {
    const presence = teamSetup.points.map(() => [0, 0]);
    for(const player of vimp.players()){
        const member = members.get(player.id);
        if(member === undefined || member.team === null || player.dead || player.position === null) continue;
        for(let index = 0; index < teamSetup.points.length; index++){
            const point = teamSetup.points[index];
            if(distance(player.position, point.pos) <= point.radius) presence[index][member.team]++;
        }
    }
    const step = dt / teamSetup.captureMs;
    for(let index = 0; index < presence.length; index++){
        const state = round.points[index];
        const [red, blue] = presence[index];
        if(red > 0 && blue > 0) continue;
        const present = red > 0 ? 0 : blue > 0 ? 1 : -1;
        if(present < 0 || present === state.owner){
            // Nobody there or the owner defends it: a capture in progress fades.
            state.progress = Math.max(0, state.progress - step);
            continue;
        }
        if(state.capturer !== present && state.progress > 0){
            state.progress = Math.max(0, state.progress - step);
            continue;
        }
        state.capturer = present;
        state.progress = Math.min(1, state.progress + step);
        if(state.progress >= 1){
            state.owner = present;
            state.progress = 0;
            toastAll(teamSetup.teams[present].name + ' captured ' + teamSetup.points[index].name, 3000, teamSetup.teams[present].color);
        }
    }
};

vimp.on('tick', (dt) => {
    statsAcc += dt;
    if(statsAcc >= 5000){
        statsAcc = 0;
        flushStats();
    }
    if(members.size === 0) return;
    if(mode === 'teams' && round.state === 'playing' && members.size >= 2){
        updatePoints(dt);
        round.scoreAcc += dt;
        while(round.scoreAcc >= teamSetup.scoreTickMs){
            round.scoreAcc -= teamSetup.scoreTickMs;
            for(const state of round.points){
                if(state.owner >= 0) round.scores[state.owner] += teamSetup.pointsPerTick;
            }
        }
        winCheckTeams();
    }
    hudAcc += dt;
    if(hudAcc >= settings.hudMs){
        hudAcc = 0;
        draw();
    }
});

vimp.registerCommand('arena', (player, args) => {
    const sub = String(args[0] || '').toLowerCase();
    if(sub === 'join'){
        if(members.has(player.id)) return player.message('You are already in the arena.');
        if(mode === 'deathmatch' && deathmatch.spawns.length === 0) return player.message('The arena has no spawn points.');
        addMember(player);
        return undefined;
    }
    if(sub === 'leave'){
        if(!members.has(player.id)) return player.message('You are not in the arena.');
        removeMember(player.id, true);
        return player.message('You left the arena.');
    }
    if(sub === 'top'){
        const names = Object.keys(stats).sort((a, b) => stats[b].kills - stats[a].kills).slice(0, 10);
        if(names.length === 0) return player.message('No arena stats yet.');
        player.message('Arena top 10 (kills / deaths / wins)');
        names.forEach((name, index) => player.message((index + 1) + '. ' + name + ' ' + stats[name].kills + ' / ' + stats[name].deaths + ' / ' + stats[name].wins));
        return undefined;
    }
    return player.message('Usage: /arena join | leave | top');
}, { help: 'PvP arena: /arena join, leave, top' });

vimp.on('playerLeave', (player) => {
    removeMember(player.id, false);
});

vimp.on('resourceStop', (name) => {
    if(name !== vimp.resource.name) return;
    flushStats();
    for(const id of members.keys()) hudOff(id);
});
