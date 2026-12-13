import { settingsPlace } from '@/app/places';
import InstallChecks from '@/modules/profile/components/InstallChecks';
import SettingsForm from '@/modules/profile/components/SettingsForm';
import Page from '@/shared/components/Page';
import { profileRoutes } from '@sixm/contracts/profile/routes';
import { Spinner } from '@heroui/react';
import { useQuery } from '@pollium/readable-react/query/useQuery';

const SettingsPage = () => {
    const profile = useQuery(profileRoutes.read);

    return (
        <Page icon={settingsPlace.icon} label={settingsPlace.label} title='Settings' note='Where VODKA lives, which master lists to read, and how other players look in game.'>
            {profile.data === null ? <Spinner size='sm' /> : <SettingsForm profile={profile.data} />}
            <InstallChecks />
        </Page>
    );
};

export default SettingsPage;
