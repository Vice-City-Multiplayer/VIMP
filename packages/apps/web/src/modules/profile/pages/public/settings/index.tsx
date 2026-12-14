import InstallChecks from '@/modules/profile/components/InstallChecks';
import NicknameField from '@/modules/profile/components/NicknameField';
import SettingsForm from '@/modules/profile/components/SettingsForm';
import Page from '@/shared/components/Page';
import { profileRoutes } from '@vimp/contracts/profile/routes';
import { Spinner } from '@heroui/react';
import { useQuery } from '@pollium/readable-react/query/useQuery';

const SettingsPage = () => {
    const profile = useQuery(profileRoutes.read);

    return (
        <Page>
            <NicknameField />
            {profile.data === null ? <Spinner size='sm' /> : <SettingsForm profile={profile.data} />}
            <InstallChecks />
        </Page>
    );
};

export default SettingsPage;
