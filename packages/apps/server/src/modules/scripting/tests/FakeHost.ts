import { HostEntity, HostEntitySpec, HostEvent, HostEventListener, HostPlayer, RelayHost, WorldChange } from '../contracts/host';
import { Look } from '@vimp/contracts/wire/look';
import { PlayerAction, UiMessage, Vector } from '@vimp/contracts/wire/messages';

export default class FakeHost implements RelayHost{
    roster = new Map<number, HostPlayer>();
    actions: { id: number; action: PlayerAction }[] = [];
    uis: { id: number; message: UiMessage }[] = [];
    looks: { id: number; look: Look }[] = [];
    chats: string[] = [];
    systems: { id: number; text: string }[] = [];
    kicks: { id: number; reason: string }[] = [];
    worlds: WorldChange[] = [];
    commands = new Map<string, string>();
    listeners = new Set<HostEventListener>();
    made = new Map<number, HostEntitySpec>();
    owners = new Map<number, number | null>();
    moves: { id: number; position: Vector; heading?: number }[] = [];

    add(id: number, name: string, state: HostPlayer['state'] = { p: [1, 2, 3], h: 90, m: 'abc', hp: 80 }){
        const player: HostPlayer = { id, name, state };
        this.roster.set(id, player);
        return player;
    }

    players(){
        return [...this.roster.values()];
    }

    player(id: number){
        return this.roster.get(id);
    }

    sendAction(id: number, action: PlayerAction){
        this.actions.push({ id, action });
    }

    sendUi(id: number, message: UiMessage){
        this.uis.push({ id, message });
    }

    setLook(id: number, look: Look){
        this.looks.push({ id, look });
    }

    broadcastChat(text: string){
        this.chats.push(text);
    }

    systemMessage(id: number, text: string){
        this.systems.push({ id, text });
    }

    kick(id: number, reason: string){
        this.kicks.push({ id, reason });
    }

    setWorld(change: WorldChange){
        this.worlds.push(change);
    }

    onEvent(listener: HostEventListener){
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }

    registerCommand(name: string, help: string){
        this.commands.set(name, help);
    }

    unregisterCommand(name: string){
        this.commands.delete(name);
    }

    createEntity(spec: HostEntitySpec){
        if(this.made.has(spec.id)) return false;
        this.made.set(spec.id, spec);
        this.owners.set(spec.id, null);
        return true;
    }

    destroyEntity(id: number){
        this.owners.delete(id);
        return this.made.delete(id);
    }

    moveEntity(id: number, position: Vector, heading?: number){
        this.moves.push({ id, position, heading });
        return this.made.has(id);
    }

    destroyEntitiesBy(maker: string){
        for(const [id, spec] of this.made) if(spec.maker === maker) this.destroyEntity(id);
    }

    entities(): HostEntity[]{
        return [...this.made.values()].map((spec) => ({ id: spec.id, type: spec.type, model: spec.model, position: spec.p, heading: spec.h, owner: this.owners.get(spec.id) ?? null }));
    }

    async emit(event: HostEvent){
        const results = await Promise.all([...this.listeners].map((listener) => listener(event)));
        return results.some(Boolean);
    }
}
