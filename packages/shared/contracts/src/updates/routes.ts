import { get } from '@pollium/readable-contracts/routing';
import { Update } from './domain';

export const updateRoutes = {
    read: get<Update>('/api/updates')
};
