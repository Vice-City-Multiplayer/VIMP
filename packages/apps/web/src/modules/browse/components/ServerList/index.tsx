import ServerRowLine from '@/modules/browse/components/ServerRowLine';
import Band from '@/shared/components/Band';
import Empty from '@/shared/components/Empty';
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
        <Band>
            <span className='size-4' />
            <span>Server</span>
            <span className='ms-auto flex items-center gap-4'>
                <span className='w-12 text-right'>Players</span>
                <span className='w-14 text-right'>Ping</span>
                <span className='hidden w-40 text-right lg:inline'>Address</span>
                <span className='w-7' />
            </span>
        </Band>
        <div className='min-h-0 flex-1 overflow-y-auto'>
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
        </div>
    </div>
);

export default ServerList;
