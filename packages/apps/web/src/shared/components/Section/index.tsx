import { ReactNode } from 'react';

interface SectionProps{
    title: string;
    note?: string;
    children: ReactNode;
}

const Section = ({ title, note = '', children }: SectionProps) => (
    <section className='flex flex-col gap-2'>
        <div className='flex flex-col gap-0.5 px-3.5'>
            <h2 className='text-[13px] font-semibold text-foreground'>{title}</h2>
            {note === '' ? null : <p className='text-[12px] text-faint'>{note}</p>}
        </div>
        <div className='overflow-hidden rounded-xl bg-group'>{children}</div>
    </section>
);

export default Section;
