import { get, patch } from '@pollium/readable-contracts/routing';
import { Profile, ProfileUpdate } from './domain';

export const profileRoutes = {
    read: get<Profile>('/api/profile'),
    update: patch<ProfileUpdate, Profile>('/api/profile')
};
