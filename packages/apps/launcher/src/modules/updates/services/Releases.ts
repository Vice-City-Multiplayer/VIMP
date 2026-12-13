import { cleanVersion, isNewer } from '../utils/version';
import { config } from '@/shared/config';
import { RELEASES_REPOSITORY, Update } from '@sixm/contracts/updates/domain';
import { UpdateErrors } from '@sixm/contracts/updates/errors';
import typia from 'typia';

const LATEST_URL = `https://api.github.com/repos/${RELEASES_REPOSITORY}/releases/latest`;
const TIMEOUT_MS = 5000;
const INSTALLER = /^SixM-Setup.*\.exe$/i;
const DIGEST = /^sha256:([0-9a-f]{64})$/i;

export const USER_AGENT = 'SixM-launcher';

interface GithubAsset{
    name: string;
    browser_download_url: string;
    size?: number;
    digest?: string | null;
}

interface GithubRelease{
    tag_name: string;
    html_url: string;
    draft: boolean;
    prerelease: boolean;
    assets: GithubAsset[];
}

export interface Installer{
    version: string;
    url: string;
    size: number;
    sha256: string | null;
}

const isRelease = typia.createIs<GithubRelease>();

const fetchLatest = async (): Promise<GithubRelease | null> => {
    try{
        const response = await fetch(LATEST_URL, {
            headers: { accept: 'application/vnd.github+json', 'user-agent': USER_AGENT },
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
        if(!response.ok) return null;
        const body: unknown = await response.json();
        return isRelease(body) && !body.draft && !body.prerelease ? body : null;
    }catch{
        return null;
    }
};

const installerOf = (release: GithubRelease) => release.assets.find((asset) => INSTALLER.test(asset.name)) ?? null;

const sha256Of = (asset: GithubAsset) => DIGEST.exec(asset.digest ?? '')?.[1].toLowerCase() ?? null;

export default class Releases{
    async check(): Promise<Update>{
        const current = config.version;
        const release = await fetchLatest();
        const latest = release === null ? null : cleanVersion(release.tag_name);
        if(release === null || latest === null) return { current, latest: null, available: false, url: null };

        return {
            current,
            latest,
            available: isNewer(latest, current),
            url: installerOf(release)?.browser_download_url ?? release.html_url
        };
    }

    async installer(): Promise<Installer>{
        const release = await fetchLatest();
        const latest = release === null ? null : cleanVersion(release.tag_name);
        if(release === null || latest === null) throw UpdateErrors.NoInstaller();
        if(!isNewer(latest, config.version)) throw UpdateErrors.UpToDate();

        const asset = installerOf(release);
        if(asset === null || asset.size === undefined) throw UpdateErrors.NoInstaller();
        return { version: latest, url: asset.browser_download_url, size: asset.size, sha256: sha256Of(asset) };
    }
}
