import { everyPlace } from '@/app/places';
import { useEffect, useEffectEvent, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

const CHORD_MS = 1200;

export const isTyping = (target: EventTarget | null) =>
    target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);

export const useGoKeys = () => {
    const navigate = useNavigate();
    const chord = useRef(0);

    const onKey = useEffectEvent((event: KeyboardEvent) => {
        if(isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
        const key = event.key.toLowerCase();
        if(Date.now() - chord.current < CHORD_MS){
            chord.current = 0;
            const place = everyPlace.find((entry) => entry.key.toLowerCase() === key);
            if(place !== undefined) void navigate(place.to);
            return;
        }
        if(key === 'g') chord.current = Date.now();
    });

    useEffect(() => {
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
};
