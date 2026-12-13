import { cleanVersion, isNewer } from '../utils/version';
import { config } from '@/shared/config';
import { RELEASES_REPOSITORY, Update } from '@sixm/contracts/updates/domain';
import typia from 'typia';

const LATEST_URL = `https://api.github.com/repos/${RELEASES_REPOSITORY}/releases/latest`;
const TIMEOUT_MS = 5000;
const INSTALLER = /\.exe$/i;

interface GithubRelease{
    tag_name: string;
    html_url: string;
    draft: boolean;
    prerelease: boolean;
    assets: { name: string; browser_download_url: string }[];
}

const isRelease = typia.createIs<GithubRelease>();

const fetchLatest = async (): Promise<GithubRelease | null> => {
    try{
        const response = await fetch(LATEST_URL, {
            headers: { accept: 'application/vnd.github+json', 'user-agent': 'SixM-launcher' },
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
        if(!response.ok) return null;
        const body: unknown = await response.json();
        return isRelease(body) && !body.draft && !body.prerelease ? body : null;
    }catch{
        return null;
    }
};

export default class Releases{
    async check(): Promise<Update>{
        const current = config.version;
        const release = await fetchLatest();
        const latest = release === null ? null : cleanVersion(release.tag_name);
        if(release === null || latest === null) return { current, latest: null, available: false, url: null };

        const installer = release.assets.find((asset) => INSTALLER.test(asset.name));
        return {
            current,
            latest,
            available: isNewer(latest, current),
            url: installer?.browser_download_url ?? release.html_url
        };
    }
}
