import ScrollArea from '@/shared/components/ScrollArea';
import { ReactNode } from 'react';

interface PageProps{
    note?: string;
    actions?: ReactNode;
    children: ReactNode;
}

const Page = ({ note = '', actions = null, children }: PageProps) => (
    <ScrollArea className='min-h-0 flex-1'>
        <div className='mx-auto flex w-full max-w-[40rem] flex-col gap-6 px-6 pb-16 pt-6'>
            {note === '' && actions === null ? null : (
                <div className='flex items-start gap-4'>
                    <p className='min-w-0 flex-1 text-[13px] text-muted'>{note}</p>
                    {actions}
                </div>
            )}
            {children}
        </div>
    </ScrollArea>
);

export default Page;
