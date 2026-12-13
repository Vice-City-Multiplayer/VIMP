import { LucideIcon } from 'lucide-react';

interface CrumbProps{
    icon: LucideIcon;
    label: string;
    count?: string;
}

const Crumb = ({ icon: Icon, label, count = '' }: CrumbProps) => (
    <h1 className='flex shrink-0 items-center gap-2 text-[13px] font-medium text-foreground'>
        <Icon className='size-4 shrink-0 text-muted' aria-hidden='true' />
        <span className='truncate'>{label}</span>
        {count === '' ? null : <span className='font-normal text-faint'>{count}</span>}
    </h1>
);

export default Crumb;
