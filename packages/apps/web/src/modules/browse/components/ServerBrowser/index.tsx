import { isTyping } from '@/app/hooks/use-go-keys';
import { playPlaces } from '@/app/places';
import DirectJoin from '@/modules/browse/components/DirectJoin';
import PasswordDialog from '@/modules/browse/components/PasswordDialog';
import ServerDetails from '@/modules/browse/components/ServerDetails';
import ServerList from '@/modules/browse/components/ServerList';
import ViewTabs from '@/modules/browse/components/ViewTabs';
import { JoinTarget, useJoin } from '@/modules/browse/hooks/use-join';
import { countIn, filterServers, ServerView, serverViews } from '@/modules/browse/utils/servers';
import Bar from '@/shared/components/Bar';
import Crumb from '@/shared/components/Crumb';
import Search from '@/shared/components/Search';
import Tool from '@/shared/components/Tool';
import { BrowseSource, ServerRow } from '@sixm/contracts/browse/domain';
import { browseRoutes } from '@sixm/contracts/browse/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

const EMPTY_TEXT: Record<BrowseSource, string> = {
    [BrowseSource.Internet]: 'No servers listed right now. Host one, or connect by address.',
    [BrowseSource.Lan]: 'No servers on your local network. Host one from Host a server.',
    [BrowseSource.Saved]: 'Nothing saved yet. Star a server or connect by address and it shows up here.'
};

const PLACE_OF: Record<BrowseSource, number> = {
    [BrowseSource.Internet]: 0,
    [BrowseSource.Lan]: 1,
    [BrowseSource.Saved]: 2
};

interface ServerBrowserProps{
    source: BrowseSource;
}

const ServerBrowser = ({ source }: ServerBrowserProps) => {
    const browse = useQuery(browseRoutes.list, { query: { source } });
    const join = useJoin();
    const [search, setSearch] = useState('');
    const [view, setView] = useState<ServerView>(ServerView.All);
    const [focus, setFocus] = useState(-1);
    const [openAddress, setOpenAddress] = useState<string | null>(null);
    const [asking, setAsking] = useState<JoinTarget | null>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const place = playPlaces.places[PLACE_OF[source]];

    const all = browse.data?.servers ?? [];
    const servers = filterServers(all, view, search);
    const opened = servers.find((server) => server.address === openAddress) ?? null;
    const views = serverViews.map((option) => ({ ...option, count: countIn(all, option.id) }));

    const start = (target: JoinTarget) => {
        if(target.locked) return setAsking(target);
        void join.run(target, null);
    };

    const open = (server: ServerRow) => setOpenAddress(server.address);

    const onKey = useEffectEvent((event: KeyboardEvent) => {
        if(event.metaKey || event.ctrlKey || event.altKey || asking !== null) return;
        if(isTyping(event.target)){
            if(event.key === 'Escape' && event.target instanceof HTMLElement) event.target.blur();
            return;
        }
        const step = event.key === 'j' || event.key === 'ArrowDown' ? 1 : event.key === 'k' || event.key === 'ArrowUp' ? -1 : 0;
        if(step !== 0 && servers.length > 0){
            event.preventDefault();
            const next = Math.max(0, Math.min(servers.length - 1, focus + step));
            setFocus(next);
            document.querySelector(`[data-row="${next}"]`)?.scrollIntoView({ block: 'nearest' });
            if(openAddress !== null) open(servers[next]);
        }
        if(event.key === 'Enter'){
            if(opened?.online) start(opened);
            else if(servers[focus] !== undefined) open(servers[focus]);
        }
        if(event.key === 'Escape') setOpenAddress(null);
        if(event.key === '/'){
            event.preventDefault();
            searchRef.current?.focus();
        }
        if(event.key === 'r') browse.reload();
    });

    useEffect(() => {
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    return (
        <div className='flex min-h-0 flex-1'>
            <section aria-label={place.label} className='flex min-w-0 flex-1 flex-col'>
                <Bar
                    actions={(
                        <>
                            <Search value={search} label='Search servers' inputRef={searchRef} onChange={(value) => { setSearch(value); setFocus(-1); }} />
                            <Tool icon={RefreshCw} hint='Refresh (R)' isDisabled={browse.fetching} iconClass={browse.fetching ? 'animate-spin' : ''} onPress={browse.reload} />
                            <DirectJoin onJoin={start} />
                        </>
                    )}
                >
                    <Crumb icon={place.icon} label={place.label} count={browse.data === null ? '' : String(all.length)} />
                    <span className='w-2' />
                    <ViewTabs value={view} options={views} onChange={(next) => { setView(next); setFocus(-1); }} />
                </Bar>
                {(browse.data?.problems ?? []).map((problem) => (
                    <div key={problem} role='alert' className='flex h-9 shrink-0 items-center gap-2 border-b border-line px-4 text-[12.5px] text-warning'>
                        <TriangleAlert className='size-3.5 shrink-0' aria-hidden='true' />
                        <span className='truncate'>{problem}</span>
                    </div>
                ))}
                <ServerList
                    servers={servers}
                    focus={focus}
                    openAddress={openAddress}
                    emptyText={browse.data === null ? 'Looking for servers…' : all.length === 0 ? EMPTY_TEXT[source] : 'No server matches.'}
                    onFocus={setFocus}
                    onOpen={open}
                    onJoin={start}
                />
            </section>
            {opened === null ? null : <ServerDetails key={opened.address} server={opened} joining={join.loading} onJoin={() => start(opened)} onClose={() => setOpenAddress(null)} />}
            {asking === null ? null : (
                <PasswordDialog
                    serverName={asking.name}
                    onCancel={() => setAsking(null)}
                    onJoin={(password) => {
                        setAsking(null);
                        void join.run(asking, password);
                    }}
                />
            )}
        </div>
    );
};

export default ServerBrowser;
