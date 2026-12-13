import { useUpdateInstall } from '@/modules/updates/hooks/use-update-install';
import ProgressLine from '@/shared/components/ProgressLine';
import Tool from '@/shared/components/Tool';
import { desktopBridge } from '@/shared/desktop/bridge';
import { formatSize } from '@/shared/format/size';
import { InstallPhase } from '@sixm/contracts/updates/domain';
import { updateRoutes } from '@sixm/contracts/updates/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { ArrowUpRight, Download, RefreshCw, Sparkles, TriangleAlert, X } from 'lucide-react';
import { ReactNode, useState } from 'react';

const CHECK_EVERY_MS = 30 * 60 * 1000;
const DISMISSED_KEY = 'sixm.update.dismissed';
const ACTION = 'flex h-6 items-center gap-1 rounded-full bg-foreground px-2.5 font-medium text-canvas transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-50';

const readDismissed = () => {
    try{
        return localStorage.getItem(DISMISSED_KEY);
    }catch{
        return null;
    }
};

const writeDismissed = (version: string) => {
    try{
        localStorage.setItem(DISMISSED_KEY, version);
    }catch{
        return;
    }
};

const Band = ({ children }: { children: ReactNode }) => (
    <div role='status' aria-live='polite' className='flex h-9 shrink-0 items-center gap-2 bg-group px-4 text-[12.5px]'>
        {children}
    </div>
);

const UpdateBanner = () => {
    const update = useQuery(updateRoutes.read, {}, { pollMs: CHECK_EVERY_MS });
    const installer = useUpdateInstall();
    const [dismissed, setDismissed] = useState(readDismissed);
    const install = installer.install;

    if(install !== null && installer.phase === InstallPhase.Downloading){
        return (
            <Band>
                <Download className='size-3.5 shrink-0 text-muted' aria-hidden='true' />
                <span className='truncate text-foreground'>Downloading SixM {install.version}</span>
                <span className='ms-auto flex w-56 shrink-0 items-center gap-2.5'>
                    <ProgressLine value={install.received} total={install.total} label='Downloading the update' />
                    <span className='shrink-0 tabular-nums text-faint'>{formatSize(install.received)} of {formatSize(install.total)}</span>
                </span>
            </Band>
        );
    }

    if(installer.phase === InstallPhase.Installing){
        return (
            <Band>
                <RefreshCw className='size-3.5 shrink-0 animate-spin text-muted' aria-hidden='true' />
                <span className='truncate text-foreground'>Restarting…</span>
                <span className='truncate text-faint'>SixM opens again once the update is installed</span>
            </Band>
        );
    }

    const data = update.data;
    if(data === null || !data.available || data.latest === null || data.url === null || dismissed === data.latest) return null;

    const latest = data.latest;
    const dismiss = () => {
        writeDismissed(latest);
        setDismissed(latest);
    };
    const failed = install !== null && installer.phase === InstallPhase.Failed ? install.message : null;

    return (
        <Band>
            {failed === null ? <Sparkles className='size-3.5 shrink-0 text-muted' aria-hidden='true' /> : <TriangleAlert className='size-3.5 shrink-0 text-ping-bad' aria-hidden='true' />}
            <span className='truncate text-foreground'>SixM {latest} is available</span>
            {failed === null ? <span className='truncate text-faint'>You have {data.current}</span> : <span className='truncate text-ping-bad'>{failed}</span>}
            <span className='ms-auto flex items-center gap-1'>
                {desktopBridge === null ? (
                    <a href={data.url} target='_blank' rel='noreferrer' className={ACTION}>
                        Update
                        <ArrowUpRight className='size-3.5' aria-hidden='true' />
                    </a>
                ) : (
                    <button type='button' disabled={installer.starting} onClick={() => { void installer.run(); }} className={ACTION}>
                        {failed === null ? 'Update' : 'Try again'}
                    </button>
                )}
                <Tool icon={X} hint='Not now' onPress={dismiss} />
            </span>
        </Band>
    );
};

export default UpdateBanner;
