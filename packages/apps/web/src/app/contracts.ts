import { LucideIcon } from 'lucide-react';

export interface Place{
    to: string;
    label: string;
    icon: LucideIcon;
    key: string;
}

export interface PlaceGroup{
    title: string;
    places: Place[];
}
