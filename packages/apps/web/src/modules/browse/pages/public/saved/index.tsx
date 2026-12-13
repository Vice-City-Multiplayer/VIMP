import ServerBrowser from '@/modules/browse/components/ServerBrowser';
import { BrowseSource } from '@vodka-mp/contracts/browse/domain';

const SavedPage = () => <ServerBrowser source={BrowseSource.Saved} />;

export default SavedPage;
