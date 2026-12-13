import ServerRowLine, { ROW_GRID } from '@/modules/browse/components/ServerRowLine';
import Empty from '@/shared/components/Empty';
import ScrollArea from '@/shared/components/ScrollArea';
import { ServerRow } from '@sixm/contracts/browse/domain';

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
        <div role='row' className={`${ROW_GRID} mx-2 h-[30px] shrink-0 px-3.5 text-[11.5px] font-medium text-faint`}>
            <span role='columnheader'>Server</span>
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
