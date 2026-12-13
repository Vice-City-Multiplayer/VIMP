import Releases, { Installer, USER_AGENT } from './Releases';
import Setup from './Setup';
import { dataDir } from '@/shared/config';
import { eventBus } from '@pollium/readable/events/EventBus';
import { InstallPhase, UpdateInstall } from '@sixm/contracts/updates/domain';
import { createHash } from 'node:crypto';
import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';

const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000;
const PROGRESS_EVERY_MS = 200;
const MAX_INSTALLER_BYTES = 1024 * 1024 * 1024;
const DOWNLOAD_FAILED = 'The update did not download. Try again.';
const MISMATCH = 'The downloaded update did not match the release. Try again.';
const START_FAILED = 'The installer could not start. Try again.';

const IDLE: UpdateInstall = { phase: InstallPhase.Idle, version: null, received: 0, total: 0, message: null };

const updatesDir = () => join(dataDir, 'updates');

class InstallFailure extends Error{}

class UpdateInstaller{
    #releases = new Releases();
    #setup = new Setup();
    #state: UpdateInstall = IDLE;
    #sentAt = 0;
    #busy = false;

    get state(){
        return this.#state;
    }

    async start(): Promise<UpdateInstall>{
        if(this.#busy) return this.#state;
        this.#busy = true;
        try{
            const installer = await this.#releases.installer();
            this.#set({ phase: InstallPhase.Downloading, version: installer.version, received: 0, total: installer.size, message: null });
            void this.#install(installer).finally(() => {
                this.#busy = false;
            });
            return this.#state;
        }catch(cause: unknown){
            this.#busy = false;
            throw cause;
        }
    }

    async #install(installer: Installer){
        try{
            const path = await this.#download(installer);
            await this.#setup.run(path).catch(() => {
                throw new InstallFailure(START_FAILED);
            });
            this.#set({ ...this.#state, phase: InstallPhase.Installing });
        }catch(cause: unknown){
            rmSync(updatesDir(), { recursive: true, force: true });
            this.#set({ ...this.#state, phase: InstallPhase.Failed, message: cause instanceof InstallFailure ? cause.message : DOWNLOAD_FAILED });
        }
    }

    async #download(installer: Installer){
        if(installer.size > MAX_INSTALLER_BYTES) throw new InstallFailure(MISMATCH);
        rmSync(updatesDir(), { recursive: true, force: true });
        mkdirSync(updatesDir(), { recursive: true });
        const target = join(updatesDir(), `SixM-Setup-${installer.version}.exe`);
        const partial = `${target}.part`;

        const response = await fetch(installer.url, {
            headers: { 'user-agent': USER_AGENT },
            signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)
        });
        if(!response.ok || response.body === null) throw new InstallFailure(DOWNLOAD_FAILED);

        const hash = createHash('sha256');
        const file = await open(partial, 'w');
        let received = 0;
        try{
            for await (const chunk of response.body){
                received += chunk.byteLength;
                if(received > installer.size) throw new InstallFailure(MISMATCH);
                hash.update(chunk);
                await file.write(chunk);
                this.#progress(received);
            }
        }finally{
            await file.close();
        }

        if(received !== installer.size) throw new InstallFailure(MISMATCH);
        if(installer.sha256 !== null && hash.digest('hex') !== installer.sha256) throw new InstallFailure(MISMATCH);
        renameSync(partial, target);
        this.#set({ ...this.#state, received });
        return target;
    }

    #progress(received: number){
        this.#state = { ...this.#state, received };
        if(Date.now() - this.#sentAt >= PROGRESS_EVERY_MS) this.#set(this.#state);
    }

    #set(state: UpdateInstall){
        this.#state = state;
        this.#sentAt = Date.now();
        eventBus.emit('update.changed', { install: state });
    }
}

export const updateInstaller = new UpdateInstaller();
