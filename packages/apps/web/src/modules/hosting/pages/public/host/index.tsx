import HostForm from '@/modules/hosting/components/HostForm';
import HostLog from '@/modules/hosting/components/HostLog';
import Page from '@/shared/components/Page';
import { hostingRoutes } from '@vimp/contracts/hosting/routes';
import { Spinner } from '@heroui/react';
import { useQuery } from '@pollium/readable-react/query/useQuery';

const POLL_MS = 2000;

const HostPage = () => {
    const hosting = useQuery(hostingRoutes.read, {}, { pollMs: POLL_MS });
    const running = hosting.data?.running ?? false;

    return (
        <Page
            note='Your PC becomes the server. Friends on your network find it under Local network. To play over the internet, forward the UDP port on your router and turn on Announce.'
            actions={<span className='shrink-0 text-[12.5px] text-muted'>{running ? 'Running' : 'Stopped'}</span>}
        >
            {hosting.data === null
                ? <Spinner size='sm' />
                : (
                    <>
                        <HostForm key={hosting.data.running ? 'running' : 'stopped'} hosting={hosting.data} />
                        <HostLog hosting={hosting.data} />
                    </>
                )}
        </Page>
    );
};

export default HostPage;
