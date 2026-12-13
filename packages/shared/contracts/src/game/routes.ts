import { del, get, post } from '@pollium/readable-contracts/routing';
import { Game, Joined, JoinInput, ModsQuery, ServerMods } from './domain';

export const gameRoutes = {
    read: get<Game>('/api/game'),
    join: post<JoinInput, Joined>('/api/game/link'),
    leave: del<Game>('/api/game/link'),
    install: post<never, Game>('/api/game/plugin'),
    openVodka: post<never>('/api/game/vodka'),
    mods: get<ServerMods, ModsQuery>('/api/game/mods')
};
