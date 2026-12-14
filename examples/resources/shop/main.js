// Shop: /shop opens a menu with ped models and vehicles. Every purchase is paid through the economy resource:
//   shop -> economy:spend(requestId, name, price)
//   economy -> economy:spent(requestId, name) | economy:denied(requestId, name)
// Each purchase has its own request id and is delivered once, when its first answer arrives.
const raw = vimp.getConfig() || {};
const currency = typeof raw.currency === 'string' ? raw.currency.slice(0, 4) : '$';
const timeoutMs = typeof raw.timeoutMs === 'number' ? Math.min(30000, Math.max(200, raw.timeoutMs)) : 3000;
const setDelayMs = typeof raw.vehicleSetDelayMs === 'number' ? Math.min(10000, Math.max(100, raw.vehicleSetDelayMs)) : 1500;
const setTries = typeof raw.vehicleSetTries === 'number' ? Math.min(20, Math.max(1, Math.floor(raw.vehicleSetTries))) : 6;
// 'spawn' (default) puts the bought vehicle next to the player; 'garage' hands it to the garage resource instead
const vehicleDelivery = raw.vehicleDelivery === 'garage' ? 'garage' : 'spawn';
const EXPIRE_MS = 60000;

const hexRule = /^[0-9a-fA-F]{1,8}$/;
const cleanEntries = (list, kind) => {
    const out = [];
    for(const entry of Array.isArray(list) ? list : []){
        const ok = entry !== null && typeof entry === 'object'
            && typeof entry.name === 'string' && entry.name.length > 0
            && Number.isSafeInteger(entry.price) && entry.price > 0
            && typeof entry.m === 'string' && hexRule.test(entry.m);
        if(!ok){
            console.warn('ignored a bad ' + kind + ' entry: ' + JSON.stringify(entry));
            continue;
        }
        out.push(entry);
    }
    return out.slice(0, 19);
};

const catalogue = {
    models: cleanEntries(raw.models, 'model'),
    vehicles: cleanEntries(raw.vehicles, 'vehicle')
};

const MENUS = {
    'shop.models': { kind: 'models', title: 'Outfits and models' },
    'shop.vehicles': { kind: 'vehicles', title: 'Vehicles' }
};

const boot = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
let sequence = 0;
const pending = new Map();
const busy = new Map();

const money = (value) => currency + String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const exact = (name) => vimp.players().find((player) => player.name === name);

const openMain = (player) => {
    player.ui.menu('shop.main', 'Shop', ['Outfits and models', 'Vehicles', 'Close']);
};

const openList = (player, id, selected) => {
    const menu = MENUS[id];
    const entries = catalogue[menu.kind];
    if(entries.length === 0){
        player.message('Nothing for sale here yet.');
        return;
    }
    const items = entries.map((entry) => (entry.name + ' - ' + money(entry.price)).slice(0, 80));
    items.push('Back');
    player.ui.menu(id, menu.title, items, selected);
};

const deliver = (player, entry, kind) => {
    if(kind === 'models'){
        if(Array.isArray(entry.c) || Array.isArray(entry.p)) player.setLook({ m: entry.m, c: entry.c || [], p: entry.p || [] });
        else player.setModel(entry.m);
        return;
    }
    if(vehicleDelivery === 'garage'){
        // the garage resource stores it; arguments: player, model, colour, plate, price (for a refund if it does not fit), label, rgb
        const set = entry.set || {};
        vimp.emit('shop:vehicle', player.name, entry.m, set.colour === undefined ? null : set.colour, set.plate === undefined ? null : set.plate, entry.price, entry.name, set.rgb === undefined ? null : set.rgb);
        return;
    }
    player.spawnVehicle(entry.m);
    if(entry.set === undefined || entry.set === null) return;
    // The vehicle exists for the server once the client reports it, so apply the options when the player sits in it.
    const name = player.name;
    let tries = 0;
    const apply = () => {
        const current = exact(name);
        if(current === undefined) return;
        if(current.vehicle !== null){
            current.vehicleSet(entry.set);
            return;
        }
        if(++tries < setTries) setTimeout(apply, setDelayMs);
    };
    setTimeout(apply, setDelayMs);
};

const release = (request) => {
    if(busy.get(request.name) === request.id) busy.delete(request.name);
};

const buy = (player, kind, entry, id, index) => {
    if(player.dead){
        player.message('You cannot shop while dead.');
        return;
    }
    if(busy.has(player.name)){
        player.message('Your last purchase is still being processed.');
        return;
    }
    const request = { id: 'shop:' + boot + ':' + (++sequence), name: player.name, kind, entry, menu: id, index, late: false };
    pending.set(request.id, request);
    busy.set(player.name, request.id);
    setTimeout(() => {
        if(!pending.has(request.id)) return;
        request.late = true;
        release(request);
        const who = exact(request.name);
        if(who !== undefined) who.message('The bank is not answering. If you are charged, ' + entry.name + ' will still arrive.');
        setTimeout(() => pending.delete(request.id), EXPIRE_MS);
    }, timeoutMs);
    vimp.emit('economy:spend', request.id, player.name, entry.price);
};

vimp.on('economy:spent', (requestId, name) => {
    const request = pending.get(requestId);
    if(request === undefined || request.name !== name) return;
    pending.delete(requestId);
    release(request);
    const player = exact(name);
    if(player === undefined){
        // charged but gone: give the money back instead of keeping it
        console.warn(name + ' left before getting ' + request.entry.name + ', refunding');
        vimp.emit('economy:add', name, request.entry.price, 0);
        return;
    }
    deliver(player, request.entry, request.kind);
    player.message('Bought ' + request.entry.name + ' for ' + money(request.entry.price) + '.');
    player.ui.toast('Bought ' + request.entry.name, 3000, '4ade80ff');
    if(!request.late) openList(player, request.menu, request.index);
});

vimp.on('economy:denied', (requestId, name) => {
    const request = pending.get(requestId);
    if(request === undefined || request.name !== name) return;
    pending.delete(requestId);
    release(request);
    const player = exact(name);
    if(player === undefined) return;
    player.message('You cannot afford ' + request.entry.name + ' (' + money(request.entry.price) + ').');
    player.ui.toast('Not enough money', 2500, 'f87171ff');
    if(!request.late) openList(player, request.menu, request.index);
});

vimp.on('playerUiEvent', (player, id, item, closed) => {
    if(closed === true || item === null || item === undefined) return;
    if(id === 'shop.main'){
        if(item === 0) openList(player, 'shop.models', 0);
        else if(item === 1) openList(player, 'shop.vehicles', 0);
        return;
    }
    const menu = MENUS[id];
    if(menu === undefined) return;
    const entry = catalogue[menu.kind][item];
    if(entry === undefined){
        openMain(player);
        return;
    }
    buy(player, menu.kind, entry, id, item);
});

vimp.on('playerLeave', (player) => {
    // a pending purchase stays: its answer is refunded when it arrives
    busy.delete(player.name);
});

vimp.registerCommand('shop', (player) => openMain(player), { help: 'open the shop for outfits and vehicles' });
