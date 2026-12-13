import { Place } from '@/app/contracts';
import { Globe, Server, Settings } from 'lucide-react';

export const serversPlace: Place = { to: '/', label: 'Servers', icon: Globe, key: 'S' };

export const hostPlace: Place = { to: '/host', label: 'Host a server', icon: Server, key: 'H' };

export const settingsPlace: Place = { to: '/settings', label: 'Settings', icon: Settings, key: ',' };

export const everyPlace: Place[] = [serversPlace, hostPlace, settingsPlace];
