import ServerBrowser from '@/modules/browse/components/ServerBrowser';
import { BrowseSource } from '@sixm/contracts/browse/domain';

const SavedPage = () => <ServerBrowser source={BrowseSource.Saved} />;

export default SavedPage;
