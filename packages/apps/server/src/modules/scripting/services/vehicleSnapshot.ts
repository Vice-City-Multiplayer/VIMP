import { HostPlayer } from '../contracts/host';
import { occupantsOf } from '../../relay/services/vehicleExtras';

export const vehicleOf = (player: HostPlayer, everyone: HostPlayer[] = []) => {
    const veh = player.state?.veh;
    if(!veh) return null;
    const x = veh.x;
    const ownerId = veh.o ?? player.id;
    return {
        model: veh.m,
        position: veh.p,
        seat: veh.s ?? -1,
        owner: ownerId,
        occupants: occupantsOf(everyone, ownerId),
        colour: x?.c ?? null,
        rgb: x?.k ?? null,
        plate: x?.pl ?? null,
        bodyHealth: x?.bh ?? null,
        engineHealth: x?.eh ?? null,
        engineOn: x?.e ?? null,
        lights: x?.l ?? 0,
        doors: x?.d ?? 0,
        brokenDoors: x?.db ?? 0,
        brokenWindows: x?.wn ?? 0,
        burstTyres: x?.ty ?? 0
    };
};
