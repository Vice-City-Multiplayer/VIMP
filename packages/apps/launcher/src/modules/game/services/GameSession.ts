import ModFiles from './ModFiles';
import ModsFolder from './ModsFolder';
import ServerResources from './ServerResources';
import VodkaInstall from './VodkaInstall';
import Profiles from '@/modules/profile/services/Profiles';
import SavedServers from '@/modules/saved/services/SavedServers';
import { Game, Joined, JoinInput, LoaderState, ModsQuery, PluginState, ServerMods } from '@sixm/contracts/game/domain';
import { config } from '@/shared/config';
import { GameErrors } from '@sixm/contracts/game/errors';
import { isOlderThan } from '@sixm/contracts/wire/version';

export default class GameSession{
    #install = new VodkaInstall();
    #files = new ModFiles();
    #profiles = new Profiles();
    #saved = new SavedServers();
    #resources = new ServerResources();
    #folder = new ModsFolder();

    async read(): Promise<Game>{
        const profile = await this.#profiles.read();
        const vodkaDir = this.#install.find(profile.vodkaDir);
        const running = await this.#install.isRunning();
        if(vodkaDir === null) return { vodkaDir, plugin: PluginState.Missing, loader: LoaderState.Missing, running, target: null, link: null };
        this.#folder.track(vodkaDir, running);

        return {
            vodkaDir,
            plugin: this.#install.pluginState(vodkaDir),
            loader: this.#install.loaderState(vodkaDir),
            running,
            target: this.#files.readConnect(vodkaDir)?.server ?? null,
            link: this.#files.readLink(vodkaDir)
        };
    }

    async mods({ address }: ModsQuery): Promise<ServerMods>{
        const resolved = await this.#resources.resolve(address);
        const accepted = resolved.hash === null || await this.#saved.acceptsMods(address, resolved.hash);
        return this.#resources.describe(resolved, accepted);
    }

    async join({ address, password, acceptMods = null }: JoinInput): Promise<Joined>{
        const profile = await this.#profiles.read();
        const vodkaDir = this.#install.require(profile.vodkaDir);
        const running = await this.#install.isRunning();
        const { manifest, hash, need } = await this.#resources.resolve(address);
        if(need !== null && isOlderThan(config.version, need)) throw GameErrors.UpdateSixM(need);
        if(running){
            if(this.#folder.activeHash(vodkaDir) !== hash) throw GameErrors.CloseGameForMods();
        }else{
            if(hash !== null && acceptMods !== hash && !await this.#saved.acceptsMods(address, hash)) throw GameErrors.ModsNeedConsent();
            const files = await this.#resources.download(address, manifest);
            if(hash !== null) await this.#saved.acceptMods(address, hash);
            this.#folder.apply(vodkaDir, files, hash);
        }
        if(this.#install.pluginState(vodkaDir) !== PluginState.Current) await this.#installClosed(vodkaDir, running);
        if(!running) this.#install.installLoader(vodkaDir);

        this.#files.writeConnect(vodkaDir, { server: address, name: profile.name, password, nametags: profile.nametags });
        await this.#saved.joined(address);
        if(!running) this.#install.open(vodkaDir);

        return { openedVodka: !running };
    }

    async leave(): Promise<Game>{
        const profile = await this.#profiles.read();
        const vodkaDir = this.#install.require(profile.vodkaDir);
        this.#files.writeConnect(vodkaDir, { server: null, name: profile.name, password: null, nametags: profile.nametags });
        if(!await this.#install.isRunning()) this.#folder.restore(vodkaDir);
        return this.read();
    }

    async install(): Promise<Game>{
        const profile = await this.#profiles.read();
        await this.#installClosed(this.#install.require(profile.vodkaDir), await this.#install.isRunning());
        return this.read();
    }

    async openVodka(){
        const profile = await this.#profiles.read();
        this.#install.open(this.#install.require(profile.vodkaDir));
    }

    async #installClosed(vodkaDir: string, running: boolean){
        if(running) throw GameErrors.GameRunning();
        this.#install.install(vodkaDir);
        this.#install.installLoader(vodkaDir);
    }
}
