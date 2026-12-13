import { get } from '@pollium/readable-contracts/routing';
import { Browse, BrowseQuery } from './domain';

export const browseRoutes = {
    list: get<Browse, BrowseQuery>('/api/browse')
};
