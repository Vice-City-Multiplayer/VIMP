import { ServerRow } from '@vodka-mp/contracts/browse/domain';
import { Button } from '@heroui/react';

interface ServerDetailsProps{
    server: ServerRow;
    joining: boolean;
    onJoin: () => void;
}

const metaOf = (server: ServerRow) => server.online
    ? [server.address, `${server.players}/${server.max} players`, `${server.pingMs} ms`, `version ${server.version}`, server.locked ? 'password' : null].filter((part) => part !== null).join(' · ')
    : `${server.address} · not answering`;

const ServerDetails = ({ server, joining, onJoin }: ServerDetailsProps) => (
    <aside aria-label='Selected server' className='animate-enter rounded-xl border border-border bg-surface p-4'>
        <div className='flex items-start gap-4'>
            <div className='min-w-0 flex-1'>
                <h2 className='truncate text-lg font-bold'>{server.name}</h2>
                {server.desc !== '' && <p className='text-muted'>{server.desc}</p>}
                <p className='mt-1 text-xs text-muted'>{metaOf(server)}</p>
            </div>
            <Button isDisabled={!server.online || joining} onPress={onJoin}>Join</Button>
        </div>
        {server.names.length > 0 && (
            <ul aria-label='Players online' className='mt-3 flex flex-wrap gap-1.5'>
                {server.names.map((name) => <li key={name} className='rounded-full border border-border px-2 py-0.5 text-xs'>{name}</li>)}
            </ul>
        )}
    </aside>
);

export default ServerDetails;
