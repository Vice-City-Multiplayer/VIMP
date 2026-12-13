import { DOWNLOAD_URL, LATEST_RELEASE_URL } from '@/config/links';
import { useLatestRelease } from '@/hooks/use-latest-release';

const Download = () => {
    const tag = useLatestRelease();

    return (
        <div className='cta'>
            <a className='dl' href={DOWNLOAD_URL}>
                <svg viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth={2.4} strokeLinecap='round' strokeLinejoin='round' aria-hidden='true'><path d='M12 4v11M7 10l5 5 5-5M5 20h14' /></svg>
                Download for Windows
            </a>
            <div className='meta'>
                <span>{tag ?? 'Latest release'}</span>
                <span>·</span>
                <span>Windows installer</span>
                <span>·</span>
                <a href={LATEST_RELEASE_URL}>Release notes</a>
            </div>
        </div>
    );
};

export default Download;
