import { ServerRow } from '@sixm/contracts/browse/domain';

export const ServerView = {
    All: 'all',
    Open: 'open',
    Public: 'public'
} as const;

export type ServerView = typeof ServerView[keyof typeof ServerView];

export const serverViews: { id: ServerView; label: string }[] = [
    { id: ServerView.All, label: 'All' },
    { id: ServerView.Open, label: 'Has room' },
    { id: ServerView.Public, label: 'No password' }
];

const GOOD_PING_MS = 80;
const FAIR_PING_MS = 160;

export const pingTone = (ms: number | null) => {
    if(ms === null) return 'text-faint';
    if(ms < GOOD_PING_MS) return 'text-success';
    return ms < FAIR_PING_MS ? 'text-warning' : 'text-danger';
};

const hasRoom = (server: ServerRow) => server.online && server.players !== null && server.max !== null && server.players < server.max;

const inView = (server: ServerRow, view: ServerView) => {
    if(view === ServerView.Open) return hasRoom(server);
    if(view === ServerView.Public) return !server.locked;
    return true;
};

const matches = (server: ServerRow, needle: string) => needle === ''
    || server.name.toLowerCase().includes(needle)
    || server.address.includes(needle)
    || server.desc.toLowerCase().includes(needle);

export const filterServers = (servers: ServerRow[], view: ServerView, search: string) => {
    const needle = search.trim().toLowerCase();
    return servers.filter((server) => inView(server, view) && matches(server, needle));
};

export const countIn = (servers: ServerRow[], view: ServerView) => servers.filter((server) => inView(server, view)).length;

export const playersOf = (server: ServerRow) => server.online && server.players !== null ? `${server.players}/${server.max ?? '?'}` : '–';
