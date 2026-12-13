import ServerBrowser from '@/modules/browse/components/ServerBrowser';
import { BrowseSource } from '@vodka-mp/contracts/browse/domain';

const LanPage = () => <ServerBrowser source={BrowseSource.Lan} />;

export default LanPage;
