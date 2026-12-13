import { ServerView, ServerViewOption } from '@/modules/browse/utils/servers';
import { DropdownItem, DropdownMenu, DropdownPopover, DropdownRoot, DropdownTrigger } from '@heroui/react';
import { Check, ChevronsUpDown } from 'lucide-react';

interface ViewSelectProps{
    value: ServerView;
    options: ServerViewOption[];
    onChange: (value: ServerView) => void;
}

const ViewSelect = ({ value, options, onChange }: ViewSelectProps) => {
    const current = options.find((option) => option.id === value) ?? options[0];

    return (
        <DropdownRoot>
            <DropdownTrigger aria-label='Show servers' className='app-no-drag flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md ps-2.5 pe-2 text-[13px] text-foreground transition-colors hover:bg-hover'>
                {current.label}
                <ChevronsUpDown className='size-3 text-muted' aria-hidden='true' />
            </DropdownTrigger>
            <DropdownPopover placement='bottom end' className='min-w-44 rounded-[10px] bg-raised p-1 shadow-[var(--card-shadow)]'>
                <DropdownMenu aria-label='Show servers' onAction={(picked) => onChange(String(picked) as ServerView)}>
                    {options.map((option) => (
                        <DropdownItem key={option.id} id={option.id} textValue={option.label} className={`flex h-[26px] items-center gap-2 rounded-md px-2 text-[13px] ${option.startsGroup ? 'mt-1.5' : ''}`}>
                            {option.id === value ? <Check className='size-3.5' aria-hidden='true' /> : <span className='size-3.5' />}
                            {option.label}
                        </DropdownItem>
                    ))}
                </DropdownMenu>
            </DropdownPopover>
        </DropdownRoot>
    );
};

export default ViewSelect;
