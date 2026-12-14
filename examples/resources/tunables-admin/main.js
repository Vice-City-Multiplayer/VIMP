// Tunables admin: /tunable list [prefix] | get <key> | set <key> <json>, for staff only.
//
// Reads and writes go through vimp.tunables (see docs/tunables.md): set writes tunables.json atomically and every
// resource gets a tunablesChanged event.
//
// Staff check (see docs/resources-world.md): emit admin:isStaff(requestId, name), wait up to 500 ms for
// admin:staff(requestId, name, role) with role 'admin', 'mod' or null. No answer means no.
const raw = vimp.getConfig() || {};
const rolesRaw = raw.roles || {};
const num = (value, fallback, min, max) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);
const listLines = Math.floor(num(raw.listLines, 12, 1, 30));
const handshakeMs = num(raw.handshakeMs, 500, 50, 500);
const DEFAULT_ROLES = { list: ['admin', 'mod'], get: ['admin', 'mod'], set: ['admin'] };
const roles = (kind) => (Array.isArray(rolesRaw[kind]) ? rolesRaw[kind] : DEFAULT_ROLES[kind]);

const KEY = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;
const USAGE = 'Usage: /tunable list [prefix] | /tunable get <key> | /tunable set <key> <json>';

const show = (value) => {
    const text = JSON.stringify(value);
    return text.length > 90 ? text.slice(0, 87) + '...' : text;
};

// ---- staff handshake ----------------------------------------------------------------------------------------------

const boot = Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
let sequence = 0;
const asking = new Map();

const requireStaff = (player, kind, granted) => {
    const id = 'tunables:' + boot + ':' + (++sequence);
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

const list = (player, prefix) => {
    const all = vimp.tunables.all();
    const keys = Object.keys(all).filter((key) => key.startsWith(prefix)).sort();
    if(keys.length === 0) return player.message(prefix === '' ? 'No tunables are set.' : 'No tunables start with "' + prefix + '".');
    player.message(keys.length + ' tunable(s):');
    for(const key of keys.slice(0, listLines)) player.message(key + ' = ' + show(all[key]));
    if(keys.length > listLines) player.message('... and ' + (keys.length - listLines) + ' more, narrow it with /tunable list <prefix>');
};

vimp.registerCommand('tunable', (player, args) => {
    const word = (args[0] || '').toLowerCase();
    if(word === 'list'){
        const prefix = args[1] === undefined ? '' : String(args[1]);
        if(prefix.length > 128) return player.message(USAGE);
        return requireStaff(player, 'list', () => list(player, prefix));
    }
    if(word === 'get'){
        const key = args[1];
        if(args.length !== 2 || !KEY.test(key) || key.length > 128) return player.message(USAGE);
        return requireStaff(player, 'get', () => {
            const value = vimp.tunables.get(key);
            player.message(value === undefined ? key + ' is not set (resources use their own default).' : key + ' = ' + show(value));
        });
    }
    if(word === 'set'){
        const key = args[1];
        if(args.length < 3 || !KEY.test(key) || key.length > 128) return player.message(USAGE);
        let value;
        try{
            value = JSON.parse(args.slice(2).join(' '));
        }catch{
            return player.message('The value must be JSON: a number, "text" in quotes, true/false or an array.');
        }
        return requireStaff(player, 'set', () => {
            try{
                vimp.tunables.set(key, value);
            }catch(error){
                return player.message('Refused: ' + error.message);
            }
            console.log(player.name + ' set ' + key + ' = ' + JSON.stringify(value));
            player.message(key + ' = ' + show(value));
        });
    }
    player.message(USAGE);
}, { help: 'staff: /tunable list [prefix] | get <key> | set <key> <json>' });
