import { BrowseSource, ServerRow } from '@vimp/contracts/browse/domain';

export const ServerView = {
    All: 'all',
    Lan: 'lan',
    Saved: 'saved',
    Open: 'open',
    Public: 'public'
} as const;

export type ServerView = typeof ServerView[keyof typeof ServerView];

export interface ServerViewOption{
    id: ServerView;
    label: string;
    startsGroup: boolean;
}

export const serverViews: ServerViewOption[] = [
    { id: ServerView.All, label: 'All', startsGroup: false },
    { id: ServerView.Lan, label: 'Local network', startsGroup: false },
    { id: ServerView.Saved, label: 'Saved', startsGroup: false },
    { id: ServerView.Open, label: 'Has room', startsGroup: true },
    { id: ServerView.Public, label: 'No password', startsGroup: false }
];

export const sourceOf = (view: ServerView): BrowseSource => {
    if(view === ServerView.Lan) return BrowseSource.Lan;
    if(view === ServerView.Saved) return BrowseSource.Saved;
    return BrowseSource.Internet;
};

const GOOD_PING_MS = 300;
const FAIR_PING_MS = 500;

export const pingTone = (ms: number | null) => {
    if(ms === null) return 'text-faint';
    if(ms <= GOOD_PING_MS) return 'text-ping-good';
    return ms < FAIR_PING_MS ? 'text-ping-fair' : 'text-ping-bad';
};

export const isFull = (server: ServerRow) => server.online && server.players !== null && server.max !== null && server.players >= server.max;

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

export const modsOf = (server: ServerRow) => server.online && server.mods > 0 ? String(server.mods) : '–';

export const outdatedCount = (servers: ServerRow[]) => servers.filter((server) => server.outdated).length;

export const playersOf = (server: ServerRow) => server.online && server.players !== null ? `${server.players}/${server.max ?? '?'}` : '–';
