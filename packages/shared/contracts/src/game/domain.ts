import { ServerAddress } from '../listing/domain';

export const LinkState = {
    Idle: 'idle',
    Connecting: 'connecting',
    Connected: 'connected',
    Denied: 'denied',
    Lost: 'lost'
} as const;

export type LinkState = typeof LinkState[keyof typeof LinkState];

export const PluginState = {
    Missing: 'missing',
    Outdated: 'outdated',
    Current: 'current'
} as const;

export type PluginState = typeof PluginState[keyof typeof PluginState];

export const LoaderState = {
    Missing: 'missing',
    Present: 'present',
    Foreign: 'foreign'
} as const;

export type LoaderState = typeof LoaderState[keyof typeof LoaderState];

export interface ModLink{
    state: LinkState;
    server: string | null;
    serverName: string | null;
    message: string | null;
    players: number;
    pingMs: number | null;
    inWorld: boolean;
    canSpawn: boolean;
}

export interface Game{
    vodkaDir: string | null;
    plugin: PluginState;
    loader?: LoaderState;
    running: boolean;
    target: string | null;
    link: ModLink | null;
}

export interface JoinInput{
    address: ServerAddress;
    password: string | null;
    acceptMods?: string | null;
}

export interface ModsQuery{
    address: ServerAddress;
}

export interface ServerMod{
    name: string;
    version: string;
    files: number;
    size: number;
}

export interface ServerMods{
    hash: string | null;
    mods: ServerMod[];
    size: number;
    accepted: boolean;
}

export interface Joined{
    openedVodka: boolean;
}

export interface ModsProgress{
    address: string;
    done: number;
    total: number;
    file: string | null;
}
