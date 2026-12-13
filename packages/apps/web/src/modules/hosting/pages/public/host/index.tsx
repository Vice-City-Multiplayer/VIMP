import { hostPlaces } from '@/app/places';
import HostForm from '@/modules/hosting/components/HostForm';
import HostLog from '@/modules/hosting/components/HostLog';
import Page from '@/shared/components/Page';
import { hostingRoutes } from '@sixm/contracts/hosting/routes';
import { Spinner } from '@heroui/react';
import { useQuery } from '@pollium/readable-react/query/useQuery';

const POLL_MS = 2000;

const HostPage = () => {
    const hosting = useQuery(hostingRoutes.read, {}, { pollMs: POLL_MS });
    const place = hostPlaces.places[0];
    const running = hosting.data?.running ?? false;

    return (
        <Page
            icon={place.icon}
            label={place.label}
            title='Host a server'
            note='Your PC becomes the server. Friends on your network find it under Local network. To play over the internet, forward the UDP port on your router and turn on Announce.'
            actions={(
                <span className='flex items-center gap-2 px-2 text-[12.5px] text-muted'>
                    <span aria-hidden='true' className={`size-2 rounded-full ${running ? 'bg-success' : 'border border-faint'}`} />
                    {running ? 'Running' : 'Stopped'}
                </span>
            )}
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
