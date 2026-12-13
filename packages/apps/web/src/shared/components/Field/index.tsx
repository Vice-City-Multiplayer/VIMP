import { ReactNode } from 'react';

interface FieldRowProps{
    label: string;
    note?: string;
    children: ReactNode;
}

export const FieldRow = ({ label, note = '', children }: FieldRowProps) => (
    <div className='grid grid-cols-[minmax(0,1fr)_17rem] items-center gap-6 border-b border-line px-4 py-3 last:border-b-0'>
        <div className='flex min-w-0 flex-col gap-0.5'>
            <span className='text-[13px] text-foreground'>{label}</span>
            {note === '' ? null : <span className='text-[12px] text-muted'>{note}</span>}
        </div>
        <div className='flex min-w-0 justify-end'>{children}</div>
    </div>
);

export const FIELD = 'w-full [&_input]:h-7 [&_input]:text-[12.5px] [&_textarea]:text-[12.5px]';
