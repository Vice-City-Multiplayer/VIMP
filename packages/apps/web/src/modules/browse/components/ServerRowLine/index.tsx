import FavoriteButton from '@/modules/browse/components/FavoriteButton';
import { pingTone, playersOf } from '@/modules/browse/utils/servers';
import { ServerRow } from '@sixm/contracts/browse/domain';
import { Lock } from 'lucide-react';

interface ServerRowLineProps{
    server: ServerRow;
    index: number;
    isFocused: boolean;
    isOpen: boolean;
    onOpen: () => void;
    onFocus: () => void;
    onJoin: () => void;
}

const ServerRowLine = ({ server, index, isFocused, isOpen, onOpen, onFocus, onJoin }: ServerRowLineProps) => (
    <div
        data-row={index}
        role='row'
        aria-selected={isOpen}
        onClick={onOpen}
        onDoubleClick={onJoin}
        onMouseMove={onFocus}
        className={`flex h-10 cursor-default items-center gap-3 border-b border-line/60 px-4 ${isOpen ? 'bg-pressed' : isFocused ? 'bg-hover' : ''} ${server.online ? '' : 'opacity-60'}`}
    >
        <span role='gridcell' className='grid size-4 shrink-0 place-items-center text-muted'>
            {server.locked ? <Lock className='size-3.5' aria-label='Needs a password' /> : <span aria-hidden='true' className={`size-1.5 rounded-full ${server.online ? 'bg-success' : 'bg-faint'}`} />}
        </span>
        <span role='gridcell' className='min-w-0 shrink-0 truncate text-[13px] text-foreground sm:max-w-[18rem]'>{server.name}</span>
        <span role='gridcell' className='hidden min-w-0 truncate text-[13px] text-muted md:inline'>{server.online ? server.desc : 'Not answering'}</span>
        <span className='ms-auto flex shrink-0 items-center gap-4'>
            <span role='gridcell' className='w-12 text-right text-[12.5px] tabular-nums text-foreground/90'>{playersOf(server)}</span>
            <span role='gridcell' className={`w-14 text-right text-[12.5px] tabular-nums ${pingTone(server.pingMs)}`}>{server.pingMs === null ? '–' : `${server.pingMs} ms`}</span>
            <span role='gridcell' className='hidden w-40 truncate text-right font-mono text-[11.5px] text-faint lg:inline'>{server.address}</span>
            <span role='gridcell' onClick={(event) => event.stopPropagation()}><FavoriteButton server={server} /></span>
        </span>
    </div>
);

export default ServerRowLine;
