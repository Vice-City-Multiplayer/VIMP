import { LATEST_RELEASE_API } from '@/config/links';
import { useEffect, useState } from 'react';

interface Release{
    tag_name?: string;
}

export const useLatestRelease = () => {
    const [tag, setTag] = useState<string | null>(null);

    useEffect(() => {
        const controller = new AbortController();
        fetch(LATEST_RELEASE_API, { signal: controller.signal })
            .then((response) => response.ok ? response.json() as Promise<Release> : Promise.reject(new Error(`GitHub answered ${response.status}`)))
            .then((release) => { if(release.tag_name !== undefined) setTag(release.tag_name); })
            .catch(() => undefined);
        return () => controller.abort();
    }, []);

    return tag;
};
