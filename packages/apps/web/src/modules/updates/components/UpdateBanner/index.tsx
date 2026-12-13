import Tool from '@/shared/components/Tool';
import { updateRoutes } from '@sixm/contracts/updates/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { ArrowUpRight, Sparkles, X } from 'lucide-react';
import { useState } from 'react';

const CHECK_EVERY_MS = 30 * 60 * 1000;
const DISMISSED_KEY = 'sixm.update.dismissed';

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

const UpdateBanner = () => {
    const update = useQuery(updateRoutes.read, {}, { pollMs: CHECK_EVERY_MS });
    const [dismissed, setDismissed] = useState(readDismissed);
    const data = update.data;
    if(data === null || !data.available || data.latest === null || data.url === null || dismissed === data.latest) return null;

    const latest = data.latest;
    const dismiss = () => {
        writeDismissed(latest);
        setDismissed(latest);
    };

    return (
        <div role='status' className='flex h-9 shrink-0 items-center gap-2 border-b border-line bg-band px-4 text-[12.5px]'>
            <Sparkles className='size-3.5 shrink-0 text-muted' aria-hidden='true' />
            <span className='truncate text-foreground'>SixM {latest} is available</span>
            <span className='truncate text-faint'>You have {data.current}</span>
            <span className='ms-auto flex items-center gap-1'>
                <a href={data.url} target='_blank' rel='noreferrer' className='flex h-6 items-center gap-1 rounded-md bg-foreground px-2 font-medium text-panel transition-opacity hover:opacity-90'>
                    Update
                    <ArrowUpRight className='size-3.5' aria-hidden='true' />
                </a>
                <Tool icon={X} hint='Not now' onPress={dismiss} />
            </span>
        </div>
    );
};

export default UpdateBanner;
