import ProgressLine from '@/shared/components/ProgressLine';
import { formatSize } from '@/shared/format/size';
import { ModsProgress } from '@sixm/contracts/game/domain';

const ModsDownload = ({ progress }: { progress: ModsProgress }) => (
    <div className='flex flex-col gap-1.5'>
        <ProgressLine value={progress.done} total={progress.total} label='Downloading mods' />
        <div className='flex items-center gap-2 text-[12px] tabular-nums text-muted'>
            <span className='min-w-0 flex-1 truncate'>{progress.file ?? 'Checking downloaded mods…'}</span>
            <span className='shrink-0'>{formatSize(progress.done)} of {formatSize(progress.total)}</span>
        </div>
    </div>
);

export default ModsDownload;
