import { PlayerState } from '@vimp/contracts/wire/messages';
import Bot, { Log } from './Bot';
import { Recorder, Trace } from './trace';

const SAMPLE_EVERY_MS = 33;
const RECORDER_NAME = 'Recorder';

export interface RecordOptions{
    host: string;
    port: number;
    near?: string;
    password?: string;
}

export const targetOf = (players: Iterable<{ id: number; n: string; veh?: unknown } & PlayerState>, near: string | undefined, ours: string) => {
    const real = [...players].filter((player) => player.n !== ours);
    if(!near) return real[0];
    const wanted = near.toLowerCase();
    return real.find((player) => player.n.toLowerCase() === wanted) ?? real.find((player) => player.n.toLowerCase().startsWith(wanted));
};

export default class Session{
    #bot: Bot;
    #recorder = new Recorder();
    #options: RecordOptions;
    #log: Log;
    #timer: NodeJS.Timeout | null = null;
    #found = false;

    constructor(options: RecordOptions, log: Log){
        this.#options = options;
        this.#log = log;
        this.#bot = new Bot(options.host, options.port, RECORDER_NAME, log, options.password);
    }

    get samples(){
        return this.#recorder.size;
    }

    async start(){
        await this.#bot.join();
        this.#log(`recording ${this.#options.near ?? 'the first player'}: play on the server, press Ctrl+C when you are done`);
        this.#timer = setInterval(() => this.#sample(), SAMPLE_EVERY_MS);
    }

    stop(): Trace{
        if(this.#timer) clearInterval(this.#timer);
        this.#bot.leave();
        return this.#recorder.finish(this.#options.near ?? 'player');
    }

    #sample(){
        const target = targetOf(this.#bot.players.values(), this.#options.near, RECORDER_NAME);
        if(!target) return;
        if(!this.#found){
            this.#found = true;
            this.#log(`found ${target.n}, recording`);
        }
        const { id: _id, n: _name, ...state } = target;
        this.#recorder.add(state, Date.now());
    }
}
