import { TitleSlotContext } from '@/shared/components/TitleSlot/context';
import { ReactNode, use } from 'react';
import { createPortal } from 'react-dom';

const TitleSlot = ({ children }: { children: ReactNode }) => {
    const slot = use(TitleSlotContext);
    return slot === null ? null : createPortal(children, slot);
};

export default TitleSlot;
