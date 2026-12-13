import FavoriteButton from '@/modules/browse/components/FavoriteButton';
import { pingTone, playersOf } from '@/modules/browse/utils/servers';
import Face from '@/shared/components/Face';
import Keys from '@/shared/components/Keys';
import Tool from '@/shared/components/Tool';
import { formatSize } from '@/shared/format/size';
import { gameRoutes } from '@sixm/contracts/game/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { ServerRow } from '@sixm/contracts/browse/domain';
import { X } from 'lucide-react';
import { ReactNode } from 'react';

interface ServerDetailsProps{
    server: ServerRow;
    joining: boolean;
    onJoin: () => void;
    onClose: () => void;
}

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
    <div className='grid min-h-8 grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2'>
        <span className='text-[12.5px] text-muted'>{label}</span>
        <div className='flex min-w-0 items-center gap-1.5 text-[13px] text-foreground'>{children}</div>
    </div>
);

const None = () => <span className='text-faint'>Unknown</span>;

const Mods = ({ address }: { address: string }) => {
    const mods = useQuery(gameRoutes.mods, { query: { address } });
    if(mods.error !== undefined) return <span className='text-warning'>Not reachable</span>;
    if(mods.data === null) return <span className='text-faint'>Checking…</span>;
    if(mods.data.mods.length === 0) return <span className='text-muted'>None</span>;
    return <span>{mods.data.mods.length} · {formatSize(mods.data.size)}{mods.data.accepted ? '' : <span className='text-faint'> · asks first</span>}</span>;
};

const ServerDetails = ({ server, joining, onJoin, onClose }: ServerDetailsProps) => (
    <aside aria-label={server.name} className='animate-enter flex w-[22rem] shrink-0 flex-col border-s border-line bg-panel'>
        <div className='flex h-11 shrink-0 items-center gap-2 border-b border-line px-3'>
            <span className='min-w-0 truncate text-[13px] font-medium'>{server.name}</span>
            <span className='ms-auto flex items-center gap-0.5'>
                <FavoriteButton server={server} />
                <Tool icon={X} hint='Close' onPress={onClose} />
            </span>
        </div>
        <div className='flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 pb-8 pt-4'>
            <div className='flex flex-col gap-1'>
                <span className='text-[17px] font-semibold tracking-[-0.01em]'>{server.name}</span>
                {server.desc === '' ? null : <p className='text-[13px] text-foreground/85'>{server.desc}</p>}
            </div>
            <button
                type='button'
                disabled={!server.online || joining}
                onClick={onJoin}
                className='flex h-8 items-center justify-center gap-2 rounded-md bg-foreground text-[13px] font-medium text-panel transition-opacity hover:opacity-90 disabled:opacity-40'
            >
                {server.online ? 'Join server' : 'Not answering'}
                {server.online ? <Keys keys={['↵']} /> : null}
            </button>
            <div className='flex flex-col gap-0.5'>
                <Row label='Status'>
                    <span aria-hidden='true' className={`size-2 rounded-full ${server.online ? 'bg-success' : 'border border-faint'}`} />
                    {server.online ? 'Online' : <span className='text-muted'>Not answering</span>}
                </Row>
                <Row label='Players'>{server.online ? <span className='tabular-nums'>{playersOf(server)}</span> : <None />}</Row>
                <Row label='Ping'>{server.pingMs === null ? <None /> : <span className={`tabular-nums ${pingTone(server.pingMs)}`}>{server.pingMs} ms</span>}</Row>
                <Row label='Password'>{server.locked ? 'Required' : <span className='text-muted'>None</span>}</Row>
                <Row label='Mods'>{server.online ? <Mods address={server.address} /> : <None />}</Row>
                <Row label='Version'>{server.version === null ? <None /> : <span className='font-mono text-[12px]'>{server.version}</span>}</Row>
                <Row label='Address'><span className='truncate font-mono text-[12px] text-muted'>{server.address}</span></Row>
            </div>
            <div className='flex flex-col gap-2'>
                <h2 className='text-[12px] font-medium text-muted'>Playing now</h2>
                {server.names.length === 0
                    ? <p className='text-[13px] text-faint'>Nobody yet.</p>
                    : (
                        <ul className='flex flex-col gap-0.5'>
                            {server.names.map((name) => (
                                <li key={name} className='flex h-7 items-center gap-2 text-[13px]'>
                                    <Face name={name} size={18} />
                                    <span className='truncate'>{name}</span>
                                </li>
                            ))}
                        </ul>
                    )}
            </div>
        </div>
    </aside>
);

export default ServerDetails;
