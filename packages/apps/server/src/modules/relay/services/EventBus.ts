import { GameEvent, GameEventDraft, GameListener } from '../contracts/events';
import { RelayLog } from '../contracts/settings';

export default class EventBus{
    #listeners = new Set<GameListener>();
    #log: RelayLog;

    constructor(log: RelayLog){
        this.#log = log;
    }

    get listening(){
        return this.#listeners.size > 0;
    }

    on(listener: GameListener): () => void{
        this.#listeners.add(listener);
        return () => {
            this.#listeners.delete(listener);
        };
    }

    emit(draft: GameEventDraft): boolean{
        if(this.#listeners.size === 0) return false;
        let cancelled = false;
        const event = { ...draft, cancel: () => { cancelled = true; } } as GameEvent;
        for(const listener of this.#listeners){
            try{
                listener(event);
            }catch(error){
                this.#log(`event listener failed: ${(error as Error).message}`);
            }
        }
        return cancelled;
    }
}
