import HostForm from '@/modules/hosting/components/HostForm';
import HostLog from '@/modules/hosting/components/HostLog';
import { hostingRoutes } from '@vodka-mp/contracts/hosting/routes';
import { Spinner } from '@heroui/react';
import { useQuery } from '@pollium/readable-react/query/useQuery';

const POLL_MS = 2000;

const HostPage = () => {
    const hosting = useQuery(hostingRoutes.read, {}, { pollMs: POLL_MS });

    return (
        <section aria-labelledby='host-title' className='flex max-w-3xl flex-col gap-4'>
            <div>
                <h1 id='host-title' className='text-xl font-bold'>Host a server</h1>
                <p className='text-muted'>
                    Your PC becomes the server. Friends on your network find it under Local network. To play over the
                    internet, forward the UDP port on your router and turn on Announce to show up in the master lists.
                </p>
            </div>
            {hosting.data === null
                ? <Spinner />
                : (
                    <>
                        <HostForm key={hosting.data.running ? 'running' : 'stopped'} hosting={hosting.data} />
                        <HostLog hosting={hosting.data} />
                    </>
                )}
        </section>
    );
};

export default HostPage;
