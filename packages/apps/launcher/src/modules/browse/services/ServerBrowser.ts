import MasterLists from './MasterLists';
import Profiles from '@/modules/profile/services/Profiles';
import SavedServers from '@/modules/saved/services/SavedServers';
import { config } from '@/shared/config';
import { Browse, BrowseSource, ServerRow } from '@sixm/contracts/browse/domain';
import { SavedServer } from '@sixm/contracts/saved/domain';
import { DEFAULT_GAME_PORT } from '@sixm/contracts/wire/messages';
import { isOlderThan } from '@sixm/contracts/wire/version';
import { parseAddress } from '@sixm/udp/address';
import { discoverLan, queryServer, ServerProbe } from '@sixm/udp/query';

export const LAN_PORTS = [DEFAULT_GAME_PORT, DEFAULT_GAME_PORT + 1];

interface Found{
    addresses: string[];
    probes: ServerProbe[];
    problems: string[];
}

const rowOf = (address: string, probe: ServerProbe | undefined, saved: SavedServer | undefined): ServerRow => ({
    address,
    online: probe !== undefined,
    name: probe?.info.name ?? address,
    desc: probe?.info.desc ?? '',
    players: probe?.info.players ?? null,
    max: probe?.info.max ?? null,
    pingMs: probe?.pingMs ?? null,
    version: probe?.info.ver ?? null,
    locked: probe?.info.pw ?? false,
    names: probe?.info.names ?? [],
    mods: probe?.info.res ?? 0,
    needs: probe?.info.need ?? null,
    outdated: probe?.info.need !== undefined && isOlderThan(config.version, probe.info.need),
    favorite: saved?.favorite ?? false,
    joinedAt: saved?.joinedAt ?? null
});

const byBest = (a: ServerRow, b: ServerRow) =>
    Number(b.online) - Number(a.online)
    || (b.players ?? 0) - (a.players ?? 0)
    || (a.pingMs ?? Infinity) - (b.pingMs ?? Infinity)
    || a.name.localeCompare(b.name);

export default class ServerBrowser{
    #profiles = new Profiles();
    #saved = new SavedServers();
    #masters = new MasterLists();

    async list(source: BrowseSource): Promise<Browse>{
        const saved = await this.#saved.all();
        const found = await this.#find(source, saved);
        const probes = new Map(found.probes.map((probe) => [probe.address, probe]));
        const missing = found.addresses.filter((address) => !probes.has(address));
        for(const probe of await Promise.all(missing.map((address) => queryServer(parseAddress(address))))){
            if(probe) probes.set(probe.address, probe);
        }
        const savedByAddress = new Map(saved.map((entry) => [entry.address, entry]));
        const addresses = [...new Set([...found.addresses, ...probes.keys()])];

        return {
            servers: addresses.map((address) => rowOf(address, probes.get(address), savedByAddress.get(address))).sort(byBest),
            problems: found.problems
        };
    }

    async #find(source: BrowseSource, saved: SavedServer[]): Promise<Found>{
        switch(source){
            case BrowseSource.Internet:
                return { probes: [], ...await this.#masters.addresses((await this.#profiles.read()).masters) };
            case BrowseSource.Lan:
                return { addresses: [], probes: await discoverLan(LAN_PORTS), problems: [] };
            case BrowseSource.Saved:
                return { addresses: saved.filter((entry) => entry.favorite || entry.joinedAt !== null).map((entry) => entry.address), probes: [], problems: [] };
        }
    }
}
