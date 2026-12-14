import { HostEvent, HostEventListener, HostPlayer, RelayHost, WorldChange } from '../contracts/host';
import { Look } from '@vimp/contracts/wire/look';
import { PlayerAction, UiMessage } from '@vimp/contracts/wire/messages';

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

    async emit(event: HostEvent){
        const results = await Promise.all([...this.listeners].map((listener) => listener(event)));
        return results.some(Boolean);
    }
}
