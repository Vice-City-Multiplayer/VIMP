import InstallChecks from '@/modules/profile/components/InstallChecks';
import SettingsForm from '@/modules/profile/components/SettingsForm';
import { profileRoutes } from '@vodka-mp/contracts/profile/routes';
import { Spinner } from '@heroui/react';
import { useQuery } from '@pollium/readable-react/query/useQuery';

const SettingsPage = () => {
    const profile = useQuery(profileRoutes.read);

    return (
        <section aria-labelledby='settings-title' className='flex max-w-2xl flex-col gap-4'>
            <h1 id='settings-title' className='text-xl font-bold'>Settings</h1>
            {profile.data === null ? <Spinner /> : <SettingsForm profile={profile.data} />}
            <InstallChecks />
        </section>
    );
};

export default SettingsPage;
