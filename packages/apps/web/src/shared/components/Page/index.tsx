import Bar from '@/shared/components/Bar';
import Crumb from '@/shared/components/Crumb';
import { LucideIcon } from 'lucide-react';
import { ReactNode } from 'react';

interface PageProps{
    icon: LucideIcon;
    label: string;
    title: string;
    note: string;
    actions?: ReactNode;
    children: ReactNode;
}

const Page = ({ icon, label, title, note, actions = null, children }: PageProps) => (
    <div className='flex min-h-0 flex-1 flex-col'>
        <Bar actions={actions}>
            <Crumb icon={icon} label={label} />
        </Bar>
        <div className='min-h-0 flex-1 overflow-y-auto'>
            <div className='mx-auto flex w-full max-w-[44rem] flex-col gap-8 px-6 pb-16 pt-10'>
                <div className='flex flex-col gap-1'>
                    <h2 className='text-[20px] font-semibold tracking-[-0.01em] text-foreground'>{title}</h2>
                    <p className='text-[13px] text-muted'>{note}</p>
                </div>
                {children}
            </div>
        </div>
    </div>
);

export default Page;
