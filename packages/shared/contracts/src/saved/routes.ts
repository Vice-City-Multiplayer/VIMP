import { put } from '@pollium/readable-contracts/routing';
import { FavoriteInput, SavedServer } from './domain';

export const savedRoutes = {
    favorite: put<FavoriteInput, SavedServer>('/api/saved')
};
