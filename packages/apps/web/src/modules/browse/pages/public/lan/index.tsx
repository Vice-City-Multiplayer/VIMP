import ServerBrowser from '@/modules/browse/components/ServerBrowser';
import { BrowseSource } from '@sixm/contracts/browse/domain';

const LanPage = () => <ServerBrowser source={BrowseSource.Lan} />;

export default LanPage;
