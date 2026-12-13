import FavoriteButton from '@/modules/browse/components/FavoriteButton';
import { pingTone } from '@/modules/browse/utils/servers';
import Face from '@/shared/components/Face';
import ScrollArea from '@/shared/components/ScrollArea';
import Tool from '@/shared/components/Tool';
import { formatSize } from '@/shared/format/size';
import { gameRoutes } from '@sixm/contracts/game/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { ServerRow } from '@sixm/contracts/browse/domain';
import { toast } from '@heroui/react';
import { CircleArrowUp, Copy, Lock, LockOpen, Package, SignalHigh, Users, X } from 'lucide-react';
import { ReactNode } from 'react';

interface ServerDetailsProps{
    server: ServerRow;
    joining: boolean;
    onJoin: () => void;
    onClose: () => void;
}

const Fact = ({ icon, className = '', children }: { icon: ReactNode; className?: string; children: ReactNode }) => (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>{icon}{children}</span>
);

const ICON = 'size-3.5 shrink-0';

const Mods = ({ address }: { address: string }) => {
    const mods = useQuery(gameRoutes.mods, { query: { address } });
    if(mods.error !== undefined) return <Fact icon={<Package className={ICON} aria-hidden='true' />} className='text-ping-fair'>Mods not reachable</Fact>;
    if(mods.data === null || mods.data.mods.length === 0) return null;
    return (
        <Fact icon={<Package className={ICON} aria-hidden='true' />}>
            {mods.data.mods.length} mods · {formatSize(mods.data.size)}{mods.data.accepted ? '' : ' · asks first'}
        </Fact>
    );
};

const copyAddress = (address: string) => {
    void navigator.clipboard.writeText(address).then(() => toast.success('Address copied'), () => toast.danger('Could not copy the address'));
};

const ServerDetails = ({ server, joining, onJoin, onClose }: ServerDetailsProps) => (
    <aside aria-label={server.name} className='animate-enter relative mb-2.5 me-2.5 flex w-[340px] shrink-0 flex-col overflow-hidden rounded-2xl bg-card shadow-[var(--card-shadow)]'>
        <button type='button' aria-label='Close' title='Close' onClick={onClose} className='absolute right-3 top-3 grid size-6 place-items-center rounded-full bg-fill text-muted transition-colors hover:text-foreground'>
            <X className='size-3' strokeWidth={3} aria-hidden='true' />
        </button>
        <div className='flex flex-col gap-[3px] px-5 pb-[18px] pt-5'>
            <h2 className='pe-8 text-[20px] font-semibold leading-tight tracking-[-0.022em] text-balance'>{server.name}</h2>
            {server.online ? (server.desc === '' ? null : <p className='text-[13px] text-muted'>{server.desc}</p>) : <p className='text-[13px] text-muted'>Not answering</p>}
            <div className='mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px] tabular-nums text-muted'>
                <Fact icon={<Users className={ICON} aria-hidden='true' />}>{server.online && server.players !== null ? `${server.players} of ${server.max ?? '?'}` : '–'}</Fact>
                <Fact icon={<SignalHigh className={ICON} aria-hidden='true' />} className={pingTone(server.pingMs)}>{server.pingMs === null ? '–' : `${server.pingMs} ms`}</Fact>
                {server.locked
                    ? <Fact icon={<Lock className={ICON} aria-hidden='true' />}>Password</Fact>
                    : <Fact icon={<LockOpen className={ICON} aria-hidden='true' />}>Open</Fact>}
                {server.online ? <Mods address={server.address} /> : null}
                {server.outdated ? <Fact icon={<CircleArrowUp className={ICON} aria-hidden='true' />} className='text-ping-fair'>Needs SixM {server.needs}</Fact> : null}
            </div>
            <div className='mt-4 flex gap-2'>
                <button
                    type='button'
                    disabled={!server.online || joining}
                    onClick={onJoin}
                    className='h-8 flex-1 rounded-full bg-foreground text-[13px] font-semibold text-canvas transition-opacity hover:opacity-90 disabled:bg-fill disabled:text-faint'
                >
                    {server.online ? 'Join' : 'Not answering'}
                </button>
                <FavoriteButton server={server} shape='round' />
                <Tool icon={Copy} hint='Copy address' tone='outline' shape='round' onPress={() => copyAddress(server.address)} />
            </div>
        </div>
        <h3 className='mx-5 flex gap-1.5 text-[13px] font-semibold'>
            Playing now
            {server.online && server.players !== null ? <span className='font-medium tabular-nums text-faint'>{server.players}</span> : null}
        </h3>
        <ScrollArea className='min-h-0 flex-1 px-2.5 pb-3 pt-1.5'>
            {server.names.length === 0
                ? <p className='px-3 py-7 text-center text-[13px] text-faint'>{server.online ? 'Nobody yet.' : 'This server is not answering.'}</p>
                : (
                    <ul className='flex flex-col'>
                        {server.names.map((name) => (
                            <li key={name} className='flex h-9 items-center gap-2.5 rounded-lg px-2 text-[13px] hover:bg-hover'>
                                <Face name={name} size={26} />
                                <span className='truncate'>{name}</span>
                            </li>
                        ))}
                    </ul>
                )}
        </ScrollArea>
        <div className='flex justify-between gap-3 px-5 pb-3.5 pt-2.5 text-[11.5px] text-faint'>
            <span className='truncate'>{server.address}</span>
            {server.version === null ? null : <span className='shrink-0'>Version {server.version}</span>}
        </div>
    </aside>
);

export default ServerDetails;
