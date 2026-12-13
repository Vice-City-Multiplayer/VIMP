export const RELEASES_REPOSITORY = 'rodyherrera/SixM';

export interface Update{
    current: string;
    latest: string | null;
    available: boolean;
    url: string | null;
}
