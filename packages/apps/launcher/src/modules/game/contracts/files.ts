import { LinkState } from '@vodka-mp/contracts/game/domain';

export interface ConnectFile{
    server: string | null;
    name: string;
    password: string | null;
    nametags: boolean;
    session: number;
}

export interface StatusFile{
    mod_version: string;
    state: LinkState;
    server: string | null;
    server_name: string | null;
    message: string | null;
    players: number;
    ping_ms: number | null;
    in_world: boolean;
    can_spawn: boolean;
    time: number;
}
