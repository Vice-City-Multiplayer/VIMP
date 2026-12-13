import { DropdownItem, DropdownMenu, DropdownPopover, DropdownRoot, DropdownTrigger } from '@heroui/react';
import { Check, ChevronDown } from 'lucide-react';

interface ViewSelectProps<T extends string>{
    value: T;
    options: { id: T; label: string; count: number }[];
    onChange: (value: T) => void;
}

const ViewSelect = <T extends string>({ value, options, onChange }: ViewSelectProps<T>) => {
    const current = options.find((option) => option.id === value) ?? options[0];

    return (
        <DropdownRoot>
            <DropdownTrigger aria-label='Filter servers' className='flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-foreground transition-colors hover:bg-hover'>
                {current.label}
                <span className='text-faint'>{current.count}</span>
                <ChevronDown className='size-3 text-muted' aria-hidden='true' />
            </DropdownTrigger>
            <DropdownPopover placement='bottom start' className='min-w-44 rounded-lg border border-line bg-raised p-1 shadow-xl'>
                <DropdownMenu aria-label='Filter servers' onAction={(picked) => onChange(String(picked) as T)}>
                    {options.map((option) => (
                        <DropdownItem key={option.id} id={option.id} textValue={option.label} className='flex h-8 items-center gap-2 rounded-md px-2 text-[13px]'>
                            {option.label}
                            <span className='text-faint'>{option.count}</span>
                            {option.id === value ? <Check className='ms-auto size-3.5' aria-hidden='true' /> : <span className='ms-auto size-3.5' />}
                        </DropdownItem>
                    ))}
                </DropdownMenu>
            </DropdownPopover>
        </DropdownRoot>
    );
};

export default ViewSelect;
