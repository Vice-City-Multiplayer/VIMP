import FavoriteButton from '@/modules/browse/components/FavoriteButton';
import { isFull, modsOf, pingTone, playersOf } from '@/modules/browse/utils/servers';
import { ServerRow } from '@vimp/contracts/browse/domain';
import { CircleArrowUp, Lock } from 'lucide-react';

export const ROW_GRID = 'grid grid-cols-[minmax(0,1fr)_3rem_4rem_4rem_1.75rem] items-center gap-4';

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
        className={`group ${ROW_GRID} h-[34px] cursor-default rounded-md px-3.5 even:bg-stripe ${isOpen ? 'bg-pressed even:bg-pressed' : isFocused ? 'bg-hover even:bg-hover' : ''} ${server.online ? '' : 'opacity-50'}`}
    >
        <span role='gridcell' className='flex min-w-0 items-center gap-2'>
            <span className='min-w-0 shrink-0 truncate text-[13px] text-foreground sm:max-w-[18rem]'>{server.name}</span>
            {server.locked ? <Lock className='size-[11px] shrink-0 text-faint' aria-label='Needs a password' /> : null}
            {server.outdated ? <CircleArrowUp className='size-[11px] shrink-0 text-ping-fair' aria-label={`Needs VIMP ${server.needs ?? ''}`} /> : null}
            <span className='hidden min-w-0 truncate text-[13px] text-faint md:inline'>{server.online ? server.desc : 'Not answering'}</span>
        </span>
        <span role='gridcell' className='text-right text-[13px] tabular-nums text-foreground/85'>{modsOf(server)}</span>
        <span role='gridcell' className={`text-right text-[13px] tabular-nums ${isFull(server) ? 'text-muted' : 'text-foreground/85'}`}>{playersOf(server)}</span>
        <span role='gridcell' className={`text-right text-[13px] tabular-nums ${pingTone(server.pingMs)}`}>{server.pingMs === null ? '–' : `${server.pingMs} ms`}</span>
        <span
            role='gridcell'
            onClick={(event) => event.stopPropagation()}
            className={`flex justify-end transition-opacity ${server.favorite ? '' : 'opacity-0 focus-within:opacity-100 group-hover:opacity-100'}`}
        >
            <FavoriteButton server={server} />
        </span>
    </div>
);

export default ServerRowLine;
