import { Player } from '../contracts/player';
import { PlayerState } from '@vimp/contracts/wire/messages';
import { VehicleExtras } from '@vimp/contracts/wire/vehicle';

export interface Occupant{
    id: number;
    seat: number;
}

export const DRIVER_SEAT = -1;

export const mergeExtras = (base: VehicleExtras | undefined, next: VehicleExtras): VehicleExtras => ({ ...base, ...next });

export const trackExtras = (player: Player, state: PlayerState): PlayerState => {
    const veh = state.veh;
    if(!veh){
        delete player.vx;
        delete player.vxModel;
        return state;
    }
    if(player.vxModel !== veh.m){
        delete player.vx;
        player.vxModel = veh.m;
    }
    if(veh.x === undefined && player.vx === undefined) return state;
    player.vx = mergeExtras(player.vx, veh.x ?? {});
    return { ...state, veh: { ...veh, x: player.vx } };
};

export const occupantsOf = (players: Array<Pick<Player, 'id' | 'state'>>, ownerId: number): Occupant[] => {
    const found: Occupant[] = [];
    for(const player of players){
        const veh = player.state?.veh;
        if(!veh) continue;
        if(player.id === ownerId){
            if(veh.o === undefined) found.push({ id: player.id, seat: veh.s ?? DRIVER_SEAT });
        }
        else if(veh.o === ownerId && veh.s !== undefined) found.push({ id: player.id, seat: veh.s });
    }
    return found.sort((a, b) => a.seat - b.seat);
};

export const freeSeats = (occupants: Occupant[], seats: number): number[] => {
    const taken = new Set(occupants.map((occupant) => occupant.seat));
    const free: number[] = [];
    for(let seat = DRIVER_SEAT; seat < seats - 1; seat++) if(!taken.has(seat)) free.push(seat);
    return free;
};
