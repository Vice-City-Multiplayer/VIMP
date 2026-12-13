import { Search as SearchIcon } from 'lucide-react';
import { RefObject } from 'react';

interface SearchProps{
    value: string;
    label: string;
    inputRef: RefObject<HTMLInputElement | null>;
    onChange: (value: string) => void;
}

const Search = ({ value, label, inputRef, onChange }: SearchProps) => (
    <label className='app-no-drag relative flex h-7 min-w-0 flex-1 items-center rounded-[7px] bg-fill text-muted transition-colors focus-within:bg-pressed'>
        <SearchIcon aria-hidden='true' className='pointer-events-none absolute left-2.5 size-3.5' />
        <input
            ref={inputRef}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-label={label}
            placeholder={label}
            className='h-full w-full bg-transparent ps-8 pe-2.5 text-[13px] text-foreground outline-none placeholder:text-faint'
        />
    </label>
);

export default Search;
