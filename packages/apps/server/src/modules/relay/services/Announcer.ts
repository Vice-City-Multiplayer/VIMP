import { RelayLog, RelaySettings } from '../contracts/settings';
import { listingRoutes } from '@vodka-mp/contracts/listing/routes';

const HEARTBEAT_MS = 30_000;
const ANNOUNCE_TIMEOUT_MS = 5000;

export default class Announcer{
    #settings: RelaySettings;
    #log: RelayLog;
    #timer: NodeJS.Timeout | null = null;

    constructor(settings: RelaySettings, log: RelayLog){
        this.#settings = settings;
        this.#log = log;
    }

    start(port: number){
        if(this.#settings.masters.length === 0) return;
        void this.announce(port);
        this.#timer = setInterval(() => void this.announce(port), HEARTBEAT_MS);
    }

    stop(){
        if(this.#timer) clearInterval(this.#timer);
        this.#timer = null;
    }

    async announce(port: number){
        await Promise.all(this.#settings.masters.map((master) => this.#announceTo(master, port)));
    }

    async #announceTo(master: string, port: number){
        try{
            const response = await fetch(new URL(listingRoutes.announce.path, master), {
                method: listingRoutes.announce.method,
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ port }),
                signal: AbortSignal.timeout(ANNOUNCE_TIMEOUT_MS)
            });
            if(!response.ok) this.#log(`master ${master} refused the announcement: ${response.status} ${await response.text()}`);
        }catch(cause: unknown){
            this.#log(`master ${master} is unreachable: ${cause instanceof Error ? cause.message : String(cause)}`);
        }
    }
}
