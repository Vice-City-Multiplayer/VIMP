import Keys from '@/shared/components/Keys';
import { Search as SearchIcon } from 'lucide-react';
import { RefObject } from 'react';

interface SearchProps{
    value: string;
    label: string;
    inputRef: RefObject<HTMLInputElement | null>;
    onChange: (value: string) => void;
}

const Search = ({ value, label, inputRef, onChange }: SearchProps) => (
    <label className='flex h-7 w-52 items-center gap-2 rounded-md border border-line px-2 text-muted focus-within:border-foreground/25'>
        <SearchIcon className='size-3.5 shrink-0' aria-hidden='true' />
        <input
            ref={inputRef}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-label={label}
            placeholder={label}
            className='min-w-0 flex-1 bg-transparent text-[12.5px] text-foreground outline-none placeholder:text-faint'
        />
        <Keys keys={['/']} />
    </label>
);

export default Search;
