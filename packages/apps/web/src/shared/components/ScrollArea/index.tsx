import { ReactNode, UIEvent, useCallback, useLayoutEffect, useRef } from 'react';

const SHADOW = '28px';

interface ScrollAreaProps{
    axis?: 'x' | 'y';
    className?: string;
    label?: string;
    role?: string;
    children: ReactNode;
}

const ScrollArea = ({ axis = 'y', className = '', label, role, children }: ScrollAreaProps) => {
    const ref = useRef<HTMLDivElement>(null);

    const shade = useCallback(() => {
        const element = ref.current;
        if(element === null) return;
        const position = axis === 'x' ? element.scrollLeft : element.scrollTop;
        const max = axis === 'x' ? element.scrollWidth - element.clientWidth : element.scrollHeight - element.clientHeight;
        element.style.setProperty('--shadow-start', position > 1 ? SHADOW : '0px');
        element.style.setProperty('--shadow-end', position < max - 1 ? SHADOW : '0px');
    }, [axis]);

    useLayoutEffect(shade);

    useLayoutEffect(() => {
        const element = ref.current;
        if(element === null) return;
        const observer = new ResizeObserver(shade);
        observer.observe(element);
        for(const child of Array.from(element.children)) observer.observe(child);
        return () => observer.disconnect();
    }, [shade]);

    return (
        <div
            ref={ref}
            role={role}
            aria-label={label}
            onScroll={(event: UIEvent<HTMLDivElement>) => { if(event.target === event.currentTarget) shade(); }}
            className={`${axis === 'x' ? 'scroll-shadow-x overflow-x-auto overflow-y-hidden' : 'scroll-shadow-y overflow-y-auto'} ${className}`}
        >
            {children}
        </div>
    );
};

export default ScrollArea;
