// World: server-synced clock and weather.
//
// The server core only knows `vimp.setTime('HH:MM', speed)` and `vimp.setWeather(name)`, and a script cannot read the
// clock back, so this resource keeps a mirror of it (the real time since the last setTime times the speed) and calls
// setTime again when day turns into night, or the other way round, to change the speed.
//
// Staff check (see docs/resources-world.md): emit admin:isStaff(requestId, name), wait up to 500 ms for
// admin:staff(requestId, name, role) with role 'admin', 'mod' or null. No answer means no.
const raw = vimp.getConfig() || {};
const DAY = 86400;
const WEATHER_NAME = /^[A-Za-z0-9_]{1,32}$/;
const KNOWN_WEATHER = ['EXTRASUNNY', 'CLEAR', 'CLOUDS', 'SMOG', 'FOGGY', 'OVERCAST', 'RAIN', 'THUNDER', 'CLEARING', 'NEUTRAL', 'SNOW', 'BLIZZARD', 'SNOWLIGHT', 'XMAS', 'HALLOWEEN'];
const PRESETS = { dawn: '06:00', morning: '08:00', noon: '12:00', dusk: '19:30', evening: '20:00', night: '22:00', midnight: '00:00' };

const num = (value, fallback, min, max) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);

// ---- pure helpers -------------------------------------------------------------------------------------------------

// 'HH:MM' (one or two digit hour) to seconds since midnight, or null.
const parseClock = (text) => {
    const match = /^([01]?[0-9]|2[0-3]):([0-5][0-9])$/.exec(String(text));
    return match === null ? null : Number(match[1]) * 3600 + Number(match[2]) * 60;
};

const pad = (value) => (value < 10 ? '0' : '') + value;

const formatClock = (seconds) => {
    const total = ((Math.floor(seconds / 60) % 1440) + 1440) % 1440;
    return pad(Math.floor(total / 60)) + ':' + pad(total % 60);
};

const isNight = (seconds, from, to) => (from > to ? seconds >= from || seconds < to : seconds >= from && seconds < to);

// Valid weights only: a legal name and a finite weight above 0.
const weightsOf = (types) => {
    const out = [];
    if(types === null || typeof types !== 'object' || Array.isArray(types)) return out;
    for(const name of Object.keys(types)){
        const weight = types[name];
        if(WEATHER_NAME.test(name) && typeof weight === 'number' && Number.isFinite(weight) && weight > 0) out.push([name, weight]);
    }
    return out;
};

// A weighted draw. `random` is a number in [0, 1); `avoid` is left out unless it is the only choice.
const pickWeighted = (entries, random, avoid) => {
    let list = entries.filter(([name]) => name !== avoid);
    if(list.length === 0) list = entries;
    if(list.length === 0) return null;
    const total = list.reduce((sum, [, weight]) => sum + weight, 0);
    let roll = random * total;
    for(const [name, weight] of list){
        if(roll < weight) return name;
        roll -= weight;
    }
    return list[list.length - 1][0];
};

// The schedule entry in force at a time of day: the last one that started, wrapping to the last of the previous day.
const scheduledAt = (schedule, seconds) => {
    if(schedule.length === 0) return null;
    let current = schedule[schedule.length - 1];
    for(const entry of schedule){
        if(entry.at <= seconds) current = entry;
    }
    return current;
};

// ---- configuration ------------------------------------------------------------------------------------------------

const timeRaw = raw.time || {};
const weatherRaw = raw.weather || {};
const rolesRaw = raw.roles || {};

// Balance numbers can be changed live in tunables.json (world.time.daySpeed, world.time.nightSpeed, world.weather.minMs,
// world.weather.maxMs and one weight per type: world.weather.types.RAIN); config.json is the fallback.
const tuned = (key, fallback) => vimp.tunables.get('world.' + key, fallback);
const tunedSpeed = (key, fallback) => num(tuned('time.' + key), num(fallback, 20, 0, 3600), 0, 3600);

const clock = {
    start: parseClock(timeRaw.start) ?? 8 * 3600,
    resume: timeRaw.resume !== false,
    daySpeed: tunedSpeed('daySpeed', timeRaw.daySpeed === undefined ? 20 : timeRaw.daySpeed),
    nightSpeed: tunedSpeed('nightSpeed', timeRaw.nightSpeed === undefined ? 60 : timeRaw.nightSpeed),
    nightStart: parseClock(timeRaw.nightStart) ?? 21 * 3600,
    nightEnd: parseClock(timeRaw.nightEnd) ?? 5 * 3600
};

const schedule = (Array.isArray(weatherRaw.schedule) ? weatherRaw.schedule : [])
    .map((entry) => (entry === null || typeof entry !== 'object' ? null : { at: parseClock(entry.at), weather: entry.weather }))
    .filter((entry) => entry !== null && entry.at !== null && (typeof entry.weather === 'string' ? WEATHER_NAME.test(entry.weather) : weightsOf(entry.weather).length > 0))
    .sort((a, b) => a.at - b.at);

// The config weights, with every world.weather.types.<NAME> from tunables laid over them (0 removes a type).
const readTypes = () => {
    const merged = Object.assign({}, weatherRaw.types);
    const prefix = 'world.weather.types.';
    const all = vimp.tunables.all();
    for(const key of Object.keys(all)) if(key.startsWith(prefix)) merged[key.slice(prefix.length)] = all[key];
    return weightsOf(merged);
};
let types = readTypes();
const mode = weatherRaw.mode === 'schedule' || weatherRaw.mode === 'off' ? weatherRaw.mode : 'random';
const drawWindow = () => {
    const min = num(tuned('weather.minMs'), num(weatherRaw.minMs, 600000, 1000, 86400000), 1000, 86400000);
    const max = Math.max(min, num(tuned('weather.maxMs'), num(weatherRaw.maxMs, 1200000, 1000, 86400000), 1000, 86400000));
    return [min, max];
};
const handshakeMs = num(raw.handshakeMs, 500, 50, 500);

const allowed = new Map();
for(const name of [...KNOWN_WEATHER, ...types.map(([n]) => n), ...(Array.isArray(weatherRaw.allowed) ? weatherRaw.allowed : [])]){
    if(typeof name === 'string' && WEATHER_NAME.test(name)) allowed.set(name.toLowerCase(), name);
}
for(const entry of schedule){
    for(const name of typeof entry.weather === 'string' ? [entry.weather] : weightsOf(entry.weather).map(([n]) => n)) allowed.set(name.toLowerCase(), name);
}

const roles = (kind) => (Array.isArray(rolesRaw[kind]) ? rolesRaw[kind] : ['admin', 'mod']);

// ---- clock --------------------------------------------------------------------------------------------------------

const saved = vimp.storage.get('clock');
let base = clock.resume && saved !== undefined && typeof saved.t === 'number' ? saved.t : clock.start;
let realAt = Date.now();
let speed = 0;
let frozen = false;

const gameNow = () => (((base + ((Date.now() - realAt) / 1000) * speed) % DAY) + DAY) % DAY;
const phaseAt = (seconds) => (isNight(seconds, clock.nightStart, clock.nightEnd) ? 'night' : 'day');
const speedFor = (phase) => (frozen ? 0 : phase === 'night' ? clock.nightSpeed : clock.daySpeed);

// Moves the world clock to `seconds` (cut to the minute, the wire has no seconds) at the speed of its phase.
const setClock = (seconds) => {
    base = Math.floor(seconds / 60) * 60;
    realAt = Date.now();
    speed = speedFor(phaseAt(base));
    vimp.setTime(formatClock(base), speed);
};

let phase = phaseAt(base);

const tickClock = () => {
    const seconds = gameNow();
    const next = phaseAt(seconds);
    if(next === phase) return;
    phase = next;
    if(!frozen) setClock(seconds);
};

const saveClock = () => vimp.storage.set('clock', { t: Math.floor(gameNow()) });

// ---- weather ------------------------------------------------------------------------------------------------------

let weather = null;
let held = false;
let weatherTimer = null;

const applyWeather = (name) => {
    weather = name;
    vimp.setWeather(name);
};

const drawFor = (entry) => (typeof entry === 'string' ? entry : pickWeighted(weightsOf(entry), Math.random(), weather));

const drawDelay = () => {
    const [min, max] = drawWindow();
    return min + Math.floor(Math.random() * (max - min + 1));
};

const scheduleNextDraw = () => {
    if(weatherTimer !== null) clearTimeout(weatherTimer);
    weatherTimer = null;
    if(mode !== 'random' || held || types.length === 0) return;
    weatherTimer = setTimeout(() => {
        weatherTimer = null;
        if(!held) applyWeather(pickWeighted(types, Math.random(), weather));
        scheduleNextDraw();
    }, drawDelay());
};

let lastEntry = null;
const tickSchedule = () => {
    if(mode !== 'schedule' || held) return;
    const entry = scheduledAt(schedule, gameNow());
    if(entry === null || entry === lastEntry) return;
    lastEntry = entry;
    const name = drawFor(entry.weather);
    if(name !== null) applyWeather(name);
};

// ---- staff handshake ----------------------------------------------------------------------------------------------

const boot = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
let sequence = 0;
const asking = new Map();

// Calls `granted()` when the admin resource says the player holds one of the roles for `kind`.
const requireStaff = (player, kind, granted) => {
    const id = 'world:' + boot + ':' + (++sequence);
    const request = { name: player.name, kind, granted, player, timer: null };
    request.timer = setTimeout(() => {
        if(!asking.delete(id)) return;
        player.message('Cannot check your permissions (no answer from the admin resource).');
    }, handshakeMs);
    asking.set(id, request);
    vimp.emit('admin:isStaff', id, player.name);
};

vimp.on('admin:staff', (requestId, name, role) => {
    const request = asking.get(requestId);
    if(request === undefined || request.name !== name) return;
    asking.delete(requestId);
    clearTimeout(request.timer);
    if(typeof role === 'string' && roles(request.kind).includes(role)) request.granted();
    else request.player.message('You are not allowed to do that.');
});

// ---- commands -----------------------------------------------------------------------------------------------------

const describeClock = () => {
    const seconds = gameNow();
    return 'Time ' + formatClock(seconds) + ' (' + phaseAt(seconds) + (frozen ? ', frozen' : ', speed ' + speed) + ')';
};

vimp.registerCommand('time', (player, args) => {
    if(args.length === 0) return player.message(describeClock());
    const word = args[0].toLowerCase();
    const usage = 'Usage: /time [HH:MM | dawn | noon | dusk | night | midnight | freeze | resume | speed <day> [night]]';
    let change = null;
    if(word === 'freeze'){
        change = () => {
            frozen = true;
            setClock(gameNow());
            return 'frozen';
        };
    }else if(word === 'resume'){
        change = () => {
            frozen = false;
            setClock(gameNow());
            return 'running again';
        };
    }else if(word === 'speed'){
        const day = Number(args[1]);
        const night = args[2] === undefined ? day : Number(args[2]);
        if(args[1] === undefined || !Number.isFinite(day) || !Number.isFinite(night) || day < 0 || night < 0 || day > 3600 || night > 3600) return player.message('Usage: /time speed <day> [night] (0 to 3600 game seconds per second)');
        change = () => {
            clock.daySpeed = day;
            clock.nightSpeed = night;
            setClock(gameNow());
            return 'speed ' + day + ' by day, ' + night + ' by night';
        };
    }else{
        const target = parseClock(PRESETS[word] || word);
        if(target === null) return player.message(usage);
        change = () => {
            phase = phaseAt(target);
            setClock(target);
            return 'set to ' + formatClock(target);
        };
    }
    requireStaff(player, 'time', () => {
        const text = change();
        saveClock();
        vimp.broadcast('Time ' + text + ' by ' + player.name);
    });
}, { help: 'show the time; staff can set it: /time 14:30' });

vimp.registerCommand('weather', (player, args) => {
    if(args.length === 0) return player.message('Weather: ' + (weather === null ? 'not set' : weather) + (held ? ' (held by staff)' : ''));
    const word = args[0].toLowerCase();
    if(word === 'list') return player.message('Weather types: ' + Array.from(allowed.values()).join(', '));
    if(word !== 'auto' && !allowed.has(word)) return player.message('Unknown weather. Try /weather list');
    requireStaff(player, 'weather', () => {
        if(word === 'auto'){
            held = false;
            lastEntry = null;
            scheduleNextDraw();
            tickSchedule();
            vimp.broadcast('Weather is automatic again (' + player.name + ')');
            return;
        }
        held = true;
        scheduleNextDraw();
        applyWeather(allowed.get(word));
        vimp.broadcast('Weather set to ' + weather + ' by ' + player.name);
    });
}, { help: 'show the weather; staff can set it: /weather rain, /weather auto' });

// ---- start --------------------------------------------------------------------------------------------------------

setClock(base);
if(mode !== 'off'){
    if(mode === 'random'){
        const first = typeof weatherRaw.initial === 'string' && WEATHER_NAME.test(weatherRaw.initial) ? weatherRaw.initial : pickWeighted(types, Math.random(), null);
        if(first !== null) applyWeather(first);
        scheduleNextDraw();
    }else{
        tickSchedule();
    }
}

// Running rounds pick up new speeds and weights at once: the clock is set again at the new speed and the weather
// timer restarts with the new weights and window.
vimp.on('tunablesChanged', (keys) => {
    if(keys.some((key) => key === 'world.time.daySpeed' || key === 'world.time.nightSpeed')){
        clock.daySpeed = tunedSpeed('daySpeed', timeRaw.daySpeed === undefined ? 20 : timeRaw.daySpeed);
        clock.nightSpeed = tunedSpeed('nightSpeed', timeRaw.nightSpeed === undefined ? 60 : timeRaw.nightSpeed);
        if(!frozen) setClock(gameNow());
    }
    if(keys.some((key) => key.startsWith('world.weather.'))){
        types = readTypes();
        for(const [name] of types) allowed.set(name.toLowerCase(), name);
        scheduleNextDraw();
    }
});

setInterval(() => {
    tickClock();
    tickSchedule();
}, 1000);
setInterval(saveClock, 30000);

vimp.on('resourceStop', (name) => {
    if(name === vimp.resource.name) saveClock();
});
