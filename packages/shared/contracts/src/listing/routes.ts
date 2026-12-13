import { get, post } from '@pollium/readable-contracts/routing';
import { AnnounceInput, Announced, Listing } from './domain';

export const listingRoutes = {
    list: get<Listing[]>('/listings'),
    announce: post<AnnounceInput, Announced>('/listings')
};
