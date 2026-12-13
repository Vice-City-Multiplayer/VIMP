import { RelayLog, RelaySettings } from '../contracts/settings';
import { listingRoutes } from '@vodka-mp/contracts/listing/routes';

const HEARTBEAT_MS = 30_000;
const ANNOUNCE_TIMEOUT_MS = 5000;
const PUBLIC_IP_URL = 'https://api.ipify.org';
const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export type HostLookup = () => Promise<string | undefined>;

export const lookupPublicIp: HostLookup = async () => {
    try{
        const response = await fetch(PUBLIC_IP_URL, { signal: AbortSignal.timeout(ANNOUNCE_TIMEOUT_MS) });
        const ip = (await response.text()).trim();
        return response.ok && IPV4.test(ip) ? ip : undefined;
    }catch{
        return undefined;
    }
};

export default class Announcer{
    #settings: RelaySettings;
    #log: RelayLog;
    #lookup: HostLookup;
    #host: string | undefined;
    #timer: NodeJS.Timeout | null = null;

    constructor(settings: RelaySettings, log: RelayLog, lookup: HostLookup = lookupPublicIp){
        this.#settings = settings;
        this.#log = log;
        this.#lookup = lookup;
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
        const host = await this.#publicHost();
        await Promise.all(this.#settings.masters.map((master) => this.#announceTo(master, port, host)));
    }

    async #publicHost(){
        if(this.#settings.publicHost) return this.#settings.publicHost;
        this.#host ??= await this.#lookup();
        return this.#host;
    }

    async #announceTo(master: string, port: number, host: string | undefined){
        try{
            const response = await fetch(new URL(listingRoutes.announce.path, master), {
                method: listingRoutes.announce.method,
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify(host ? { port, host } : { port }),
                signal: AbortSignal.timeout(ANNOUNCE_TIMEOUT_MS)
            });
            if(!response.ok) this.#log(`master ${master} refused the announcement: ${response.status} ${await response.text()}`);
        }catch(cause: unknown){
            this.#log(`master ${master} is unreachable: ${cause instanceof Error ? cause.message : String(cause)}`);
        }
    }
}
