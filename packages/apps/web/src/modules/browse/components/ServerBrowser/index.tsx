import DirectJoin from '@/modules/browse/components/DirectJoin';
import PasswordDialog from '@/modules/browse/components/PasswordDialog';
import ServerDetails from '@/modules/browse/components/ServerDetails';
import ServerTable from '@/modules/browse/components/ServerTable';
import { JoinTarget, useJoin } from '@/modules/browse/hooks/use-join';
import { BrowseSource } from '@vodka-mp/contracts/browse/domain';
import { browseRoutes } from '@vodka-mp/contracts/browse/routes';
import { AlertContent, AlertDescription, AlertRoot, Button, Input, Label, SearchFieldRoot, Spinner } from '@heroui/react';
import { useQuery } from '@pollium/readable-react/query/useQuery';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';

const EMPTY_TEXT: Record<BrowseSource, string> = {
    [BrowseSource.Internet]: 'No servers listed. Add a master list in Settings, or connect by IP.',
    [BrowseSource.Lan]: 'No servers on your local network. Host one from "Host a server".',
    [BrowseSource.Saved]: 'Nothing saved yet. Star a server or connect by IP and it shows up here.'
};

interface ServerBrowserProps{
    source: BrowseSource;
}

const ServerBrowser = ({ source }: ServerBrowserProps) => {
    const browse = useQuery(browseRoutes.list, { query: { source } });
    const join = useJoin();
    const [search, setSearch] = useState('');
    const [selected, setSelected] = useState<string | null>(null);
    const [asking, setAsking] = useState<JoinTarget | null>(null);

    const needle = search.trim().toLowerCase();
    const servers = (browse.data?.servers ?? []).filter((server) => needle === ''
        || server.name.toLowerCase().includes(needle)
        || server.address.includes(needle)
        || server.desc.toLowerCase().includes(needle));
    const chosen = servers.find((server) => server.address === selected) ?? null;

    const start = (target: JoinTarget) => {
        if(target.locked) return setAsking(target);
        void join.run(target, null);
    };

    return (
        <section aria-label='Server list' className='flex h-full flex-col gap-3'>
            <div className='flex flex-wrap items-end gap-2'>
                <SearchFieldRoot value={search} onChange={setSearch} className='w-64'>
                    <Label className='sr-only'>Search servers</Label>
                    <Input placeholder='Search servers…' />
                </SearchFieldRoot>
                <Button variant='ghost' isDisabled={browse.fetching} onPress={browse.reload}>
                    {browse.fetching ? <Spinner size='sm' /> : <RefreshCw aria-hidden='true' className='size-4' />}
                    Refresh
                </Button>
                <div className='ml-auto'>
                    <DirectJoin onJoin={start} />
                </div>
            </div>
            {(browse.data?.problems ?? []).length > 0 && (
                <AlertRoot status='warning'>
                    <AlertContent>
                        <AlertDescription>{browse.data?.problems.join(' · ')}</AlertDescription>
                    </AlertContent>
                </AlertRoot>
            )}
            <ServerTable
                servers={servers}
                selected={selected}
                emptyText={browse.data === null ? 'Looking for servers…' : EMPTY_TEXT[source]}
                onSelect={setSelected}
                onJoin={start}
            />
            {chosen !== null && <ServerDetails server={chosen} joining={join.loading} onJoin={() => start(chosen)} />}
            {asking !== null && (
                <PasswordDialog
                    serverName={asking.name}
                    onCancel={() => setAsking(null)}
                    onJoin={(password) => {
                        setAsking(null);
                        void join.run(asking, password);
                    }}
                />
            )}
        </section>
    );
};

export default ServerBrowser;
