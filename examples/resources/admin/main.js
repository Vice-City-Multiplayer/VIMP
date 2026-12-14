const DEFAULTS = {
    roles: { admin: [], mod: [] },
    chat: { maxMessages: 5, windowMs: 5000, repeatLimit: 2, repeatWindowMs: 15000, exemptStaff: true, blockedWords: [] },
    defaults: { reason: 'No reason given', tpOffset: 1.5 }
};

const loaded = vimp.getConfig() || {};
const config = {
    roles: Object.assign({}, DEFAULTS.roles, loaded.roles),
    chat: Object.assign({}, DEFAULTS.chat, loaded.chat),
    defaults: Object.assign({}, DEFAULTS.defaults, loaded.defaults)
};

const ROLE_NAMES = ['admin', 'mod', 'player'];

const key = (name) => String(name).toLowerCase();
const list = (value) => (Array.isArray(value) ? value.map(key) : []);
const admins = list(config.roles.admin);
const mods = list(config.roles.mod);

const table = (name) => vimp.storage.get(name) || {};

const roleOf = (name) => {
    const override = table('roles')[key(name)];
    if(override === 'player') return null;
    if(override === 'admin' || override === 'mod') return override;
    if(admins.includes(key(name))) return 'admin';
    if(mods.includes(key(name))) return 'mod';
    return null;
};

const minutesText = (until) => {
    if(until === null) return 'permanently';
    return 'for another ' + Math.max(1, Math.ceil((until - Date.now()) / 60000)) + ' min';
};

const log = (actor, text) => {
    console.log('[staff] ' + actor.name + ' (' + roleOf(actor.name) + ') ' + text);
};

// A record is active until its expiry; expired records are dropped on read.
const active = (tableName, name) => {
    const all = table(tableName);
    const entry = all[key(name)];
    if(entry === undefined) return null;
    if(entry.until !== null && entry.until <= Date.now()){
        delete all[key(name)];
        vimp.storage.set(tableName, all);
        return null;
    }
    return entry;
};

const remember = (tableName, name, entry) => {
    const all = table(tableName);
    all[key(name)] = entry;
    vimp.storage.set(tableName, all);
};

const forget = (tableName, name) => {
    const all = table(tableName);
    if(all[key(name)] === undefined) return false;
    delete all[key(name)];
    vimp.storage.set(tableName, all);
    return true;
};

const untilOf = (minutes) => (minutes === null ? null : Date.now() + minutes * 60000);

const parseMinutes = (word) => {
    if(word === undefined || !/^[0-9]+$/.test(word)) return undefined;
    const minutes = Number(word);
    return minutes > 0 && minutes <= 525600 ? minutes : undefined;
};

// Wraps a staff command: checks the role, then hands over the arguments.
const staffCommand = (name, help, usage, handler) => {
    vimp.registerCommand(name, (player, args) => {
        if(roleOf(player.name) === null) return player.message('You have no permission to use /' + name + '.');
        handler(player, args, usage);
    }, { help });
};

const target = (player, args, usage) => {
    if(args[0] === undefined){
        player.message('Usage: ' + usage);
        return null;
    }
    const found = vimp.getPlayer(args[0]);
    if(found === undefined){
        player.message('No player matches "' + args[0] + '".');
        return null;
    }
    return found;
};

// A mod may not act on an admin; nobody acts on themselves.
const allowed = (player, name, verb) => {
    if(key(player.name) === key(name)){
        player.message('You cannot ' + verb + ' yourself.');
        return false;
    }
    if(roleOf(name) === 'admin' && roleOf(player.name) !== 'admin'){
        player.message('You cannot ' + verb + ' ' + name + ': admins are protected.');
        return false;
    }
    return true;
};

const reasonFrom = (words) => (words.length > 0 ? words.join(' ').slice(0, 120) : config.defaults.reason);

staffCommand('kick', 'kick a player: /kick <player> [reason]', '/kick <player> [reason]', (player, args, usage) => {
    const victim = target(player, args, usage);
    if(victim === null || !allowed(player, victim.name, 'kick')) return;
    const reason = reasonFrom(args.slice(1));
    log(player, 'kicked ' + victim.name + ': ' + reason);
    vimp.broadcast(victim.name + ' was kicked: ' + reason);
    victim.kick('Kicked: ' + reason);
});

staffCommand('ban', 'ban by name: /ban <player> [minutes] [reason]', '/ban <player> [minutes] [reason]', (player, args, usage) => {
    if(args[0] === undefined) return player.message('Usage: ' + usage);
    const online = vimp.getPlayer(args[0]);
    const name = online === undefined ? args[0] : online.name;
    if(!allowed(player, name, 'ban')) return;
    const minutes = parseMinutes(args[1]);
    const reason = reasonFrom(minutes === undefined ? args.slice(1) : args.slice(2));
    const until = untilOf(minutes === undefined ? null : minutes);
    remember('bans', name, { name, reason, by: player.name, until });
    log(player, 'banned ' + name + ' ' + minutesText(until) + ': ' + reason);
    player.message(name + ' is banned ' + minutesText(until) + '.');
    if(online !== undefined) online.kick('Banned ' + minutesText(until) + ': ' + reason);
});

staffCommand('unban', 'lift a ban: /unban <name>', '/unban <name>', (player, args, usage) => {
    if(args[0] === undefined) return player.message('Usage: ' + usage);
    if(!forget('bans', args[0])) return player.message(args[0] + ' is not banned.');
    log(player, 'unbanned ' + args[0]);
    player.message(args[0] + ' is no longer banned.');
});

staffCommand('mute', 'silence a player: /mute <player> [minutes] [reason]', '/mute <player> [minutes] [reason]', (player, args, usage) => {
    const victim = target(player, args, usage);
    if(victim === null || !allowed(player, victim.name, 'mute')) return;
    const minutes = parseMinutes(args[1]);
    const reason = reasonFrom(minutes === undefined ? args.slice(1) : args.slice(2));
    const until = untilOf(minutes === undefined ? null : minutes);
    remember('mutes', victim.name, { name: victim.name, reason, by: player.name, until });
    log(player, 'muted ' + victim.name + ' ' + minutesText(until) + ': ' + reason);
    player.message(victim.name + ' is muted ' + minutesText(until) + '.');
    victim.message('You were muted ' + minutesText(until) + ': ' + reason);
});

staffCommand('unmute', 'let a player talk again: /unmute <player>', '/unmute <player>', (player, args) => {
    if(args[0] === undefined) return player.message('Usage: /unmute <player>');
    const online = vimp.getPlayer(args[0]);
    const name = online === undefined ? args[0] : online.name;
    if(!forget('mutes', name)) return player.message(name + ' is not muted.');
    log(player, 'unmuted ' + name);
    player.message(name + ' can talk again.');
    if(online !== undefined) online.message('You can talk again.');
});

const moveTo = (who, where) => {
    if(where.position === null) return false;
    const [x, y, z] = where.position;
    who.teleport(x + Number(config.defaults.tpOffset), y, z, where.heading);
    return true;
};

const goto = (player, args, usage) => {
    const destination = target(player, args, usage);
    if(destination === null) return;
    if(!moveTo(player, destination)) return player.message(destination.name + ' has no known position yet.');
    log(player, 'teleported to ' + destination.name);
    player.message('Teleported to ' + destination.name + '.');
};

staffCommand('tp', 'staff teleport to a player: /tp <player>', '/tp <player>', goto);
staffCommand('goto', 'go to a player: /goto <player>', '/goto <player>', goto);

staffCommand('bring', 'bring a player to you: /bring <player>', '/bring <player>', (player, args, usage) => {
    const victim = target(player, args, usage);
    if(victim === null || !allowed(player, victim.name, 'bring')) return;
    if(!moveTo(victim, player)) return player.message('Your position is not known yet.');
    log(player, 'brought ' + victim.name);
    victim.message(player.name + ' teleported you to them.');
});

vimp.registerCommand('setrole', (player, args) => {
    if(roleOf(player.name) !== 'admin') return player.message('You have no permission to use /setrole.');
    const role = args[1] === undefined ? '' : key(args[1]);
    if(args[0] === undefined || !ROLE_NAMES.includes(role)) return player.message('Usage: /setrole <name> <admin|mod|player>');
    const online = vimp.getPlayer(args[0]);
    const name = online === undefined ? args[0] : online.name;
    remember('roles', name, role);
    log(player, 'set the role of ' + name + ' to ' + role);
    player.message(name + ' is now ' + role + '.');
    if(online !== undefined) online.message('Your role is now ' + role + '.');
}, { help: 'admin only: /setrole <name> <admin|mod|player>' });

vimp.registerCommand('staff', (player) => {
    const online = vimp.players().filter((one) => roleOf(one.name) !== null);
    if(online.length === 0) return player.message('No staff online.');
    player.message('Staff online: ' + online.map((one) => one.name + ' (' + roleOf(one.name) + ')').join(', '));
}, { help: 'list online staff' });

// Ban check on join.
vimp.on('playerJoin', (player) => {
    const ban = active('bans', player.name);
    if(ban === null) return;
    console.log('[staff] refused banned player ' + player.name + ' (' + ban.reason + ')');
    player.kick('Banned ' + minutesText(ban.until) + ': ' + ban.reason);
});

// Chat: mute first, then the spam and word filters.
const history = new Map();

vimp.on('playerLeave', (player) => {
    history.delete(player.id);
});

const normalise = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim();

const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const blocked = (text) => {
    const lower = text.toLowerCase();
    return (Array.isArray(config.chat.blockedWords) ? config.chat.blockedWords : []).find((word) => {
        if(typeof word !== 'string' || word === '') return false;
        return new RegExp('(^|[^a-z0-9])' + escape(word.toLowerCase()) + '($|[^a-z0-9])').test(lower);
    });
};

vimp.on('playerChat', (player, text, cancel) => {
    const mute = active('mutes', player.name);
    if(mute !== null){
        cancel();
        player.message('You are muted ' + minutesText(mute.until) + ': ' + mute.reason);
        return;
    }
    if(config.chat.exemptStaff && roleOf(player.name) !== null) return;

    const word = blocked(text);
    if(word !== undefined){
        cancel();
        player.message('Message blocked: it contains a word that is not allowed.');
        console.log('[chat] blocked a message from ' + player.name + ' (word "' + word + '")');
        return;
    }

    const now = Date.now();
    const sent = (history.get(player.id) || []).filter((entry) => now - entry.at < Math.max(config.chat.windowMs, config.chat.repeatWindowMs));
    const text2 = normalise(text);
    const inWindow = sent.filter((entry) => now - entry.at < config.chat.windowMs).length;
    const repeats = sent.filter((entry) => entry.text === text2 && now - entry.at < config.chat.repeatWindowMs).length;

    if(inWindow >= config.chat.maxMessages){
        cancel();
        player.message('Slow down: at most ' + config.chat.maxMessages + ' messages every ' + Math.round(config.chat.windowMs / 1000) + ' s.');
    }else if(repeats >= config.chat.repeatLimit){
        cancel();
        player.message('Please do not repeat the same message.');
    }else{
        sent.push({ at: now, text: text2 });
    }
    history.set(player.id, sent);
});

// Cross-resource handshake: another resource asks who is staff.
vimp.on('admin:isStaff', (requestId, name) => {
    vimp.emit('admin:staff', requestId, name, roleOf(String(name)));
});
