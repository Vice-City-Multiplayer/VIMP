import ModsDownload from '@/modules/game/components/ModsDownload';
import { ModsProgress } from '@vimp/contracts/game/domain';
import { Download } from 'lucide-react';

interface JoinProgressProps{
    serverName: string;
    progress: ModsProgress;
}

const JoinProgress = ({ serverName, progress }: JoinProgressProps) => (
    <aside role='status' aria-label={`Joining ${serverName}`} className='animate-enter absolute bottom-2.5 left-2.5 z-10 flex w-[320px] flex-col gap-2.5 rounded-2xl bg-card px-4 py-3.5 shadow-[var(--card-shadow)]'>
        <span className='flex items-center gap-2 text-[13px] font-medium'>
            <Download className='size-3.5 shrink-0 text-muted' aria-hidden='true' />
            <span className='truncate'>Getting {serverName} ready</span>
        </span>
        <ModsDownload progress={progress} />
    </aside>
);

export default JoinProgress;
