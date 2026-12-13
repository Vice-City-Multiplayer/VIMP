import { Place, PlaceGroup } from '@/app/contracts';
import { Globe, Server, Settings, Star, Wifi } from 'lucide-react';

export const playPlaces: PlaceGroup = {
    title: 'Play',
    places: [
        { to: '/', label: 'Internet', icon: Globe, key: 'I' },
        { to: '/lan', label: 'Local network', icon: Wifi, key: 'L' },
        { to: '/saved', label: 'Saved', icon: Star, key: 'S' }
    ]
};

export const hostPlaces: PlaceGroup = {
    title: 'Server',
    places: [
        { to: '/host', label: 'Host a server', icon: Server, key: 'H' }
    ]
};

export const settingsPlace: Place = { to: '/settings', label: 'Settings', icon: Settings, key: ',' };

export const everyPlace: Place[] = [...playPlaces.places, ...hostPlaces.places, settingsPlace];
