import { GameEvent, GameEventDraft, GameListener } from '../contracts/events';
import { RelayLog } from '../contracts/settings';

const ARBITRATE_MS = 500;

export const after = (result: boolean | Promise<boolean>, run: () => void) => {
    if(result instanceof Promise){
        void result.then((cancelled) => { if(!cancelled) run(); });
        return;
    }
    if(!result) run();
};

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

    arbitrate(draft: GameEventDraft): boolean | Promise<boolean>{
        if(this.#listeners.size === 0) return false;
        let cancelled = false;
        const event = { ...draft, cancel: () => { cancelled = true; } } as GameEvent;
        const pending: Promise<void>[] = [];
        for(const listener of this.#listeners){
            try{
                const result = listener(event);
                if(result === true) cancelled = true;
                if(result instanceof Promise) pending.push(result.then((answer) => { if(answer === true) cancelled = true; }, (error: Error) => this.#log(`event listener failed: ${error.message}`)));
            }catch(error){
                this.#log(`event listener failed: ${(error as Error).message}`);
            }
        }
        if(pending.length === 0) return cancelled;
        return new Promise<boolean>((resolve) => {
            const timer = setTimeout(() => resolve(cancelled), ARBITRATE_MS);
            void Promise.all(pending).then(() => {
                clearTimeout(timer);
                resolve(cancelled);
            });
        });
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
