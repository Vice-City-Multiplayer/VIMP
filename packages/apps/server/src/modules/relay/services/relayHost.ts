import { GameEvent, GameListener } from '../contracts/events';
import { WorldSettings } from '../contracts/settings';
import { HostEntity, HostEntitySpec, HostEvent, HostEventListener, RelayHost, WorldChange } from '../../scripting/contracts/host';
import { Look } from '@vimp/contracts/wire/look';
import { PlayerAction, UiMessage, Vector } from '@vimp/contracts/wire/messages';

interface Controls{
    players(): ReturnType<RelayHost['players']>;
    player(id: number): ReturnType<RelayHost['player']>;
    sendAction(id: number, action: PlayerAction): void;
    sendUi(id: number, message: UiMessage): void;
    setLook(id: number, look: Look): void;
    broadcastChat(text: string): void;
    systemMessage(id: number, text: string): void;
    kick(id: number, reason: string): void;
    setWorld(partial: WorldSettings): void;
    onEvent(listener: GameListener): () => void;
    registerCommand(name: string, help: string): void;
    unregisterCommand(name: string): void;
    createEntity(spec: HostEntitySpec): boolean;
    destroyEntity(id: number): boolean;
    moveEntity(id: number, position: Vector, heading?: number): boolean;
    destroyEntitiesBy(maker: string): void;
    entities(): HostEntity[];
}

export const hostEventOf = (event: GameEvent): HostEvent | null => {
    switch(event.type){
        case 'join':
            return { type: 'join', player: event.player };
        case 'leave':
            return { type: 'leave', player: event.player, why: event.why };
        case 'chat':
            return { type: 'chat', player: event.player, text: event.text };
        case 'command':
            return { type: 'command', player: event.player, name: event.name, args: event.args };
        case 'hit':
            return { type: 'hit', attacker: event.attacker, victim: event.victim, weapon: event.weapon, damage: event.damage, head: event.head };
        case 'death':
            return { type: 'death', victim: event.victim, killer: event.killer, ...(event.weapon === null ? {} : { weapon: event.weapon }) };
        case 'uiEvent':
            return { type: 'ui', player: event.player, id: event.id, ...(event.item === undefined ? {} : { item: event.item }), ...(event.closed === undefined ? {} : { closed: event.closed }) };
        case 'entityCreated':
            return { type: 'entityCreated', entity: event.entity };
        case 'entityDestroyed':
            return { type: 'entityDestroyed', entity: event.entity };
        case 'ownerChanged':
            return { type: 'ownerChanged', entity: event.entity, owner: event.owner, previous: event.previous };
        case 'tick':
            return null;
    }
};

const worldOf = (change: WorldChange): WorldSettings => ({
    ...(change.time === undefined ? {} : { time: change.time }),
    ...(change.speed === undefined ? {} : { speed: change.speed }),
    ...(change.weather === undefined ? {} : { weather: change.weather })
});

export default (server: Controls): RelayHost => ({
    players: () => server.players(),
    player: (id) => server.player(id),
    sendAction: (id, action) => server.sendAction(id, action),
    sendUi: (id, message) => server.sendUi(id, message),
    setLook: (id, look) => server.setLook(id, look),
    broadcastChat: (text) => server.broadcastChat(text),
    systemMessage: (id, text) => server.systemMessage(id, text),
    kick: (id, reason) => server.kick(id, reason),
    setWorld: (change) => server.setWorld(worldOf(change)),
    onEvent: (listener: HostEventListener) => server.onEvent((event) => {
        const mapped = hostEventOf(event);
        return mapped === null ? undefined : listener(mapped);
    }),
    registerCommand: (name, help) => server.registerCommand(name, help),
    unregisterCommand: (name) => server.unregisterCommand(name),
    createEntity: (spec) => server.createEntity(spec),
    destroyEntity: (id) => server.destroyEntity(id),
    moveEntity: (id, position, heading) => server.moveEntity(id, position, heading),
    destroyEntitiesBy: (maker) => server.destroyEntitiesBy(maker),
    entities: () => server.entities()
});
