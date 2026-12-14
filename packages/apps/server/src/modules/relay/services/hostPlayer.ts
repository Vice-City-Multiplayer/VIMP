import { HostPlayer } from '../contracts/events';
import { Player } from '../contracts/player';

export const hostOf = (player: Player): HostPlayer => ({
    id: player.id,
    name: player.name,
    host: player.host,
    port: player.port,
    state: player.state,
    kills: player.kills,
    deaths: player.deaths,
    joinedAt: player.joinedAt,
    look: player.look ?? null
});
