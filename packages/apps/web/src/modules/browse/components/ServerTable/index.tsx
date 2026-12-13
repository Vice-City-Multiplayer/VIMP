import FavoriteButton from '@/modules/browse/components/FavoriteButton';
import { ServerRow } from '@vodka-mp/contracts/browse/domain';
import { TableBody, TableCell, TableColumn, TableContent, TableHeader, TableRoot, TableRow, TableScrollContainer } from '@heroui/react';
import { Lock } from 'lucide-react';
import { ComponentProps } from 'react';

type SelectionHandler = NonNullable<ComponentProps<typeof TableContent>['onSelectionChange']>;

const GOOD_PING_MS = 80;
const FAIR_PING_MS = 160;

const pingTone = (ms: number | null) => {
    if(ms === null) return 'text-muted';
    if(ms < GOOD_PING_MS) return 'text-success';
    return ms < FAIR_PING_MS ? 'text-warning' : 'text-danger';
};

interface ServerTableProps{
    servers: ServerRow[];
    selected: string | null;
    emptyText: string;
    onSelect: (address: string | null) => void;
    onJoin: (server: ServerRow) => void;
}

const ServerTable = ({ servers, selected, emptyText, onSelect, onJoin }: ServerTableProps) => {
    const select: SelectionHandler = (keys) => {
        const [first] = keys === 'all' ? [] : [...keys];
        onSelect(first === undefined ? null : String(first));
    };

    return (
        <TableRoot className='min-h-0 flex-1'>
            <TableScrollContainer>
                <TableContent
                    aria-label='Servers'
                    selectionMode='single'
                    selectionBehavior='replace'
                    selectedKeys={selected === null ? [] : [selected]}
                    onSelectionChange={select}
                    onRowAction={(key) => {
                        const server = servers.find((each) => each.address === key);
                        if(server?.online) onJoin(server);
                    }}
                >
                    <TableHeader>
                        <TableColumn className='w-8'><span className='sr-only'>Password</span></TableColumn>
                        <TableColumn isRowHeader>Server</TableColumn>
                        <TableColumn className='w-28 text-right'>Players</TableColumn>
                        <TableColumn className='w-24 text-right'>Ping</TableColumn>
                        <TableColumn className='w-48'>Address</TableColumn>
                        <TableColumn className='w-12'><span className='sr-only'>Saved</span></TableColumn>
                    </TableHeader>
                    <TableBody items={servers} renderEmptyState={() => <p className='p-10 text-center text-muted'>{emptyText}</p>}>
                        {(server) => (
                            <TableRow id={server.address} className={server.online ? '' : 'text-muted'}>
                                <TableCell>{server.locked && <Lock aria-label='Needs a password' className='size-4' />}</TableCell>
                                <TableCell>
                                    <p className='font-semibold'>{server.name}{!server.online && <span className='ml-2 text-xs'>not answering</span>}</p>
                                    {server.desc !== '' && <p className='text-xs text-muted'>{server.desc}</p>}
                                </TableCell>
                                <TableCell className='text-right tabular-nums'>{server.online ? `${server.players}/${server.max}` : '–'}</TableCell>
                                <TableCell className={`text-right tabular-nums ${pingTone(server.pingMs)}`}>{server.pingMs === null ? '–' : `${server.pingMs} ms`}</TableCell>
                                <TableCell className='font-mono text-xs text-muted'>{server.address}</TableCell>
                                <TableCell><FavoriteButton server={server} /></TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </TableContent>
            </TableScrollContainer>
        </TableRoot>
    );
};

export default ServerTable;
