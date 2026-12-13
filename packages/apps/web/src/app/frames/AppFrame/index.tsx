import TitleBar from '@/app/components/TitleBar';
import { useGoKeys } from '@/app/hooks/use-go-keys';
import GameStatus from '@/modules/game/components/GameStatus';
import UpdateBanner from '@/modules/updates/components/UpdateBanner';
import { TitleSlotContext } from '@/shared/components/TitleSlot/context';
import { desktopBridge } from '@/shared/desktop/bridge';
import { useState } from 'react';
import { Outlet } from 'react-router-dom';

const AppFrame = () => {
    const [slot, setSlot] = useState<HTMLElement | null>(null);
    useGoKeys();

    return (
        <div className='flex h-dvh flex-col overflow-hidden bg-canvas text-foreground'>
            <TitleBar bridge={desktopBridge} onSlot={setSlot} />
            <UpdateBanner />
            <TitleSlotContext value={slot}>
                <main className='relative flex min-h-0 flex-1 flex-col overflow-hidden'>
                    <Outlet />
                </main>
            </TitleSlotContext>
            <GameStatus />
        </div>
    );
};

export default AppFrame;
