const DEFAULTS = {
    toast: 'Welcome, {name}!',
    toastFirst: 'Welcome to the server, {name}!',
    toastMs: 6000,
    chat: 'Welcome, {name}! {online} online.',
    chatFirst: 'Welcome for the first time, {name}!',
    title: 'Welcome',
    menu: ['Rules', 'Commands', 'Keys', 'Close'],
    rules: [],
    commands: [],
    keys: []
};

const config = Object.assign({}, DEFAULTS, vimp.getConfig() || {});
const MENU_ID = 'welcome';
const SECTIONS = ['rules', 'commands', 'keys'];

const fill = (text, player) => String(text).replace('{name}', player.name).replace('{online}', String(vimp.players().length));

const lines = (value) => (Array.isArray(value) ? value.map(String) : []);

const seenKey = (player) => player.name.toLowerCase();

const items = () => lines(config.menu).slice(0, 20).map((label) => label.slice(0, 80));

const openMenu = (player) => {
    player.ui.menu(MENU_ID, String(config.title).slice(0, 240), items(), 0);
};

const show = (player, section) => {
    const text = lines(config[section]);
    if(text.length === 0) return player.message('Nothing to show here.');
    for(const line of text) player.message(line);
};

vimp.on('playerJoin', (player) => {
    const seen = vimp.storage.get('seen') || {};
    const first = seen[seenKey(player)] === undefined;
    if(first){
        seen[seenKey(player)] = Date.now();
        vimp.storage.set('seen', seen);
    }
    player.ui.toast(fill(first ? config.toastFirst : config.toast, player), config.toastMs);
    player.message(fill(first ? config.chatFirst : config.chat, player));
    openMenu(player);
});

// The menu entries are matched by position: the first three are rules, commands and keys.
vimp.on('playerUiEvent', (player, id, item, closed) => {
    if(id !== MENU_ID || closed || typeof item !== 'number') return;
    const section = SECTIONS[item];
    if(section !== undefined) show(player, section);
});

vimp.registerCommand('rules', (player) => show(player, 'rules'), { help: 'show the rules' });
vimp.registerCommand('welcome', (player) => openMenu(player), { help: 'open the info menu' });
