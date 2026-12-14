// Economy: money, xp and level per player name, kept in vimp.storage.
//
// Events in:  economy:add(name, amount, xp)            credit money and/or xp
//             economy:spend(requestId, name, amount)   answered with economy:spent / economy:denied
//             arena:team(name, team)                   faction label for the /board overlay
// Events out: economy:balance(name, money, level)      after every change
//             economy:spent(requestId, name), economy:denied(requestId, name)
const MAX_MONEY = 1e12;
const MAX_XP = 1e9;
const SETTLED_LIMIT = 1000;

const defaults = {
    currency: '$',
    startMoney: 500,
    xpBase: 100,
    maxLevel: 100,
    saveDelayMs: 3000,
    topCount: 5,
    boardRows: 8,
    boardRefreshMs: 2000,
    maxRecords: 8000
};

const pick = (value, fallback, min, max) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);
const raw = vimp.getConfig() || {};
// Balance numbers can be changed live in tunables.json (economy.<key>); config.json is the fallback.
const tuned = (key, fallback, min, max) => pick(vimp.tunables.get('economy.' + key), fallback, min, max);
const config = {
    currency: typeof raw.currency === 'string' ? raw.currency.slice(0, 4) : defaults.currency,
    startMoney: Math.floor(pick(raw.startMoney, defaults.startMoney, 0, 1e9)),
    xpBase: Math.floor(pick(raw.xpBase, defaults.xpBase, 1, 1e6)),
    maxLevel: Math.floor(pick(raw.maxLevel, defaults.maxLevel, 1, 1000)),
    saveDelayMs: pick(raw.saveDelayMs, defaults.saveDelayMs, 0, 600000),
    topCount: Math.floor(pick(raw.topCount, defaults.topCount, 1, 10)),
    boardRows: Math.floor(pick(raw.boardRows, defaults.boardRows, 1, 10)),
    boardRefreshMs: pick(raw.boardRefreshMs, defaults.boardRefreshMs, 250, 60000),
    maxRecords: Math.floor(pick(raw.maxRecords, defaults.maxRecords, 10, 10000)),
    payMin: Math.floor(pick(raw.payMin, 1, 1, MAX_MONEY)),
    payMax: Math.floor(pick(raw.payMax, MAX_MONEY, 1, MAX_MONEY))
};

const startMoney = () => Math.floor(tuned('startMoney', config.startMoney, 0, 1e9));
const xpBase = () => Math.floor(tuned('xpBase', config.xpBase, 1, 1e6));
const payMin = () => Math.floor(tuned('payMin', config.payMin, 1, MAX_MONEY));
const payMax = () => Math.floor(tuned('payMax', config.payMax, 1, MAX_MONEY));

// ---- pure helpers -------------------------------------------------------------------------------------------------

// Total xp needed to reach a level: xpBase * (level - 1) ^ 2, so level 1 starts at 0 xp.
const xpFor = (level) => xpBase() * (level - 1) * (level - 1);

const levelOf = (xp) => {
    let level = Math.min(config.maxLevel, 1 + Math.floor(Math.sqrt(xp / xpBase())));
    while(level < config.maxLevel && xpFor(level + 1) <= xp) level++;
    while(level > 1 && xpFor(level) > xp) level--;
    return level;
};

// Fraction (0..1) of the way from the current level to the next one.
const progressOf = (xp) => {
    const level = levelOf(xp);
    if(level >= config.maxLevel) return 1;
    const from = xpFor(level);
    return (xp - from) / (xpFor(level + 1) - from);
};

// A non-negative whole number, anything else counts as 0.
const whole = (value) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

const isAmount = (value) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= MAX_MONEY;

const format = (money) => config.currency + String(money).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// ---- state --------------------------------------------------------------------------------------------------------

const records = new Map();
const online = new Set();
const factions = new Map();
const settled = new Map();
const dirty = new Set();
const viewers = new Map();
let saveTimer = null;
let boardTimer = null;

const KEY = 'p:';

for(const key of vimp.storage.keys()){
    if(!key.startsWith(KEY)) continue;
    const value = vimp.storage.get(key);
    if(value === null || typeof value !== 'object') continue;
    records.set(key.slice(KEY.length), { money: whole(value.money), xp: whole(value.xp) });
}

const save = (name) => {
    const record = records.get(name);
    if(record !== undefined) vimp.storage.set(KEY + name, { money: record.money, xp: record.xp });
};

const flush = () => {
    if(saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = null;
    for(const name of dirty) save(name);
    dirty.clear();
};

const markDirty = (name) => {
    dirty.add(name);
    if(saveTimer === null) saveTimer = setTimeout(flush, config.saveDelayMs);
};

const flushOne = (name) => {
    if(dirty.delete(name)) save(name);
};

const evict = () => {
    let worst = null;
    let worstScore = Infinity;
    for(const [name, record] of records){
        if(online.has(name)) continue;
        const score = record.money + record.xp;
        if(score < worstScore){
            worst = name;
            worstScore = score;
        }
    }
    if(worst === null) return false;
    records.delete(worst);
    dirty.delete(worst);
    vimp.storage.delete(KEY + worst);
    return true;
};

const ensure = (name) => {
    let record = records.get(name);
    if(record !== undefined) return record;
    if(records.size >= config.maxRecords && !evict()) return undefined;
    record = { money: startMoney(), xp: 0 };
    records.set(name, record);
    markDirty(name);
    return record;
};

// ---- HUD and board ------------------------------------------------------------------------------------------------

const playerOf = (name) => vimp.getPlayer(name);

const drawHud = (player) => {
    const record = records.get(player.name);
    if(record === undefined) return;
    player.ui.set('eco.back', { k: 'rect', x: 0.012, y: 0.012, w: 0.16, h: 0.075, color: '000000a0' });
    player.ui.set('eco.money', { k: 'text', x: 0.02, y: 0.018, text: format(record.money), size: 0.024, color: 'ffd24dff' });
    player.ui.set('eco.level', { k: 'text', x: 0.02, y: 0.046, text: 'Level ' + levelOf(record.xp), size: 0.016 });
    player.ui.set('eco.xp', { k: 'bar', x: 0.02, y: 0.07, w: 0.144, h: 0.008, v: progressOf(record.xp), color: '4ade80ff' });
};

const COLUMNS = [['name', 0.3], ['money', 0.5], ['level', 0.63], ['team', 0.7]];

const boardRows = () => vimp.players()
    .map((player) => ({ player, record: records.get(player.name) }))
    .filter((row) => row.record !== undefined)
    .sort((a, b) => b.record.money - a.record.money || (a.player.name < b.player.name ? -1 : 1))
    .slice(0, config.boardRows);

const clearBoard = (player) => {
    const shown = viewers.get(player.id) || 0;
    player.ui.remove('eco.b.back');
    for(let row = 0; row <= shown; row++) for(const [column] of COLUMNS) player.ui.remove('eco.b.' + row + '.' + column);
};

const drawBoard = (player) => {
    const rows = boardRows();
    const previous = viewers.get(player.id) || 0;
    player.ui.set('eco.b.back', { k: 'rect', x: 0.27, y: 0.2, w: 0.46, h: 0.07 + (rows.length + 1) * 0.03, color: '000000c0' });
    const heads = { name: 'Name', money: 'Money', level: 'Level', team: 'Faction' };
    for(const [column, x] of COLUMNS) player.ui.set('eco.b.0.' + column, { k: 'text', x, y: 0.22, text: heads[column], size: 0.018, color: 'ffd24dff' });
    rows.forEach((row, index) => {
        const values = {
            name: row.player.name,
            money: format(row.record.money),
            level: String(levelOf(row.record.xp)),
            team: factions.get(row.player.name) || '-'
        };
        const y = 0.25 + index * 0.03;
        const color = row.player.id === player.id ? '4ade80ff' : 'ffffffff';
        for(const [column, x] of COLUMNS) player.ui.set('eco.b.' + (index + 1) + '.' + column, { k: 'text', x, y, text: values[column], size: 0.017, color });
    });
    for(let row = rows.length + 1; row <= previous; row++) for(const [column] of COLUMNS) player.ui.remove('eco.b.' + row + '.' + column);
    viewers.set(player.id, rows.length);
};

const refreshBoards = () => {
    for(const id of Array.from(viewers.keys())){
        const player = vimp.getPlayer(id);
        if(player === undefined) viewers.delete(id);
        else drawBoard(player);
    }
    if(viewers.size === 0 && boardTimer !== null){
        clearInterval(boardTimer);
        boardTimer = null;
    }
};

// ---- balance changes ----------------------------------------------------------------------------------------------

const changed = (name, levelBefore) => {
    const record = records.get(name);
    const level = levelOf(record.xp);
    markDirty(name);
    vimp.emit('economy:balance', name, record.money, level);
    const player = playerOf(name);
    if(player === undefined || !online.has(name)) return;
    drawHud(player);
    if(level > levelBefore) player.ui.toast('Level up! You are level ' + level, 4000, '4ade80ff');
};

const credit = (name, money, xp) => {
    const record = records.get(name);
    if(record === undefined) return false;
    const gain = whole(money);
    const exp = whole(xp);
    if(gain === 0 && exp === 0) return false;
    const before = levelOf(record.xp);
    record.money = Math.min(MAX_MONEY, record.money + gain);
    record.xp = Math.min(MAX_XP, record.xp + exp);
    changed(name, before);
    return true;
};

const settle = (requestId, name, amount, ok) => {
    settled.set(requestId, { name, amount, ok });
    if(settled.size > SETTLED_LIMIT) settled.delete(settled.keys().next().value);
    vimp.emit(ok ? 'economy:spent' : 'economy:denied', requestId, name);
};

vimp.on('economy:add', (name, amount, xp) => {
    if(typeof name !== 'string') return;
    credit(name, amount, xp);
});

vimp.on('economy:spend', (requestId, name, amount) => {
    if(typeof requestId !== 'string' && typeof requestId !== 'number') return;
    const id = String(requestId);
    const known = settled.get(id);
    // The same request id is never charged twice: a repeat gets the first answer again.
    if(known !== undefined){
        if(known.name === name && known.amount === amount) vimp.emit(known.ok ? 'economy:spent' : 'economy:denied', id, name);
        else vimp.emit('economy:denied', id, name);
        return;
    }
    const record = typeof name === 'string' ? records.get(name) : undefined;
    if(record === undefined || !isAmount(amount) || record.money < amount){
        settle(id, name, amount, false);
        return;
    }
    record.money -= amount;
    settle(id, name, amount, true);
    changed(name, levelOf(record.xp));
});

vimp.on('arena:team', (name, team) => {
    if(typeof name !== 'string') return;
    if(team === null || team === undefined || team === '') factions.delete(name);
    else factions.set(name, String(team).slice(0, 16));
});

// ---- players ------------------------------------------------------------------------------------------------------

const join = (player) => {
    const record = ensure(player.name);
    if(record === undefined){
        console.warn('no room for a record for ' + player.name);
        return;
    }
    online.add(player.name);
    vimp.emit('economy:balance', player.name, record.money, levelOf(record.xp));
    drawHud(player);
};

vimp.on('playerJoin', join);

vimp.on('playerLeave', (player) => {
    flushOne(player.name);
    online.delete(player.name);
    factions.delete(player.name);
    viewers.delete(player.id);
});

vimp.on('resourceStart', (name) => {
    if(name !== vimp.resource.name) return;
    for(const player of vimp.players()) join(player);
});

vimp.on('resourceStop', (name) => {
    if(name === vimp.resource.name) flush();
});

// ---- commands -----------------------------------------------------------------------------------------------------

vimp.registerCommand('money', (player) => {
    const record = records.get(player.name);
    if(record === undefined) return player.message('No balance yet.');
    const level = levelOf(record.xp);
    const next = level >= config.maxLevel ? 'max level' : (xpFor(level + 1) - record.xp) + ' xp to level ' + (level + 1);
    player.message('Money ' + format(record.money) + ', level ' + level + ' (' + record.xp + ' xp, ' + next + ')');
}, { help: 'show your money, xp and level' });

vimp.registerCommand('pay', (player, args) => {
    const usage = 'Usage: /pay <player> <amount>';
    const text = args[args.length - 1] || '';
    if(args.length < 2 || !/^[0-9]{1,13}$/.test(text)) return player.message(usage);
    const target = vimp.getPlayer(args.slice(0, -1).join(' '));
    if(target === undefined) return player.message('No such player online.');
    if(target.id === player.id) return player.message('You cannot pay yourself.');
    const amount = Number(text);
    const from = records.get(player.name);
    const to = records.get(target.name);
    if(from === undefined || to === undefined) return player.message('Payment is not available right now.');
    if(!isAmount(amount)) return player.message(usage);
    if(amount < payMin()) return player.message('The smallest payment is ' + format(payMin()) + '.');
    if(amount > payMax()) return player.message('The largest payment is ' + format(payMax()) + '.');
    if(from.money < amount) return player.message('You only have ' + format(from.money) + '.');
    if(to.money + amount > MAX_MONEY) return player.message(target.name + ' cannot hold that much.');
    from.money -= amount;
    to.money += amount;
    changed(player.name, levelOf(from.xp));
    changed(target.name, levelOf(to.xp));
    player.message('You paid ' + format(amount) + ' to ' + target.name + '.');
    target.message(player.name + ' paid you ' + format(amount) + '.');
}, { help: 'send money to a player: /pay <player> <amount>' });

vimp.registerCommand('top', (player) => {
    const list = Array.from(records.entries())
        .sort((a, b) => b[1].money - a[1].money || (a[0] < b[0] ? -1 : 1))
        .slice(0, config.topCount);
    if(list.length === 0) return player.message('Nobody has any money yet.');
    player.message('Richest players:');
    list.forEach(([name, record], index) => player.message((index + 1) + '. ' + name + '  ' + format(record.money) + '  (level ' + levelOf(record.xp) + ')'));
}, { help: 'the richest players' });

vimp.registerCommand('board', (player) => {
    if(viewers.has(player.id)){
        clearBoard(player);
        viewers.delete(player.id);
        return;
    }
    drawBoard(player);
    boardTimer ??= setInterval(refreshBoards, config.boardRefreshMs);
}, { help: 'toggle the overlay with money, level and faction' });

// A tuned xpBase moves every level boundary: redraw the HUDs.
vimp.on('tunablesChanged', (keys) => {
    if(!keys.some((key) => key.startsWith('economy.'))) return;
    for(const player of vimp.players()) if(online.has(player.name)) drawHud(player);
});
