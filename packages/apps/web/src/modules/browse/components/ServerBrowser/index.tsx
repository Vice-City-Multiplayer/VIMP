import { isTyping } from '@/app/hooks/use-go-keys';
import DirectJoin from '@/modules/browse/components/DirectJoin';
import JoinProgress from '@/modules/browse/components/JoinProgress';
import ModsDialog from '@/modules/browse/components/ModsDialog';
import PasswordDialog from '@/modules/browse/components/PasswordDialog';
import ServerDetails from '@/modules/browse/components/ServerDetails';
import ServerList from '@/modules/browse/components/ServerList';
import ViewSelect from '@/modules/browse/components/ViewSelect';
import { JoinTarget, useJoin } from '@/modules/browse/hooks/use-join';
import { filterServers, ServerView, serverViews, sourceOf } from '@/modules/browse/utils/servers';
import { useModsProgress } from '@/modules/game/hooks/use-mods-progress';
import Search from '@/shared/components/Search';
import TitleSlot from '@/shared/components/TitleSlot';
import Tool from '@/shared/components/Tool';
import { ServerRow } from '@sixm/contracts/browse/domain';
import { browseRoutes } from '@sixm/contracts/browse/routes';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { RefreshCw, TriangleAlert } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';

const REFRESH_MS = 15_000;

const EMPTY_TEXT: Partial<Record<ServerView, string>> = {
    [ServerView.All]: 'No servers listed right now. Host one, or connect by address.',
    [ServerView.Lan]: 'No servers on your local network. Host one from Host a server.',
    [ServerView.Saved]: 'Nothing saved yet. Star a server or connect by address and it shows up here.'
};

const ServerBrowser = () => {
    const [view, setView] = useState<ServerView>(ServerView.All);
    const browse = useQuery(browseRoutes.list, { query: { source: sourceOf(view) } }, { pollMs: REFRESH_MS });
    const join = useJoin();
    const progress = useModsProgress(join.joining?.address ?? null);
    const [search, setSearch] = useState('');
    const [focus, setFocus] = useState(-1);
    const [openAddress, setOpenAddress] = useState<string | null>(null);
    const [asking, setAsking] = useState<JoinTarget | null>(null);
    const searchRef = useRef<HTMLInputElement>(null);

    const all = browse.data?.servers ?? [];
    const servers = filterServers(all, view, search);
    const opened = servers.find((server) => server.address === openAddress) ?? null;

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

    const emptyText = browse.data === null ? 'Looking for servers…' : all.length === 0 ? EMPTY_TEXT[view] ?? 'No server matches.' : 'No server matches.';

    return (
        <div className='flex min-h-0 flex-1'>
            <TitleSlot>
                <Search value={search} label='Search servers' inputRef={searchRef} onChange={(value) => { setSearch(value); setFocus(-1); }} />
                <ViewSelect value={view} options={serverViews} onChange={(next) => { setView(next); setFocus(-1); setOpenAddress(null); }} />
                <Tool icon={RefreshCw} hint='Refresh (R)' isDisabled={browse.fetching} iconClass={browse.fetching ? 'animate-spin' : ''} onPress={browse.reload} />
                <DirectJoin onJoin={start} />
            </TitleSlot>
            <section aria-label='Servers' className='flex min-w-0 flex-1 flex-col'>
                {(browse.data?.problems ?? []).map((problem) => (
                    <div key={problem} role='alert' className='flex h-8 shrink-0 items-center gap-2 px-5 text-[12.5px] text-ping-fair'>
                        <TriangleAlert className='size-3.5 shrink-0' aria-hidden='true' />
                        <span className='truncate'>{problem}</span>
                    </div>
                ))}
                <ServerList
                    servers={servers}
                    focus={focus}
                    openAddress={openAddress}
                    emptyText={emptyText}
                    onFocus={setFocus}
                    onOpen={open}
                    onJoin={start}
                />
            </section>
            {opened === null ? null : <ServerDetails key={opened.address} server={opened} joining={join.loading} onJoin={() => start(opened)} onClose={() => setOpenAddress(null)} />}
            {join.pending === null ? null : (
                <ModsDialog
                    address={join.pending.target.address}
                    serverName={join.pending.target.name}
                    isJoining={join.loading}
                    progress={progress}
                    onAccept={join.accept}
                    onCancel={join.dismiss}
                />
            )}
            {join.joining === null || join.pending !== null || progress === null ? null : <JoinProgress serverName={join.joining.name} progress={progress} />}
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
