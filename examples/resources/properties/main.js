// Properties: buyable garages and apartments. Ownership is kept per player name in vimp.storage ("p:<name>").
//
// Money goes through the economy resource:
//   properties -> economy:spend(requestId, name, amount) -> economy:spent | economy:denied
//   refunds    -> economy:add(name, amount, 0)
// Events in:  property:query(name)               ask for the state of a player (the garage resource does)
// Events out: property:state(name, [{ id, name, kind, slots }])   after every change of what a player owns
const raw = vimp.getConfig() || {};
const num = (value, fallback, min, max) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);
const config = {
    currency: typeof raw.currency === 'string' ? raw.currency.slice(0, 4) : '$',
    sellRatio: num(raw.sellRatio, 0.5, 0, 1),
    maxPerPlayer: Math.floor(num(raw.maxPerPlayer, 4, 1, 19)),
    entranceRadius: num(raw.entranceRadius, 3, 0.5, 50),
    hintRadius: num(raw.hintRadius, 12, 1, 100),
    interiorRadius: num(raw.interiorRadius, 80, 5, 1000),
    timeoutMs: num(raw.timeoutMs, 3000, 200, 30000),
    rentPeriodMs: num(raw.rentPeriodMs, 3600000, 1000, 30 * 86400000),
    rentMaxMissed: Math.floor(num(raw.rentMaxMissed, 3, 1, 20)),
    rentCheckMs: num(raw.rentCheckMs, 10000, 100, 600000)
};
const EXPIRE_MS = 60000;
const KINDS = ['garage', 'apartment'];
const idRule = /^[A-Za-z0-9_-]{1,32}$/;

// ---- catalogue ----------------------------------------------------------------------------------------------------

const isPoint = (value, min, max) => Array.isArray(value) && value.length >= min && value.length <= max && value.every((n) => typeof n === 'number' && Number.isFinite(n));

const catalogue = [];
for(const entry of Array.isArray(raw.properties) ? raw.properties : []){
    const ok = entry !== null && typeof entry === 'object'
        && typeof entry.id === 'string' && idRule.test(entry.id) && !catalogue.some((other) => other.id === entry.id)
        && typeof entry.name === 'string' && entry.name.length > 0
        && KINDS.includes(entry.kind)
        && Number.isSafeInteger(entry.price) && entry.price > 0
        && isPoint(entry.entrance, 3, 4) && isPoint(entry.exit, 3, 4);
    if(!ok){
        console.warn('ignored a bad property entry: ' + JSON.stringify(entry));
        continue;
    }
    catalogue.push({
        id: entry.id,
        name: entry.name.slice(0, 40),
        kind: entry.kind,
        price: entry.price,
        rent: Number.isSafeInteger(entry.rent) && entry.rent > 0 ? entry.rent : 0,
        slots: Number.isSafeInteger(entry.slots) && entry.slots >= 0 ? Math.min(entry.slots, 20) : (entry.kind === 'garage' ? 4 : 1),
        entrance: entry.entrance.slice(0, 3),
        entranceHeading: entry.entrance[3],
        exit: entry.exit.slice(0, 3),
        exitHeading: entry.exit[3]
    });
}
if(catalogue.length > 19) console.warn('only the first 19 properties are used');
catalogue.length = Math.min(catalogue.length, 19);
const byId = new Map(catalogue.map((property) => [property.id, property]));

// ---- state --------------------------------------------------------------------------------------------------------

// records: player name -> { props: { <id>: { locked, guests, due, missed } } }
const records = new Map();
const owners = new Map();
const inside = new Map();
const pending = new Map();
const busy = new Map();
const reserved = new Map();
const context = new Map();
const hints = new Map();
const KEY = 'p:';
const boot = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
let sequence = 0;

for(const key of vimp.storage.keys()){
    if(!key.startsWith(KEY)) continue;
    const value = vimp.storage.get(key);
    if(value === null || typeof value !== 'object' || value.props === null || typeof value.props !== 'object') continue;
    const name = key.slice(KEY.length);
    const record = { props: {} };
    for(const [id, state] of Object.entries(value.props)){
        if(!byId.has(id) || owners.has(id) || state === null || typeof state !== 'object') continue;
        record.props[id] = {
            locked: state.locked === true,
            guests: Array.isArray(state.guests) ? state.guests.filter((guest) => typeof guest === 'string').slice(0, 10) : [],
            due: typeof state.due === 'number' ? state.due : 0,
            missed: Number.isSafeInteger(state.missed) ? state.missed : 0
        };
        owners.set(id, name);
    }
    records.set(name, record);
}

const save = (name) => {
    const record = records.get(name);
    if(record === undefined) return;
    if(Object.keys(record.props).length === 0){
        records.delete(name);
        vimp.storage.delete(KEY + name);
    }else vimp.storage.set(KEY + name, record);
};

const money = (value) => config.currency + String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const exact = (name) => vimp.players().find((player) => player.name === name);
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
const refundOf = (property) => Math.floor(property.price * config.sellRatio);
const ownedBy = (name) => Object.keys((records.get(name) || { props: {} }).props).map((id) => byId.get(id));
const stateOf = (name, id) => (records.get(name) || { props: {} }).props[id];
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const announce = (name) => {
    vimp.emit('property:state', name, ownedBy(name).map((property) => ({ id: property.id, name: property.name, kind: property.kind, slots: property.slots })));
};

// Only the owner and invited players use a property; a locked one is owner only.
const canUse = (name, property) => {
    const owner = owners.get(property.id);
    if(owner === undefined) return false;
    if(owner === name) return true;
    const state = stateOf(owner, property.id);
    return state !== undefined && !state.locked && state.guests.some((guest) => same(guest, name));
};

const describe = (property) => {
    const owner = owners.get(property.id);
    const status = owner === undefined ? money(property.price) : 'owned by ' + owner;
    return (property.name + ' (' + property.kind + ') - ' + status).slice(0, 80);
};

// ---- entering and leaving -----------------------------------------------------------------------------------------

const enter = (player, property) => {
    if(player.dead){
        player.message('You cannot do that while dead.');
        return;
    }
    if(!canUse(player.name, property)){
        player.message(owners.has(property.id) ? property.name + ' is private. Ask ' + owners.get(property.id) + ' for an invitation.' : property.name + ' is for sale.');
        return;
    }
    inside.set(player.name, property.id);
    player.teleport(...property.exit, property.exitHeading);
    player.ui.toast('Welcome to ' + property.name, 2500, '4ade80ff');
};

const leave = (player) => {
    const property = byId.get(inside.get(player.name));
    inside.delete(player.name);
    if(property === undefined) return false;
    player.teleport(...property.entrance, property.entranceHeading);
    return true;
};

const nearEntrance = (player, radius) => {
    if(player.position === null) return undefined;
    let best;
    let bestDistance = radius;
    for(const property of catalogue){
        const d = distance(player.position, property.entrance);
        if(d <= bestDistance){
            best = property;
            bestDistance = d;
        }
    }
    return best;
};

// ---- buying and selling -------------------------------------------------------------------------------------------

const release = (request) => {
    if(busy.get(request.name) === request.id) busy.delete(request.name);
};

const buy = (player, property) => {
    if(owners.has(property.id) || reserved.has(property.id)){
        player.message(property.name + ' is not for sale.');
        return;
    }
    if(busy.has(player.name)){
        player.message('Your last purchase is still being processed.');
        return;
    }
    if(ownedBy(player.name).length >= config.maxPerPlayer){
        player.message('You already own ' + config.maxPerPlayer + ' properties. Sell one first.');
        return;
    }
    const request = { id: 'prop:' + boot + ':' + (++sequence), name: player.name, property, kind: 'buy', late: false };
    pending.set(request.id, request);
    busy.set(player.name, request.id);
    reserved.set(property.id, request.id);
    setTimeout(() => {
        if(!pending.has(request.id)) return;
        request.late = true;
        release(request);
        const who = exact(request.name);
        if(who !== undefined) who.message('The bank is not answering. If you are charged, ' + property.name + ' will still be yours.');
        setTimeout(() => {
            if(pending.delete(request.id) && reserved.get(property.id) === request.id) reserved.delete(property.id);
        }, EXPIRE_MS);
    }, config.timeoutMs);
    vimp.emit('economy:spend', request.id, player.name, property.price);
};

const grant = (name, property, now) => {
    const record = records.get(name) || { props: {} };
    record.props[property.id] = { locked: false, guests: [], due: property.rent > 0 ? now + config.rentPeriodMs : 0, missed: 0 };
    records.set(name, record);
    owners.set(property.id, name);
    save(name);
    announce(name);
};

const revoke = (name, property) => {
    const record = records.get(name);
    if(record === undefined || record.props[property.id] === undefined) return false;
    delete record.props[property.id];
    owners.delete(property.id);
    for(const [who, id] of Array.from(inside)){
        if(id !== property.id) continue;
        const player = exact(who);
        if(player !== undefined) leave(player);
        else inside.delete(who);
    }
    save(name);
    announce(name);
    return true;
};

const sell = (player, property) => {
    if(owners.get(property.id) !== player.name){
        player.message('You do not own ' + property.name + '.');
        return;
    }
    const refund = refundOf(property);
    revoke(player.name, property);
    if(refund > 0) vimp.emit('economy:add', player.name, refund, 0);
    player.message('Sold ' + property.name + ' for ' + money(refund) + '.');
    player.ui.toast('Sold ' + property.name, 3000, 'ffd24dff');
};

vimp.on('economy:spent', (requestId, name) => {
    const request = pending.get(requestId);
    if(request === undefined || request.name !== name) return;
    pending.delete(requestId);
    release(request);
    const property = request.property;
    if(reserved.get(property.id) === requestId) reserved.delete(property.id);
    if(request.kind === 'rent'){
        const state = stateOf(name, property.id);
        if(state !== undefined){
            state.missed = 0;
            save(name);
        }
        const who = exact(name);
        if(who !== undefined) who.message('Rent for ' + property.name + ' paid: ' + money(property.rent) + '.');
        return;
    }
    // Charged. Normally the property is still free (it was reserved); if not, give the money back.
    if(owners.has(property.id) || ownedBy(name).length >= config.maxPerPlayer){
        console.warn(name + ' was charged for ' + property.name + ' but it cannot be granted, refunding');
        vimp.emit('economy:add', name, property.price, 0);
        return;
    }
    grant(name, property, Date.now());
    const player = exact(name);
    if(player !== undefined){
        player.message('You bought ' + property.name + ' for ' + money(property.price) + '.');
        player.ui.toast('Bought ' + property.name, 3000, '4ade80ff');
    }
});

vimp.on('economy:denied', (requestId, name) => {
    const request = pending.get(requestId);
    if(request === undefined || request.name !== name) return;
    pending.delete(requestId);
    release(request);
    const property = request.property;
    if(reserved.get(property.id) === requestId) reserved.delete(property.id);
    const player = exact(name);
    if(request.kind === 'rent'){
        const state = stateOf(name, property.id);
        if(state === undefined) return;
        state.missed++;
        if(state.missed >= config.rentMaxMissed){
            revoke(name, property);
            if(player !== undefined) player.message(property.name + ' was repossessed: the rent was not paid ' + config.rentMaxMissed + ' times.');
            return;
        }
        save(name);
        if(player !== undefined) player.message('You could not pay the rent of ' + property.name + ' (' + money(property.rent) + '). Missed ' + state.missed + ' of ' + config.rentMaxMissed + '.');
        return;
    }
    if(player !== undefined){
        player.message('You cannot afford ' + property.name + ' (' + money(property.price) + ').');
        player.ui.toast('Not enough money', 2500, 'f87171ff');
    }
});

// Rent: an owner who is online pays `rent` once per period. The next due time is set when the request is made, so a
// slow bank never produces a second request for the same period.
const collectRent = () => {
    const now = Date.now();
    for(const player of vimp.players()){
        for(const property of ownedBy(player.name)){
            const state = stateOf(player.name, property.id);
            if(property.rent === 0 || state === undefined || state.due > now) continue;
            const request = { id: 'prop:' + boot + ':' + (++sequence), name: player.name, property, kind: 'rent', late: false };
            pending.set(request.id, request);
            setTimeout(() => pending.delete(request.id), EXPIRE_MS);
            state.due = now + config.rentPeriodMs;
            save(player.name);
            vimp.emit('economy:spend', request.id, player.name, property.rent);
        }
    }
};
setInterval(collectRent, config.rentCheckMs);

// ---- guests -------------------------------------------------------------------------------------------------------

const expel = (name, property) => {
    if(inside.get(name) !== property.id) return;
    const player = exact(name);
    if(player !== undefined){
        leave(player);
        player.message('You are no longer allowed in ' + property.name + '.');
    }else inside.delete(name);
};

const invite = (player, property, targetName) => {
    const target = vimp.getPlayer(targetName);
    if(target === undefined) return player.message('No such player online.');
    if(target.name === player.name) return player.message('The property is already yours.');
    const state = stateOf(player.name, property.id);
    if(state.guests.some((guest) => same(guest, target.name))) return player.message(target.name + ' is already invited.');
    if(state.guests.length >= 10) return player.message('At most 10 guests per property.');
    state.guests.push(target.name);
    save(player.name);
    player.message('Invited ' + target.name + ' to ' + property.name + '.');
    target.message(player.name + ' invited you to ' + property.name + '. Go to its entrance and use /property enter.');
};

const kick = (player, property, targetName) => {
    const state = stateOf(player.name, property.id);
    const guest = state.guests.find((entry) => same(entry, targetName)) || state.guests.find((entry) => entry.toLowerCase().startsWith(String(targetName).toLowerCase()));
    if(guest === undefined) return player.message(targetName + ' is not on the guest list.');
    state.guests = state.guests.filter((entry) => entry !== guest);
    save(player.name);
    expel(guest, property);
    player.message('Removed ' + guest + ' from ' + property.name + '.');
};

const toggleLock = (player, property) => {
    const state = stateOf(player.name, property.id);
    state.locked = !state.locked;
    save(player.name);
    if(state.locked) for(const [who] of Array.from(inside)) if(who !== player.name) expel(who, property);
    player.message(property.name + ' is ' + (state.locked ? 'locked: only you can enter.' : 'unlocked: you and your guests can enter.'));
};

// ---- menus --------------------------------------------------------------------------------------------------------

const openMain = (player) => player.ui.menu('prop.main', 'Properties', ['Properties for sale', 'My properties', 'Enter or leave here', 'Close']);

const openList = (player, selected) => {
    const items = catalogue.map(describe);
    items.push('Back');
    player.ui.menu('prop.list', 'Properties', items, selected);
};

const openMine = (player) => {
    const mine = ownedBy(player.name);
    if(mine.length === 0){
        player.message('You own no property. Open /property and pick one from the list.');
        return;
    }
    const items = mine.map((property) => (property.name + ' (' + property.slots + ' slots)').slice(0, 80));
    items.push('Back');
    player.ui.menu('prop.mine', 'My properties', items);
};

const openManage = (player, property) => {
    context.set(player.name, property.id);
    const state = stateOf(player.name, property.id);
    player.ui.menu('prop.manage', property.name, [
        inside.get(player.name) === property.id ? 'Leave' : 'Enter',
        'Teleport to the entrance',
        state.locked ? 'Unlock' : 'Lock',
        'Sell for ' + money(refundOf(property)),
        'Guests: ' + (state.guests.join(', ') || 'none') + ' (/property invite|kick <name>)',
        'Back'
    ]);
};

const hereAction = (player) => {
    if(inside.has(player.name)){
        leave(player);
        return;
    }
    const property = nearEntrance(player, config.entranceRadius);
    if(property === undefined) return player.message('You are not at the entrance of a property.');
    enter(player, property);
};

vimp.on('playerUiEvent', (player, id, item, closed) => {
    if(closed === true || item === null || item === undefined || typeof id !== 'string' || !id.startsWith('prop.')) return;
    if(id === 'prop.main'){
        if(item === 0) openList(player, 0);
        else if(item === 1) openMine(player);
        else if(item === 2) hereAction(player);
        return;
    }
    if(id === 'prop.list'){
        const property = catalogue[item];
        if(property === undefined) return openMain(player);
        if(owners.get(property.id) === player.name) return openManage(player, property);
        buy(player, property);
        return;
    }
    if(id === 'prop.mine'){
        const property = ownedBy(player.name)[item];
        if(property === undefined) return openMain(player);
        openManage(player, property);
        return;
    }
    if(id === 'prop.manage'){
        const property = byId.get(context.get(player.name));
        if(property === undefined || owners.get(property.id) !== player.name) return;
        if(item === 0){
            if(inside.get(player.name) === property.id) leave(player);
            else enter(player, property);
        }else if(item === 1) player.teleport(...property.entrance, property.entranceHeading);
        else if(item === 2){
            toggleLock(player, property);
            openManage(player, property);
        }else if(item === 3) sell(player, property);
        else if(item === 5) openMine(player);
    }
});

// ---- commands -----------------------------------------------------------------------------------------------------

// The property a command is about: an explicit id, the one the player is in or at, or their only one.
const target = (player, id, mustOwn) => {
    let property;
    if(id !== undefined) property = byId.get(id);
    else{
        property = byId.get(inside.get(player.name)) || nearEntrance(player, config.entranceRadius);
        if(property === undefined || (mustOwn && owners.get(property.id) !== player.name)){
            const mine = ownedBy(player.name);
            property = mine.length === 1 ? mine[0] : undefined;
        }
    }
    if(property === undefined){
        player.message(id === undefined ? 'Say which property: add its id (see /property list).' : 'Unknown property "' + id + '".');
        return undefined;
    }
    if(mustOwn && owners.get(property.id) !== player.name){
        player.message('You do not own ' + property.name + '.');
        return undefined;
    }
    return property;
};

const commandProperty = (player, args) => {
    const sub = (args[0] || '').toLowerCase();
    if(sub === '') return openMain(player);
    if(sub === 'list'){
        player.message('Properties:');
        for(const property of catalogue) player.message('[' + property.id + '] ' + describe(property) + ', ' + property.slots + ' slots' + (property.rent > 0 ? ', rent ' + money(property.rent) : ''));
        return;
    }
    if(sub === 'mine'){
        const mine = ownedBy(player.name);
        if(mine.length === 0) return player.message('You own no property.');
        for(const property of mine) player.message('[' + property.id + '] ' + property.name + ' - sells for ' + money(refundOf(property)));
        return;
    }
    if(sub === 'buy'){
        const property = byId.get(args[1]);
        if(property === undefined) return player.message('Usage: /property buy <id>  (ids: /property list)');
        return buy(player, property);
    }
    if(sub === 'sell'){
        const property = target(player, args[1], true);
        if(property !== undefined) sell(player, property);
        return;
    }
    if(sub === 'enter') return hereAction(player);
    if(sub === 'leave'){
        if(!leave(player)) player.message('You are not inside a property.');
        return;
    }
    if(sub === 'goto' || sub === 'tp'){
        const property = target(player, args[1], true);
        if(property !== undefined) player.teleport(...property.entrance, property.entranceHeading);
        return;
    }
    if(sub === 'lock' || sub === 'unlock'){
        const property = target(player, args[1], true);
        if(property !== undefined) toggleLock(player, property);
        return;
    }
    if(sub === 'invite' || sub === 'kick'){
        if(args[1] === undefined) return player.message('Usage: /property ' + sub + ' <player> [property id]');
        const property = target(player, args[2], true);
        if(property === undefined) return;
        if(sub === 'invite') invite(player, property, args[1]);
        else kick(player, property, args[1]);
        return;
    }
    if(sub === 'guests'){
        const property = target(player, args[1], true);
        if(property !== undefined) player.message(property.name + ' guests: ' + (stateOf(player.name, property.id).guests.join(', ') || 'none'));
        return;
    }
    player.message('Usage: /property [list|mine|buy <id>|sell [id]|enter|leave|goto [id]|lock [id]|invite <player> [id]|kick <player> [id]|guests [id]]');
};

vimp.registerCommand('property', commandProperty, { help: 'buy, sell and use garages and apartments (/property list)' });
vimp.registerCommand('props', commandProperty, { help: 'same as /property' });

// ---- tick: entrances, hints, the instance rule ---------------------------------------------------------------------

const setHint = (player, text) => {
    if(hints.get(player.id) === text) return;
    if(text === null){
        player.ui.remove('prop.hint');
        hints.delete(player.id);
        return;
    }
    player.ui.set('prop.hint', { k: 'text', x: 0.5, y: 0.86, text, size: 0.02, align: 'c', color: 'ffd24dff' });
    hints.set(player.id, text);
};

vimp.on('tick', () => {
    for(const player of vimp.players()){
        if(player.position === null) continue;
        const where = inside.get(player.name);
        if(where !== undefined){
            const property = byId.get(where);
            // the rule is checked again every tick (a kick or a lock while inside); a player who went far away is out
            if(property === undefined || !canUse(player.name, property)){
                leave(player);
                player.message('You are no longer allowed there.');
                continue;
            }
            if(distance(player.position, property.exit) > config.interiorRadius){
                inside.delete(player.name);
                continue;
            }
            setHint(player, distance(player.position, property.exit) < config.entranceRadius * 2 ? property.name + ': /property leave' : null);
            continue;
        }
        const property = nearEntrance(player, config.hintRadius);
        if(property === undefined){
            setHint(player, null);
            continue;
        }
        const close = distance(player.position, property.entrance) <= config.entranceRadius;
        const owner = owners.get(property.id);
        let text = property.name;
        if(owner === undefined) text += ' - for sale ' + money(property.price) + ': /property buy ' + property.id;
        else if(!close) text += ' - ' + (canUse(player.name, property) ? 'come closer to enter' : 'private');
        else text += canUse(player.name, property) ? ': /property enter' : ' - private';
        setHint(player, text);
    }
});

// ---- players and lifecycle ----------------------------------------------------------------------------------------

vimp.on('property:query', (name) => {
    if(typeof name === 'string') announce(name);
});

vimp.on('playerJoin', (player) => announce(player.name));

vimp.on('playerLeave', (player) => {
    inside.delete(player.name);
    busy.delete(player.name);
    hints.delete(player.id);
    context.delete(player.name);
});

vimp.on('resourceStart', (name) => {
    if(name !== vimp.resource.name) return;
    for(const player of vimp.players()) announce(player.name);
});
