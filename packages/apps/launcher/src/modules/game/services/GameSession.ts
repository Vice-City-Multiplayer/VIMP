import ModFiles from './ModFiles';
import VodkaInstall from './VodkaInstall';
import Profiles from '@/modules/profile/services/Profiles';
import SavedServers from '@/modules/saved/services/SavedServers';
import { Game, Joined, JoinInput, PluginState } from '@vodka-mp/contracts/game/domain';
import { GameErrors } from '@vodka-mp/contracts/game/errors';

export default class GameSession{
    #install = new VodkaInstall();
    #files = new ModFiles();
    #profiles = new Profiles();
    #saved = new SavedServers();

    async read(): Promise<Game>{
        const profile = await this.#profiles.read();
        const vodkaDir = this.#install.find(profile.vodkaDir);
        const running = await this.#install.isRunning();
        if(vodkaDir === null) return { vodkaDir, plugin: PluginState.Missing, running, target: null, link: null };

        return {
            vodkaDir,
            plugin: this.#install.pluginState(vodkaDir),
            running,
            target: this.#files.readConnect(vodkaDir)?.server ?? null,
            link: this.#files.readLink(vodkaDir)
        };
    }

    async join({ address, password }: JoinInput): Promise<Joined>{
        const profile = await this.#profiles.read();
        if(profile.name === '') throw GameErrors.NameMissing();
        const vodkaDir = this.#install.require(profile.vodkaDir);
        const running = await this.#install.isRunning();
        if(this.#install.pluginState(vodkaDir) !== PluginState.Current) await this.#installClosed(vodkaDir, running);

        this.#files.writeConnect(vodkaDir, { server: address, name: profile.name, password, nametags: profile.nametags });
        await this.#saved.joined(address);
        if(!running) this.#install.open(vodkaDir);

        return { openedVodka: !running };
    }

    async leave(): Promise<Game>{
        const profile = await this.#profiles.read();
        const vodkaDir = this.#install.require(profile.vodkaDir);
        this.#files.writeConnect(vodkaDir, { server: null, name: profile.name, password: null, nametags: profile.nametags });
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
    }
}
