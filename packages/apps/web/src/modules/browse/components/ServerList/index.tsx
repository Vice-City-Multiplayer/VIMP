import ServerRowLine, { ROW_GRID } from '@/modules/browse/components/ServerRowLine';
import { outdatedCount } from '@/modules/browse/utils/servers';
import Empty from '@/shared/components/Empty';
import ScrollArea from '@/shared/components/ScrollArea';
import { ServerRow } from '@sixm/contracts/browse/domain';
import { CircleArrowUp } from 'lucide-react';

const UpdateBand = ({ count }: { count: number }) => count === 0 ? null : (
    <div role='status' className='mx-2 flex h-8 shrink-0 items-center gap-2 rounded-md bg-band px-3.5 text-[12.5px] text-ping-fair'>
        <CircleArrowUp className='size-3.5 shrink-0' aria-hidden='true' />
        <span className='truncate'>{count === 1 ? 'A server here needs' : `${count} servers here need`} a newer SixM. Update SixM to join {count === 1 ? 'it' : 'them'}.</span>
    </div>
);

interface ServerListProps{
    servers: ServerRow[];
    focus: number;
    openAddress: string | null;
    emptyText: string;
    onFocus: (index: number) => void;
    onOpen: (server: ServerRow) => void;
    onJoin: (server: ServerRow) => void;
}

const ServerList = ({ servers, focus, openAddress, emptyText, onFocus, onOpen, onJoin }: ServerListProps) => (
    <div role='grid' aria-label='Servers' className='flex min-h-0 flex-1 flex-col'>
        <UpdateBand count={outdatedCount(servers)} />
        <div role='row' className={`${ROW_GRID} mx-2 h-[30px] shrink-0 px-3.5 text-[11.5px] font-medium text-faint`}>
            <span role='columnheader'>Server</span>
            <span role='columnheader' className='text-right'>Mods</span>
            <span role='columnheader' className='text-right'>Players</span>
            <span role='columnheader' className='text-right'>Ping</span>
            <span />
        </div>
        <ScrollArea className='min-h-0 flex-1 px-2 pb-2'>
            {servers.length === 0 ? <Empty>{emptyText}</Empty> : servers.map((server, index) => (
                <ServerRowLine
                    key={server.address}
                    server={server}
                    index={index}
                    isFocused={focus === index}
                    isOpen={openAddress === server.address}
                    onFocus={() => onFocus(index)}
                    onOpen={() => onOpen(server)}
                    onJoin={() => { if(server.online) onJoin(server); }}
                />
            ))}
        </ScrollArea>
    </div>
);

export default ServerList;
