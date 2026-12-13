import { get, post } from '@pollium/readable-contracts/routing';
import { Update, UpdateInstall } from './domain';

export const updateRoutes = {
    read: get<Update>('/api/updates'),
    install: post<never, UpdateInstall>('/api/updates/install')
};
