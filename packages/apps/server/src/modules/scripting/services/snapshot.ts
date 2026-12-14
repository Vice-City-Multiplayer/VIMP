import { HostEntity, HostEvent, HostPlayer } from '../contracts/host';

export const snapshotOf = (player: HostPlayer) => {
    const state = player.state;
    return {
        id: player.id,
        name: player.name,
        position: state?.p ?? null,
        heading: state?.h ?? 0,
        model: state?.m ?? null,
        health: state?.hp ?? 100,
        armour: state?.ar ?? 0,
        weapon: state?.w ?? null,
        dead: state?.dead ?? false,
        vehicle: state?.veh ? { model: state.veh.m, position: state.veh.p, seat: state.veh.s ?? -1 } : null
    };
};

const ref = (player: HostPlayer | null) => (player === null ? null : { __player: snapshotOf(player) });

export const entityRef = (entity: HostEntity) => ({ __entity: entity });

export interface Delivery{
    ev: string;
    args: unknown[];
    cancellable: boolean;
}

export const deliveryOf = (event: HostEvent): Delivery => {
    switch(event.type){
        case 'join': return { ev: 'playerJoin', args: [ref(event.player)], cancellable: false };
        case 'leave': return { ev: 'playerLeave', args: [ref(event.player), event.why], cancellable: false };
        case 'chat': return { ev: 'playerChat', args: [ref(event.player), event.text], cancellable: true };
        case 'command': return { ev: 'playerCommand', args: [ref(event.player), event.name.toLowerCase(), event.args], cancellable: true };
        case 'hit': return { ev: 'playerHit', args: [ref(event.attacker), ref(event.victim), event.weapon, event.damage, event.head], cancellable: false };
        case 'death': return { ev: 'playerDeath', args: [ref(event.victim), ref(event.killer), event.weapon ?? null], cancellable: false };
        case 'entityCreated': return { ev: 'entityCreated', args: [entityRef(event.entity)], cancellable: false };
        case 'entityDestroyed': return { ev: 'entityDestroyed', args: [entityRef(event.entity)], cancellable: false };
        case 'ownerChanged': return { ev: 'ownerChanged', args: [entityRef(event.entity), ref(event.owner), ref(event.previous)], cancellable: false };
        case 'ui': return { ev: 'playerUiEvent', args: [ref(event.player), event.id, event.item ?? null, event.closed === true], cancellable: false };
    }
};
