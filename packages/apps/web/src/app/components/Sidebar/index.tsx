import { Place, PlaceGroup } from '@/app/contracts';
import { hostPlaces, playPlaces, settingsPlace } from '@/app/places';
import GameStatus from '@/modules/game/components/GameStatus';
import NicknameField from '@/modules/profile/components/NicknameField';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { NavLink } from 'react-router-dom';

const Entry = ({ place }: { place: Place }) => (
    <NavLink
        to={place.to}
        end
        title={`G then ${place.key}`}
        className={({ isActive }) => `group flex h-7 items-center gap-2 rounded-md px-2 text-[13px] transition-colors ${isActive ? 'bg-pressed font-medium text-foreground' : 'text-foreground/80 hover:bg-hover'}`}
    >
        {({ isActive }) => (
            <>
                <place.icon className={`size-4 shrink-0 ${isActive ? 'text-foreground' : 'text-muted'}`} aria-hidden='true' />
                <span className='truncate'>{place.label}</span>
            </>
        )}
    </NavLink>
);

const Group = ({ group }: { group: PlaceGroup }) => {
    const [isOpen, setOpen] = useState(true);

    return (
        <div className='flex flex-col gap-px'>
            <button type='button' aria-expanded={isOpen} onClick={() => setOpen(!isOpen)} className='flex h-7 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-muted hover:bg-hover'>
                {group.title}
                <ChevronDown className={`size-3 transition-transform ${isOpen ? '' : '-rotate-90'}`} aria-hidden='true' />
            </button>
            {isOpen ? group.places.map((place) => <Entry key={place.to} place={place} />) : null}
        </div>
    );
};

const Sidebar = () => (
    <aside className='flex w-[236px] shrink-0 flex-col gap-4 px-2 pb-2 pt-2'>
        <div className='flex h-8 items-center gap-2 px-1.5'>
            <span aria-hidden='true' className='grid size-5 place-items-center rounded-[5px] bg-foreground text-[11px] font-semibold text-panel'>6</span>
            <span className='text-[13px] font-medium'>SixM</span>
            <span className='text-[12px] text-faint'>for VODKA</span>
        </div>

        <nav aria-label='SixM' className='flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto'>
            <Group group={playPlaces} />
            <Group group={hostPlaces} />
            <div className='mt-auto flex flex-col gap-px'>
                <Entry place={settingsPlace} />
            </div>
        </nav>

        <div className='flex flex-col gap-1 border-t border-line pt-2'>
            <GameStatus />
            <NicknameField />
        </div>
    </aside>
);

export default Sidebar;
