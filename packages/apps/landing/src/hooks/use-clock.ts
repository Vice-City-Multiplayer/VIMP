import { useEffect, useState } from 'react';

const TICK_MS = 30_000;

const pad = (value: number) => String(value).padStart(2, '0');

const read = () => {
    const now = new Date();
    return {
        time: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
        date: `${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}`
    };
};

export const useClock = () => {
    const [clock, setClock] = useState(read);

    useEffect(() => {
        const timer = window.setInterval(() => setClock(read()), TICK_MS);
        return () => window.clearInterval(timer);
    }, []);

    return clock;
};
