import GameSession from './GameSession';
import { eventBus } from '@pollium/readable/events/EventBus';
import { Game } from '@vodka-mp/contracts/game/domain';

const WATCH_MS = 1000;

class GameWatch{
    #session = new GameSession();
    #watchers = 0;
    #timer: NodeJS.Timeout | null = null;
    #last = '';

    get watching(){
        return this.#watchers > 0;
    }

    watch(){
        this.#watchers += 1;
        if(this.#timer === null) this.#timer = setInterval(() => void this.refresh(), WATCH_MS);
    }

    unwatch(){
        this.#watchers = Math.max(0, this.#watchers - 1);
        if(this.#watchers > 0 || this.#timer === null) return;
        clearInterval(this.#timer);
        this.#timer = null;
    }

    async refresh(): Promise<Game>{
        const game = await this.#session.read();
        const seen = JSON.stringify(game);
        if(seen !== this.#last){
            this.#last = seen;
            eventBus.emit('game.changed', { game });
        }
        return game;
    }
}

export const gameWatch = new GameWatch();
