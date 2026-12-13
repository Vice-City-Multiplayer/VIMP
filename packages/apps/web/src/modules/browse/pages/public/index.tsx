import ServerBrowser from '@/modules/browse/components/ServerBrowser';
import { BrowseSource } from '@vodka-mp/contracts/browse/domain';

const InternetPage = () => <ServerBrowser source={BrowseSource.Internet} />;

export default InternetPage;
