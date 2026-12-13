import { createContext, ReactNode, use } from 'react';
import { createPortal } from 'react-dom';

export const TitleSlotContext = createContext<HTMLElement | null>(null);

const TitleSlot = ({ children }: { children: ReactNode }) => {
    const slot = use(TitleSlotContext);
    return slot === null ? null : createPortal(children, slot);
};

export default TitleSlot;
