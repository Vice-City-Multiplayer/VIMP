// VODKA-MP launcher window (talks to the local launcher API).

interface Server {
  address: string;
  online: boolean;
  name: string;
  desc?: string;
  players?: number;
  max?: number;
  ping?: number;
  pw?: boolean;
  ver?: string;
  names?: string[];
  source: string[];
  favorite: boolean;
}

interface ModStatus {
  state: 'idle' | 'connecting' | 'connected' | 'denied' | 'lost';
  server: string | null;
  server_name: string | null;
  message: string | null;
  players: number;
  ping_ms: number | null;
  in_world: boolean;
  can_spawn: boolean;
  fresh: boolean;
}

interface HostSettings { name: string; port: number; max: number; password: string; desc: string; public: boolean }

interface State {
  version: string;
  settings: { name: string; vodkaDir: string; masters: string[]; nametags: boolean; host: HostSettings };
  plugin: boolean;
  vodka: { dir: string; found: boolean; installed: boolean; upToDate: boolean; running: boolean };
  connect: { server: string | null } | null;
  status: ModStatus | null;
  hosting: { running: boolean; port?: number; name?: string; log?: string[] };
}

type Tab = 'internet' | 'lan' | 'favorites' | 'host' | 'settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => $<HTMLInputElement>(id);

let tab: Tab = 'internet';
let servers: Server[] = [];
let selected: string | null = null;
let state: State | null = null;
let loading = false;

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(path, body === undefined ? {} : {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-vmp': '1' },
    body: JSON.stringify(body),
  });
  const data = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(data.error ?? `HTTP ${r.status}`);
  return data;
}

function toast(text: string, kind: 'ok' | 'bad' | '' = '') {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = text;
  $('toasts').append(el);
  setTimeout(() => el.remove(), kind === 'bad' ? 7000 : 4000);
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

// ---- tabs ----

function setTab(t: Tab) {
  tab = t;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs button')) b.classList.toggle('active', b.dataset.tab === t);
  const isList = t === 'internet' || t === 'lan' || t === 'favorites';
  $('listView').hidden = !isList;
  $('hostView').hidden = t !== 'host';
  $('settingsView').hidden = t !== 'settings';
  if (isList) {
    servers = [];
    selected = null;
    renderList();
    void refresh();
  }
  if (t === 'host' || t === 'settings') fillForms();
}

// ---- server list ----

async function refresh() {
  if (loading) return;
  loading = true;
  $('refresh').textContent = '… Buscando';
  const forTab = tab;
  try {
    const r = await api<{ servers: Server[]; errors: string[] }>(`/api/servers?source=${tab}`);
    if (forTab !== tab) return;
    servers = r.servers;
    const errors = $('listErrors');
    errors.hidden = r.errors.length === 0;
    errors.textContent = r.errors.join('  ·  ');
    renderList();
  } catch (e) {
    toast((e as Error).message, 'bad');
  } finally {
    loading = false;
    $('refresh').textContent = '↻ Actualizar';
  }
}

function pingClass(p?: number) {
  if (p === undefined) return '';
  return p < 80 ? 'ping-good' : p < 160 ? 'ping-mid' : 'ping-bad';
}

function renderList() {
  const q = input('search').value.trim().toLowerCase();
  const shown = servers.filter((s) => !q || s.name.toLowerCase().includes(q) || s.address.includes(q) || (s.desc ?? '').toLowerCase().includes(q));
  const rows = $('rows');
  rows.replaceChildren(
    ...shown.map((s) => {
      const star = el('button', { className: `star ${s.favorite ? 'on' : ''}`, title: 'Favorito', textContent: s.favorite ? '★' : '☆' });
      star.onclick = (ev) => {
        ev.stopPropagation();
        void toggleFavorite(s);
      };
      const name = el('td', {}, el('div', { className: 's-name' }, s.name));
      if (s.source.includes('recent')) name.firstChild!.appendChild(el('span', { className: 'tag', textContent: 'reciente' }));
      if (!s.online) name.firstChild!.appendChild(el('span', { className: 'tag', textContent: 'sin respuesta' }));
      if (s.desc) name.append(el('div', { className: 's-desc', textContent: s.desc }));
      const tr = el(
        'tr',
        { className: `${s.online ? '' : 'offline'} ${s.address === selected ? 'sel' : ''}` },
        el('td', { className: 'c-lock', textContent: s.pw ? '🔒' : '' }),
        name,
        el('td', { className: 'c-num', textContent: s.online ? `${s.players}/${s.max}` : '–' }),
        el('td', { className: `c-num ${pingClass(s.ping)}`, textContent: s.ping !== undefined ? `${s.ping} ms` : '–' }),
        el('td', { className: 'c-addr', textContent: s.address }),
        el('td', { className: 'c-fav' }, star),
      );
      tr.onclick = () => select(s.address);
      tr.ondblclick = () => void join(s);
      return tr;
    }),
  );
  const empty = $('empty');
  empty.hidden = shown.length > 0;
  empty.textContent = loading
    ? 'Buscando servidores…'
    : tab === 'lan'
      ? 'No hay servidores en tu red local. Crea uno en "Crear servidor".'
      : tab === 'favorites'
        ? 'Aún no tienes favoritos ni servidores recientes. Usa ☆ en la lista o conecta por IP.'
        : 'No hay servidores en la lista. Configura una lista maestra en Ajustes o conecta por IP.';
  renderDetails();
}

function select(address: string) {
  selected = address;
  renderList();
}

function renderDetails() {
  const s = servers.find((x) => x.address === selected);
  $('details').hidden = !s;
  if (!s) return;
  $('dName').textContent = s.name;
  $('dDesc').textContent = s.desc ?? '';
  $('dMeta').textContent = s.online
    ? `${s.address} · ${s.players}/${s.max} jugadores · ${s.ping} ms · versión ${s.ver}${s.pw ? ' · con contraseña' : ''}`
    : `${s.address} · no responde`;
  $('dPlayers').replaceChildren(...(s.names ?? []).map((n) => el('span', { textContent: n })));
  ($('joinBtn') as HTMLButtonElement).disabled = !s.online;
}

async function toggleFavorite(s: Server) {
  await api('/api/favorite', { address: s.address, on: !s.favorite });
  s.favorite = !s.favorite;
  if (tab === 'favorites') void refresh();
  else renderList();
}

function askPassword(): Promise<string | null> {
  const d = $<HTMLDialogElement>('pwDialog');
  input('pwInput').value = '';
  d.showModal();
  return new Promise((resolve) => {
    d.onclose = () => resolve(d.returnValue === 'ok' ? input('pwInput').value : null);
  });
}

async function join(s: { address: string; pw?: boolean; name?: string }) {
  if (!input('nick').value.trim()) {
    input('nick').focus();
    return toast('Pon tu nombre de jugador arriba.', 'bad');
  }
  await saveNick();
  let password: string | undefined;
  if (s.pw) {
    const p = await askPassword();
    if (p === null) return;
    password = p;
  }
  try {
    const r = await api<{ launched: boolean }>('/api/join', { address: s.address, password });
    toast(r.launched ? `Abriendo VODKA… pulsa Jugar. Te conectarás a ${s.name ?? s.address} al entrar al mundo.` : `Conectando a ${s.name ?? s.address}…`, 'ok');
    void poll();
  } catch (e) {
    toast((e as Error).message, 'bad');
  }
}

// ---- status ----

function describe(st: State): { text: string; cls: string; canLeave: boolean } {
  if (!st.vodka.found) return { text: 'VODKA no encontrado (Ajustes)', cls: 'bad', canLeave: false };
  const s = st.status;
  const target = st.connect?.server;
  if (!st.vodka.running || !s?.fresh) {
    return target
      ? { text: `Juego cerrado · se unirá a ${target}`, cls: 'warn', canLeave: true }
      : { text: 'Juego cerrado', cls: '', canLeave: false };
  }
  if (!s.in_world) return { text: 'En el juego, cargando el mundo…', cls: 'warn', canLeave: !!target };
  switch (s.state) {
    case 'connected':
      return { text: `Conectado a ${s.server_name ?? s.server} · ${s.players} jug. · ${s.ping_ms ?? '?'} ms${s.can_spawn ? '' : ' · build no compatible'}`, cls: s.can_spawn ? 'ok' : 'warn', canLeave: true };
    case 'connecting':
      return { text: `Conectando a ${s.server}…`, cls: 'warn', canLeave: true };
    case 'lost':
      return { text: `${s.message ?? 'Sin respuesta'} (${s.server})`, cls: 'bad', canLeave: true };
    case 'denied':
      return { text: `Rechazado: ${s.message ?? ''}`, cls: 'bad', canLeave: true };
    default:
      return { text: 'En el juego · sin servidor', cls: '', canLeave: false };
  }
}

async function poll() {
  try {
    state = await api<State>('/api/state');
  } catch {
    $('gameStateText').textContent = 'El launcher se cerró. Ábrelo de nuevo.';
    $('gameState').className = 'game-state bad';
    return;
  }
  $('version').textContent = `v${state.version} · multijugador para VODKA`;
  if (document.activeElement !== input('nick') && !input('nick').value) input('nick').value = state.settings.name;
  const d = describe(state);
  $('gameStateText').textContent = d.text;
  $('gameState').className = `game-state ${d.cls}`;
  $('leaveBtn').hidden = !d.canLeave;
  if (tab === 'host') renderHost();
  if (tab === 'settings') renderChecks();
}

// ---- host / settings ----

function fillForms() {
  if (!state) return;
  const h = state.settings.host;
  input('hName').value = h.name;
  input('hDesc').value = h.desc;
  input('hPort').value = String(h.port);
  input('hMax').value = String(h.max);
  input('hPw').value = h.password;
  input('hPublic').checked = h.public;
  input('sDir').value = state.settings.vodkaDir || state.vodka.dir || '';
  $<HTMLTextAreaElement>('sMasters').value = state.settings.masters.join('\n');
  input('sTags').checked = state.settings.nametags;
  renderHost();
  renderChecks();
}

function renderHost() {
  const h = state?.hosting;
  const running = !!h?.running;
  $('hostStart').hidden = running;
  $('hostStop').hidden = !running;
  $('hostJoin').hidden = !running;
  const log = $('hostLog');
  log.hidden = !h?.log?.length;
  log.textContent = (h?.log ?? []).join('\n');
  log.scrollTop = log.scrollHeight;
}

function renderChecks() {
  if (!state) return;
  const v = state.vodka;
  const line = (ok: boolean | 'warn', text: string) =>
    el('div', {}, el('span', { className: ok === 'warn' ? 'warn' : ok ? 'ok' : 'bad', textContent: ok === 'warn' ? '●' : ok ? '✔' : '✖' }), text);
  $('checks').replaceChildren(
    line(v.found, v.found ? `VODKA encontrado en ${v.dir}` : 'VODKA no encontrado: escribe la carpeta donde está vodka.exe'),
    line(state.plugin, state.plugin ? 'Archivo del mod listo (VodkaMP.asi)' : 'Falta VodkaMP.asi junto al launcher'),
    line(v.upToDate ? true : v.installed ? 'warn' : false, v.upToDate ? 'Mod instalado en VODKA\\mods' : v.installed ? 'Mod instalado pero desactualizado (se actualiza al unirte con el juego cerrado)' : 'Mod sin instalar (se instala solo al unirte)'),
    line(v.running ? true : 'warn', v.running ? 'El juego está abierto' : 'El juego está cerrado'),
    ...(state.status?.fresh && !state.status.can_spawn ? [line(false, 'El build del juego no es 1.0.2.1: ViceHook no puede crear a los otros jugadores')] : []),
  );
}

async function saveNick() {
  const name = input('nick').value.trim();
  if (state && name !== state.settings.name) state = await api<State>('/api/settings', { name });
}

function hostForm(): HostSettings {
  return {
    name: input('hName').value,
    desc: input('hDesc').value,
    port: Number(input('hPort').value),
    max: Number(input('hMax').value),
    password: input('hPw').value,
    public: input('hPublic').checked,
  };
}

// ---- wiring ----

for (const b of document.querySelectorAll<HTMLButtonElement>('#tabs button')) b.onclick = () => setTab(b.dataset.tab as Tab);
$('refresh').onclick = () => void refresh();
input('search').oninput = () => renderList();
input('nick').onchange = () => void saveNick().then(() => toast('Nombre guardado', 'ok'));
$('joinBtn').onclick = () => {
  const s = servers.find((x) => x.address === selected);
  if (s) void join(s);
};
const directJoin = () => {
  const a = input('direct').value.trim();
  if (a) void join({ address: a.includes(':') ? a : `${a}:7788` });
};
$('directJoin').onclick = directJoin;
input('direct').onkeydown = (e) => e.key === 'Enter' && directJoin();
$('leaveBtn').onclick = () => void api('/api/leave', {}).then(() => { toast('Desconectado'); void poll(); });

$('hostStart').onclick = async () => {
  try {
    await api('/api/host', { host: hostForm() });
    toast('Servidor iniciado', 'ok');
    setTimeout(() => void poll(), 600);
  } catch (e) {
    toast((e as Error).message, 'bad');
  }
};
$('hostStop').onclick = () => void api('/api/host/stop', {}).then(() => setTimeout(() => void poll(), 600));
$('hostJoin').onclick = () => {
  const port = state?.hosting.port ?? 7788;
  void join({ address: `127.0.0.1:${port}`, name: state?.hosting.name, pw: !!state?.settings.host.password });
};

$('sSave').onclick = async () => {
  try {
    state = await api<State>('/api/settings', {
      vodkaDir: input('sDir').value,
      masters: $<HTMLTextAreaElement>('sMasters').value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
      nametags: input('sTags').checked,
    });
    toast('Ajustes guardados', 'ok');
    fillForms();
  } catch (e) {
    toast((e as Error).message, 'bad');
  }
};
$('sInstall').onclick = () => void api('/api/install', {}).then(() => { toast('Mod instalado en VODKA', 'ok'); void poll(); }, (e: Error) => toast(e.message, 'bad'));
$('sOpen').onclick = () => void api('/api/open-vodka', {}).catch((e: Error) => toast(e.message, 'bad'));

setInterval(() => void poll(), 2000);
setInterval(() => void api('/api/ping', {}).catch(() => undefined), 10_000);
void poll().then(() => setTab('internet'));
