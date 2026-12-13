import { del, get, post } from '@pollium/readable-contracts/routing';
import { Hosting, HostSettings } from './domain';

export const hostingRoutes = {
    read: get<Hosting>('/api/hosting'),
    start: post<HostSettings, Hosting>('/api/hosting'),
    stop: del<Hosting>('/api/hosting')
};
