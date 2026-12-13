import { Search as SearchIcon } from 'lucide-react';
import { RefObject } from 'react';

interface SearchProps{
    value: string;
    label: string;
    inputRef: RefObject<HTMLInputElement | null>;
    onChange: (value: string) => void;
}

const Search = ({ value, label, inputRef, onChange }: SearchProps) => (
    <label className='group relative flex h-7 w-full max-w-[26rem] items-center rounded-lg bg-white/[0.05] text-muted transition-colors focus-within:bg-white/[0.08]'>
        <input
            ref={inputRef}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            aria-label={label}
            placeholder={label}
            className='peer h-full w-full bg-transparent px-8 text-center text-[12.5px] text-foreground outline-none placeholder:text-faint focus:text-left'
        />
        <SearchIcon aria-hidden='true' className='pointer-events-none absolute left-2.5 size-3.5' />
    </label>
);

export default Search;
