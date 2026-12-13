import Profiles from '@/modules/profile/services/Profiles';
import { Hosting, HostSettings } from '@sixm/contracts/hosting/domain';
import { HostingErrors } from '@sixm/contracts/hosting/errors';
import { DEFAULT_GAME_PORT } from '@sixm/contracts/wire/messages';
import GameServer from '@sixm/server/modules/relay/services/GameServer';

const LOG_LINES = 60;
const LISTEN_EVERYWHERE = '0.0.0.0';

export const defaultHosting: HostSettings = {
    name: 'My server',
    desc: '',
    port: DEFAULT_GAME_PORT,
    max: 8,
    password: '',
    announce: false
};

const isPortTaken = (cause: unknown) => cause instanceof Error && 'code' in cause && cause.code === 'EADDRINUSE';

class HostedServer{
    #profiles = new Profiles();
    #server: GameServer | null = null;
    #log: string[] = [];

    async state(): Promise<Hosting>{
        const profile = await this.#profiles.row();
        return {
            running: this.#server !== null,
            settings: profile.hosting ?? defaultHosting,
            players: this.#server?.names ?? [],
            log: [...this.#log]
        };
    }

    async start(settings: HostSettings): Promise<Hosting>{
        if(this.#server !== null) throw HostingErrors.AlreadyRunning();
        const profile = await this.#profiles.row();
        profile.hosting = settings;
        await profile.save();

        const server = new GameServer({
            name: settings.name,
            desc: settings.desc,
            motd: '',
            host: LISTEN_EVERYWHERE,
            port: settings.port,
            max: settings.max,
            password: settings.password,
            masters: settings.announce ? profile.masters : [],
            publicHost: '',
            resources: '',
            spawn: null,
            world: null,
            need: null
        }, (line) => this.#append(line));
        try{
            await server.start();
        }catch(cause: unknown){
            if(isPortTaken(cause)) throw HostingErrors.PortInUse(String(settings.port));
            throw cause;
        }
        this.#server = server;
        return this.state();
    }

    async stop(): Promise<Hosting>{
        await this.#server?.stop();
        this.#server = null;
        return this.state();
    }

    #append(line: string){
        this.#log = [...this.#log, `${new Date().toLocaleTimeString()} ${line}`].slice(-LOG_LINES);
    }
}

export const hostedServer = new HostedServer();
