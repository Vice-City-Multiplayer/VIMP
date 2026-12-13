import ServerBrowser from '@/modules/browse/components/ServerBrowser';
import { BrowseSource } from '@sixm/contracts/browse/domain';

const InternetPage = () => <ServerBrowser source={BrowseSource.Internet} />;

export default InternetPage;
