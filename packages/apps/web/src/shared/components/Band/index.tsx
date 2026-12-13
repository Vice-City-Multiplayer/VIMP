import { ReactNode } from 'react';

const Band = ({ children }: { children: ReactNode }) => (
    <div className='flex h-9 shrink-0 items-center gap-2 border-b border-line bg-band px-4 text-[12.5px] text-muted'>{children}</div>
);

export default Band;
