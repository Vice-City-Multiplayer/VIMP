const raw = vimp.getConfig() || {};

const number = (value, fallback, min = 0) => (typeof value === 'number' && Number.isFinite(value) && value >= min ? value : fallback);
const isVector = (value) => Array.isArray(value) && value.length === 3 && value.every((part) => typeof part === 'number' && Number.isFinite(part));

// Balance numbers can be changed live in tunables.json (race.<key>); config.json is the fallback.
const tuned = (key, fallback) => vimp.tunables.get('race.' + key, fallback);
const readPrizes = (list) => (Array.isArray(list) ? list : []).slice(0, 3).map((prize) => ({ amount: number(prize && prize.amount, 0), xp: number(prize && prize.xp, 0) }));

const settings = {
    minPlayers: Math.max(1, Math.floor(number(raw.minPlayers, 2))),
    maxPlayers: Math.max(1, Math.floor(number(raw.maxPlayers, 8))),
    get lobbyMs(){ return number(tuned('lobbyMs'), number(raw.lobbyMs, 20000)); },
    countdownFrom: Math.max(1, Math.floor(number(raw.countdownFrom, 5))),
    countdownStepMs: Math.max(50, number(raw.countdownStepMs, 1000)),
    respawnMs: number(raw.respawnMs, 2500),
    get finishTimeoutMs(){ return number(tuned('finishTimeoutMs'), number(raw.finishTimeoutMs, 90000)); },
    maxRaceMs: number(raw.maxRaceMs, 900000),
    hudMs: Math.max(50, number(raw.hudMs, 250)),
    get minPlayersForPrize(){ return Math.max(1, Math.floor(number(tuned('minPlayersForPrize'), number(raw.minPlayersForPrize, 2)))); },
    get prizes(){ return readPrizes(tuned('prizes', raw.prizes)); }
};

const validTrack = (track) => {
    if(track === null || typeof track !== 'object' || typeof track.name !== 'string' || track.name === '' || track.name.length > 60) return false;
    if(typeof track.vehicle !== 'string' || !/^[0-9a-fA-F]{1,16}$/.test(track.vehicle)) return false;
    if(!Array.isArray(track.grid) || track.grid.length === 0) return false;
    if(!track.grid.every((slot) => slot && isVector(slot.pos))) return false;
    if(!Array.isArray(track.checkpoints) || track.checkpoints.length === 0) return false;
    return track.checkpoints.every((cp) => cp && isVector(cp.pos) && typeof cp.radius === 'number' && cp.radius > 0);
};

const tracks = [];
for(const entry of Array.isArray(raw.tracks) ? raw.tracks : []){
    if(validTrack(entry)){
        tracks.push({
            name: entry.name,
            vehicle: entry.vehicle,
            laps: Math.max(1, Math.floor(number(entry.laps, 1))),
            grid: entry.grid,
            checkpoints: entry.checkpoints
        });
    }else{
        console.error('ignoring an invalid track: ' + JSON.stringify(entry && entry.name));
    }
}

const HUD = ['race.back', 'race.cp', 'race.lap', 'race.pos', 'race.time'];
let race = null;

const heading = (value) => (typeof value === 'number' ? ((value % 360) + 360) % 360 : 0);
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const formatTime = (ms) => {
    const total = Math.max(0, Math.round(ms));
    const minutes = Math.floor(total / 60000);
    const seconds = Math.floor((total % 60000) / 1000);
    const millis = total % 1000;
    return minutes + ':' + String(seconds).padStart(2, '0') + '.' + String(millis).padStart(3, '0');
};

const ordinal = (place) => place + (place === 1 ? 'st' : place === 2 ? 'nd' : place === 3 ? 'rd' : 'th');

const findTrack = (text) => {
    const wanted = String(text || '').trim().toLowerCase();
    if(wanted === '') return undefined;
    return tracks.find((track) => track.name.toLowerCase() === wanted) || tracks.find((track) => track.name.toLowerCase().startsWith(wanted));
};

const storeKey = (track) => 'best:' + track.name;

const say = (id, text) => {
    const player = vimp.getPlayer(id);
    if(player !== undefined) player.message(text);
};

const tellRacers = (text) => {
    if(race === null) return;
    for(const id of race.racers.keys()) say(id, text);
};

const toastRacers = (text, ms, color) => {
    if(race === null) return;
    for(const id of race.racers.keys()){
        const player = vimp.getPlayer(id);
        if(player !== undefined) player.ui.toast(text, ms, color);
    }
};

const clearTimers = () => {
    if(race === null) return;
    for(const key of ['lobbyTimer', 'stepTimer', 'finishTimer', 'maxTimer']){
        if(race[key] !== null){
            clearTimeout(race[key]);
            race[key] = null;
        }
    }
};

const hudOff = (id) => {
    const player = vimp.getPlayer(id);
    if(player === undefined) return;
    for(const element of HUD) player.ui.remove(element);
};

// Cache what each racer already shows so an unchanged HUD costs no API call.
const show = (racer, player, id, element) => {
    const key = JSON.stringify(element);
    if(racer.shown[id] === key) return;
    racer.shown[id] = key;
    player.ui.set(id, element);
};

const ranking = () => {
    const count = race.track.checkpoints.length;
    return [...race.racers.values()].sort((a, b) => {
        if(a.done !== b.done) return a.done ? -1 : 1;
        if(a.done) return a.place - b.place;
        const progressA = a.lap * count + a.idx;
        const progressB = b.lap * count + b.idx;
        if(progressA !== progressB) return progressB - progressA;
        return a.dist - b.dist;
    });
};

const draw = () => {
    if(race === null || race.state !== 'racing') return;
    const here = new Map(vimp.players().map((player) => [player.id, player]));
    const checkpoints = race.track.checkpoints;
    for(const racer of race.racers.values()){
        const player = here.get(racer.id);
        if(player !== undefined && player.position !== null && !racer.done) racer.dist = distance(player.position, checkpoints[racer.idx].pos);
    }
    const order = ranking();
    const total = order.length;
    const elapsed = Date.now() - race.startedAt;
    for(const racer of race.racers.values()){
        const player = here.get(racer.id);
        if(player === undefined) continue;
        const place = order.indexOf(racer) + 1;
        show(racer, player, 'race.back', { k: 'rect', x: 0.02, y: 0.76, w: 0.2, h: 0.14, color: '000000a0' });
        if(racer.done){
            show(racer, player, 'race.cp', { k: 'text', x: 0.03, y: 0.77, text: 'Finished ' + ordinal(racer.place), size: 0.024, color: '4ade80ff' });
            show(racer, player, 'race.lap', { k: 'text', x: 0.03, y: 0.81, text: formatTime(racer.time), size: 0.02 });
            show(racer, player, 'race.pos', { k: 'text', x: 0.03, y: 0.85, text: 'Waiting for the others', size: 0.016, color: 'c0c0c0ff' });
            continue;
        }
        const metres = Number.isFinite(racer.dist) ? Math.round(racer.dist) : 0;
        show(racer, player, 'race.cp', { k: 'text', x: 0.03, y: 0.77, text: 'Checkpoint ' + (racer.idx + 1) + '/' + checkpoints.length + '  ' + metres + ' m', size: 0.02, color: 'ffd24dff' });
        show(racer, player, 'race.lap', { k: 'text', x: 0.03, y: 0.80, text: 'Lap ' + (racer.lap + 1) + '/' + race.track.laps, size: 0.02 });
        show(racer, player, 'race.pos', { k: 'text', x: 0.03, y: 0.83, text: 'Position ' + place + '/' + total, size: 0.02 });
        show(racer, player, 'race.time', { k: 'text', x: 0.03, y: 0.86, text: formatTime(elapsed), size: 0.018, color: 'c0c0c0ff' });
    }
};

const resetRace = () => {
    if(race === null) return;
    clearTimers();
    for(const id of race.racers.keys()){
        hudOff(id);
        if(race.state === 'countdown'){
            const player = vimp.getPlayer(id);
            if(player !== undefined) player.freeze(false);
        }
    }
    race = null;
};

const endRace = () => {
    if(race === null || race.state === 'ended') return;
    clearTimers();
    const finished = [...race.racers.values()].filter((racer) => racer.done).sort((a, b) => a.place - b.place);
    const unfinished = [...race.racers.values()].filter((racer) => !racer.done);
    vimp.broadcast('Race results - ' + race.track.name);
    for(const racer of finished) vimp.broadcast(ordinal(racer.place) + ': ' + racer.name + ' ' + formatTime(racer.time));
    if(unfinished.length > 0) vimp.broadcast('Did not finish: ' + unfinished.map((racer) => racer.name).join(', '));
    if(finished.length === 0) vimp.broadcast('Nobody finished.');
    race.state = 'ended';
    resetRace();
};

const record = (racer) => {
    const key = storeKey(race.track);
    const board = (vimp.storage.get(key) || []).filter((entry) => entry && typeof entry.name === 'string' && typeof entry.ms === 'number');
    const old = board.find((entry) => entry.name === racer.name);
    if(old !== undefined && old.ms <= racer.time) return false;
    const next = board.filter((entry) => entry.name !== racer.name);
    next.push({ name: racer.name, ms: racer.time });
    next.sort((a, b) => a.ms - b.ms);
    const kept = next.slice(0, 10);
    vimp.storage.set(key, kept);
    return kept[0].name === racer.name;
};

const finish = (racer) => {
    racer.done = true;
    racer.place = ++race.finishedCount;
    racer.time = Date.now() - race.startedAt;
    const best = record(racer);
    const prize = settings.prizes[racer.place - 1];
    const prizeText = prize !== undefined && race.startCount >= settings.minPlayersForPrize && (prize.amount > 0 || prize.xp > 0);
    if(prizeText) vimp.emit('economy:add', racer.name, prize.amount, prize.xp);
    const player = vimp.getPlayer(racer.id);
    if(player !== undefined){
        player.ui.toast('Finished ' + ordinal(racer.place) + ' - ' + formatTime(racer.time), 5000, '4ade80ff');
        if(prizeText) player.message('Prize: $' + prize.amount + ' and ' + prize.xp + ' XP');
    }
    vimp.broadcast(racer.name + ' finished ' + ordinal(racer.place) + ' in ' + formatTime(racer.time) + (best ? ' (track record!)' : ''));
    if(race.finishTimer === null && [...race.racers.values()].some((other) => !other.done)){
        const current = race;
        race.finishTimer = setTimeout(() => {
            if(race === current) endRace();
        }, settings.finishTimeoutMs);
    }
    if(![...race.racers.values()].some((other) => !other.done)) endRace();
};

const respawnSpot = (racer) => {
    const checkpoints = race.track.checkpoints;
    if(racer.idx > 0) return { pos: checkpoints[racer.idx - 1].pos };
    if(racer.lap > 0) return { pos: checkpoints[checkpoints.length - 1].pos };
    const slot = race.track.grid[racer.slot % race.track.grid.length];
    return { pos: slot.pos, heading: heading(slot.heading) };
};

const placeOnGrid = (racer, player) => {
    const slot = race.track.grid[racer.slot % race.track.grid.length];
    player.teleport(slot.pos[0], slot.pos[1], slot.pos[2], heading(slot.heading));
    player.spawnVehicle(race.track.vehicle, slot.pos, heading(slot.heading));
};

const go = () => {
    race.state = 'racing';
    race.startedAt = Date.now();
    race.startCount = race.racers.size;
    for(const id of race.racers.keys()){
        const player = vimp.getPlayer(id);
        if(player === undefined) continue;
        player.freeze(false);
        player.ui.toast('GO!', 1500, '4ade80ff');
    }
    const current = race;
    race.maxTimer = setTimeout(() => {
        if(race === current) endRace();
    }, settings.maxRaceMs);
    draw();
};

const beginCountdown = () => {
    if(race === null || race.state !== 'lobby' || race.racers.size === 0) return;
    clearTimers();
    race.state = 'countdown';
    for(const racer of race.racers.values()){
        const player = vimp.getPlayer(racer.id);
        if(player === undefined) continue;
        placeOnGrid(racer, player);
        player.freeze(true);
    }
    tellRacers('Race starting on ' + race.track.name + ': ' + race.track.laps + ' lap(s), ' + race.racers.size + ' racer(s).');
    const current = race;
    let count = settings.countdownFrom;
    const step = () => {
        if(race !== current || race.state !== 'countdown') return;
        if(count === 0){
            go();
            return;
        }
        toastRacers(String(count), Math.max(500, settings.countdownStepMs), 'ffd24dff');
        count--;
        race.stepTimer = setTimeout(step, settings.countdownStepMs);
    };
    step();
};

const armLobby = () => {
    if(race === null || race.state !== 'lobby') return;
    const size = race.racers.size;
    if(size >= Math.min(settings.maxPlayers, race.track.grid.length)){
        beginCountdown();
        return;
    }
    if(size >= settings.minPlayers && race.lobbyTimer === null){
        const current = race;
        race.lobbyTimer = setTimeout(() => {
            if(race === current) beginCountdown();
        }, settings.lobbyMs);
        vimp.broadcast('Enough racers for ' + race.track.name + '. The race starts in ' + Math.round(settings.lobbyMs / 1000) + ' s. Type /race join to enter.');
    }else if(size < settings.minPlayers && race.lobbyTimer !== null){
        clearTimeout(race.lobbyTimer);
        race.lobbyTimer = null;
    }
};

const removeRacer = (id, why, connected) => {
    if(race === null) return;
    const racer = race.racers.get(id);
    if(racer === undefined) return;
    if(connected){
        hudOff(id);
        if(race.state === 'countdown'){
            const player = vimp.getPlayer(id);
            if(player !== undefined) player.freeze(false);
        }
    }
    race.racers.delete(id);
    if(race.state !== 'ended') tellRacers(racer.name + ' ' + why + ' the race.');
    if(race.racers.size === 0){
        resetRace();
        return;
    }
    if(race.state === 'lobby') armLobby();
    else if(race.state === 'racing' && ![...race.racers.values()].some((other) => !other.done)) endRace();
};

const topLines = (track) => {
    const board = vimp.storage.get(storeKey(track)) || [];
    if(board.length === 0) return ['No times yet on ' + track.name + '.'];
    return ['Top times - ' + track.name].concat(board.slice(0, 10).map((entry, index) => (index + 1) + '. ' + entry.name + ' ' + formatTime(entry.ms)));
};

const join = (player, args) => {
    if(tracks.length === 0) return player.message('No tracks are configured.');
    if(race !== null && race.racers.has(player.id)) return player.message('You are already in the race. /race leave to quit.');
    if(race !== null && race.state !== 'lobby') return player.message('A race is in progress. Try again when it is over.');
    const wanted = args.slice(1).join(' ');
    if(race === null){
        const track = wanted === '' ? tracks[0] : findTrack(wanted);
        if(track === undefined) return player.message('Unknown track. Tracks: ' + tracks.map((entry) => entry.name).join(', '));
        race = { track, state: 'lobby', racers: new Map(), lobbyTimer: null, stepTimer: null, finishTimer: null, maxTimer: null, startedAt: 0, startCount: 0, finishedCount: 0, hud: 0 };
        vimp.broadcast('Race lobby open: ' + track.name + ' (' + track.laps + ' lap(s)). Type /race join to enter.');
    }else if(wanted !== '' && findTrack(wanted) !== race.track){
        return player.message('The lobby is for ' + race.track.name + '.');
    }
    const limit = Math.min(settings.maxPlayers, race.track.grid.length);
    if(race.racers.size >= limit) return player.message('The race is full.');
    const taken = new Set([...race.racers.values()].map((racer) => racer.slot));
    let slot = 0;
    while(taken.has(slot)) slot++;
    race.racers.set(player.id, { id: player.id, name: player.name, slot, idx: 0, lap: 0, done: false, place: 0, time: 0, deaths: 0, dist: Infinity, shown: {} });
    tellRacers(player.name + ' joined the race (' + race.racers.size + '/' + limit + ').');
    player.message('Wait in the lobby. /race start begins now, /race leave quits.');
    armLobby();
};

vimp.registerCommand('race', (player, args) => {
    const sub = String(args[0] || '').toLowerCase();
    if(sub === 'join') return join(player, args);
    if(sub === 'leave'){
        if(race === null || !race.racers.has(player.id)) return player.message('You are not in a race.');
        removeRacer(player.id, 'left', true);
        return player.message('You left the race.');
    }
    if(sub === 'start'){
        if(race === null || !race.racers.has(player.id)) return player.message('Join the lobby first: /race join');
        if(race.state !== 'lobby') return player.message('The race has already started.');
        return beginCountdown();
    }
    if(sub === 'top'){
        const track = args.length > 1 ? findTrack(args.slice(1).join(' ')) : race !== null ? race.track : tracks[0];
        if(track === undefined) return player.message('Unknown track. Tracks: ' + tracks.map((entry) => entry.name).join(', '));
        for(const line of topLines(track)) player.message(line);
        return undefined;
    }
    if(sub === 'tracks'){
        player.message('Tracks: ' + (tracks.map((track) => track.name + ' (' + track.laps + ' lap(s))').join(', ') || 'none'));
        return undefined;
    }
    player.message('Usage: /race join [track] | leave | start | top [track] | tracks');
    return undefined;
}, { help: 'checkpoint races: /race join, leave, start, top, tracks' });

vimp.on('tick', (dt) => {
    if(race === null || race.state !== 'racing') return;
    const checkpoints = race.track.checkpoints;
    const players = vimp.players();
    for(const player of players){
        const racer = race.racers.get(player.id);
        if(racer === undefined || racer.done || player.dead || player.position === null) continue;
        const checkpoint = checkpoints[racer.idx];
        if(distance(player.position, checkpoint.pos) > checkpoint.radius) continue;
        racer.idx++;
        if(racer.idx >= checkpoints.length){
            racer.idx = 0;
            racer.lap++;
            if(racer.lap >= race.track.laps){
                finish(racer);
                if(race === null || race.state !== 'racing') return;
                continue;
            }
            player.ui.toast('Lap ' + (racer.lap + 1) + '/' + race.track.laps, 2000, 'ffd24dff');
        }else{
            player.ui.toast('Checkpoint ' + racer.idx + '/' + checkpoints.length, 1000);
        }
    }
    race.hud += dt;
    if(race.hud >= settings.hudMs){
        race.hud = 0;
        draw();
    }
});

vimp.on('playerDeath', (victim) => {
    if(race === null || (race.state !== 'racing' && race.state !== 'countdown')) return;
    const racer = race.racers.get(victim.id);
    if(racer === undefined || racer.done) return;
    racer.deaths++;
    const current = race;
    setTimeout(() => {
        const player = vimp.getPlayer(racer.id);
        if(race !== current || player === undefined || !race.racers.has(racer.id) || racer.done) return;
        const spot = respawnSpot(racer);
        player.revive(spot.pos, spot.heading);
        player.spawnVehicle(race.track.vehicle, spot.pos, spot.heading);
        if(race.state === 'countdown') player.freeze(true);
        player.ui.toast('Back on track', 1500);
    }, settings.respawnMs);
});

vimp.on('playerLeave', (player) => {
    removeRacer(player.id, 'left', false);
});

vimp.on('resourceStop', (name) => {
    if(name === vimp.resource.name) resetRace();
});
