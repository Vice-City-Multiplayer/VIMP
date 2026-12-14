// Time trial. Every player races alone against the clock; several players can run at once.
const DEFAULTS = {
    countdownMs: 3000,
    timeoutMs: 600000,
    zTolerance: 12,
    reward: { finish: [100, 20], personalBest: [150, 30], globalBest: [500, 100] },
    tracks: []
};
// Balance numbers can be changed live in tunables.json as timetrial.<key> (numbers and booleans) and timetrial.reward.<name>
// ([money, xp]); config.json and the defaults above are the fallback. Values are read where they are used.
const base = Object.assign({}, DEFAULTS, vimp.getConfig() || {});
const tuned = (key) => vimp.tunables.get('timetrial.' + key);
const FLOORS = {};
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
const tracks = (Array.isArray(cfg.tracks) ? cfg.tracks : []).slice(0, 18);

const runs = new Map(); // id -> { track, state, left, t, next, splits, best, text }
const secs = (ms) => Math.max(0, Math.ceil(ms / 1000));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const near = (position, point, radius) => dist(position, point) <= radius && Math.abs((position[2] || 0) - (point[2] || 0)) <= cfg.zTolerance;
const reward = (name, pair) => {
    if(Array.isArray(pair)) vimp.emit('economy:add', name, pair[0], pair[1]);
};

const fmt = (ms) => {
    const total = Math.max(0, Math.round(ms));
    const minutes = Math.floor(total / 60000);
    const seconds = Math.floor((total % 60000) / 1000);
    const millis = total % 1000;
    return minutes + ':' + String(seconds).padStart(2, '0') + '.' + String(millis).padStart(3, '0');
};
const fmtDelta = (ms) => (ms >= 0 ? '+' : '-') + (Math.abs(ms) / 1000).toFixed(2);

const trackById = (id) => tracks.find((track) => track.id === id);
const pbOf = (trackId, name) => {
    const all = vimp.storage.get('pb') || {};
    return (all[trackId] || {})[name] || null;
};
const wrOf = (trackId) => (vimp.storage.get('wr') || {})[trackId] || null;
const savePb = (trackId, name, entry) => {
    const all = vimp.storage.get('pb') || {};
    all[trackId] = all[trackId] || {};
    all[trackId][name] = entry;
    vimp.storage.set('pb', all);
};
const saveWr = (trackId, entry) => {
    const all = vimp.storage.get('wr') || {};
    all[trackId] = entry;
    vimp.storage.set('wr', all);
};

const hide = (player) => {
    for(const id of ['tt.back', 'tt.time', 'tt.delta', 'tt.cp']) player.ui.remove(id);
};

const abort = (player, why) => {
    const run = runs.get(player.id);
    if(run === undefined) return;
    runs.delete(player.id);
    if(run.state === 'countdown') player.freeze(false);
    hide(player);
    if(why) player.message(why);
};

const begin = (player, track) => {
    if(player.dead){
        player.message('You cannot start while dead.');
        return;
    }
    if(runs.has(player.id)) abort(player, null);
    const best = pbOf(track.id, player.name);
    runs.set(player.id, { track, state: 'countdown', left: cfg.countdownMs, t: 0, next: 0, splits: [], best: best, text: '' });
    player.spawnVehicle(track.vehicle, track.start, track.heading || 0);
    player.freeze(true);
    const wr = wrOf(track.id);
    player.message(track.name + ': ' + track.checkpoints.length + ' checkpoints. Your best: ' + (best ? fmt(best.ms) : 'none') + ', record: ' + (wr ? fmt(wr.ms) + ' by ' + wr.name : 'none') + '.');
};

const showBoard = (player) => {
    const lines = tracks.map((track) => {
        const pb = pbOf(track.id, player.name);
        const wr = wrOf(track.id);
        return track.name + ': you ' + (pb ? fmt(pb.ms) : '-') + ', record ' + (wr ? fmt(wr.ms) + ' (' + wr.name + ')' : '-');
    });
    player.message(lines.length > 0 ? lines.join(' | ') : 'There are no tracks configured.');
};

const finish = (player, run) => {
    const ms = run.t;
    runs.delete(player.id);
    hide(player);
    const track = run.track;
    const pb = pbOf(track.id, player.name);
    const wr = wrOf(track.id);
    let text = track.name + ': ' + fmt(ms);
    reward(player.name, cfg.reward && cfg.reward.finish);
    if(pb === null || ms < pb.ms){
        savePb(track.id, player.name, { ms, splits: run.splits });
        text += pb ? ' (new personal best, ' + fmtDelta(ms - pb.ms) + ')' : ' (first time set)';
        reward(player.name, cfg.reward && cfg.reward.personalBest);
    }else{
        text += ' (best ' + fmt(pb.ms) + ', ' + fmtDelta(ms - pb.ms) + ')';
    }
    if(wr === null || ms < wr.ms){
        saveWr(track.id, { name: player.name, ms, splits: run.splits });
        text += ' NEW RECORD!';
        vimp.broadcast('[Time trial] ' + player.name + ' set a new record on ' + track.name + ': ' + fmt(ms));
        reward(player.name, cfg.reward && cfg.reward.globalBest);
    }
    player.ui.toast(text, 8000, 'ffd24dff');
    player.message(text);
};

const liveDelta = (player, run) => {
    // estimated gap to the personal best: elapsed minus the best time expected at the current progress
    const best = run.best;
    if(best === null || !Array.isArray(best.splits) || best.splits.length !== run.track.checkpoints.length) return null;
    const i = run.next;
    const previousSplit = i === 0 ? 0 : best.splits[i - 1];
    const previousPoint = i === 0 ? run.track.start : run.track.checkpoints[i - 1];
    const target = run.track.checkpoints[i];
    const leg = dist(previousPoint, target);
    let fraction = 0;
    if(leg > 1 && player.position !== null) fraction = Math.min(1, Math.max(0, 1 - dist(player.position, target) / leg));
    const expected = previousSplit + fraction * (best.splits[i] - previousSplit);
    return run.t - expected;
};

const draw = (player, run) => {
    const delta = run.state === 'run' ? liveDelta(player, run) : null;
    const timeText = run.state === 'run' ? fmt(run.t) : 'Ready';
    const deltaText = run.best === null ? 'No best yet' : (delta === null ? 'Best ' + fmt(run.best.ms) : fmtDelta(delta) + '  (best ' + fmt(run.best.ms) + ')');
    const cpText = run.track.name + '  CP ' + run.next + '/' + run.track.checkpoints.length;
    const key = timeText + '#' + deltaText + '#' + cpText + '#' + (delta !== null && delta > 0 ? 1 : 0);
    if(run.text === key) return;
    run.text = key;
    player.ui.set('tt.back', { k: 'rect', x: 0.38, y: 0.01, w: 0.24, h: 0.1, color: '000000a0' });
    player.ui.set('tt.time', { k: 'text', x: 0.5, y: 0.015, text: timeText, size: 0.035, align: 'c' });
    player.ui.set('tt.delta', { k: 'text', x: 0.5, y: 0.058, text: deltaText, size: 0.02, align: 'c', color: delta === null ? 'ffffffff' : (delta > 0 ? 'f87171ff' : '4ade80ff') });
    player.ui.set('tt.cp', { k: 'text', x: 0.5, y: 0.082, text: cpText, size: 0.014, align: 'c', color: 'cbd5e1ff' });
};

vimp.on('tick', (dt) => {
    if(runs.size === 0) return;
    for(const [id, run] of [...runs]){
        const player = vimp.getPlayer(id);
        if(player === undefined){
            runs.delete(id);
            continue;
        }
        if(player.dead){
            abort(player, 'Run cancelled: you died.');
            continue;
        }
        if(run.state === 'countdown'){
            const before = secs(run.left);
            run.left -= dt;
            const now = secs(run.left);
            if(now !== before && now > 0) player.ui.toast(String(now), 900);
            if(run.left <= 0){
                player.freeze(false);
                player.ui.toast('GO!', 1200, '4ade80ff');
                run.state = 'run';
                run.t = 0;
            }
            draw(player, run);
            continue;
        }
        run.t += dt;
        if(run.t > cfg.timeoutMs){
            abort(player, 'Run cancelled: time limit reached.');
            continue;
        }
        const position = player.position;
        if(position !== null && near(position, run.track.checkpoints[run.next], run.track.radius || 12)){
            run.splits.push(run.t);
            run.next++;
            if(run.next >= run.track.checkpoints.length){
                finish(player, run);
                continue;
            }
            const prior = run.best !== null && run.best.splits ? run.best.splits[run.next - 1] : undefined;
            player.ui.toast('Checkpoint ' + run.next + '/' + run.track.checkpoints.length + '  ' + fmt(run.t) + (prior === undefined ? '' : '  ' + fmtDelta(run.t - prior)), 1800, prior !== undefined && run.t > prior ? 'f87171ff' : '4ade80ff');
        }
        draw(player, run);
    }
});

const menu = (player) => {
    if(tracks.length === 0){
        player.message('There are no tracks configured.');
        return;
    }
    player.ui.menu('tt', 'Time trial', tracks.map((track) => track.name).concat(['Records', 'Quit run']));
};

vimp.registerCommand('tt', (player, args) => {
    const word = args.length > 0 ? String(args[0]).toLowerCase() : '';
    if(word === ''){
        menu(player);
    }else if(word === 'quit'){
        if(runs.has(player.id)) abort(player, 'Run cancelled.');
        else player.message('You are not in a run.');
    }else if(word === 'best' || word === 'records'){
        showBoard(player);
    }else{
        const track = trackById(word) || tracks.find((entry) => entry.name.toLowerCase() === args.join(' ').toLowerCase());
        if(track === undefined) player.message('Unknown track. Tracks: ' + tracks.map((entry) => entry.id).join(', '));
        else begin(player, track);
    }
}, { help: 'time trial menu: /tt [track|best|quit]' });

vimp.on('playerUiEvent', (player, id, item) => {
    if(id !== 'tt' || item === null) return;
    if(item < tracks.length) begin(player, tracks[item]);
    else if(item === tracks.length) showBoard(player);
    else if(runs.has(player.id)) abort(player, 'Run cancelled.');
});

vimp.on('playerLeave', (player) => {
    runs.delete(player.id);
});

vimp.on('playerJoin', (player) => {
    player.message('Time trial: type /tt to pick a track. You race alone against the clock, no other players needed.');
});
