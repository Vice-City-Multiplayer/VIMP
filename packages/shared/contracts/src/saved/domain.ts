import { ServerAddress } from '../listing/domain';

export interface SavedServer{
    id: string;
    address: string;
    favorite: boolean;
    joinedAt: string | null;
}

export interface FavoriteInput{
    address: ServerAddress;
    favorite: boolean;
}
