import Sidebar from '@/app/components/Sidebar';
import TitleBar from '@/app/components/TitleBar';
import { useGoKeys } from '@/app/hooks/use-go-keys';
import UpdateBanner from '@/modules/updates/components/UpdateBanner';
import { desktopBridge } from '@/shared/desktop/bridge';
import { Outlet } from 'react-router-dom';

const AppFrame = () => {
    useGoKeys();

    return (
        <div className='flex h-dvh flex-col overflow-hidden bg-side text-foreground'>
            {desktopBridge === null ? null : <TitleBar bridge={desktopBridge} />}
            <div className='flex min-h-0 flex-1'>
                <Sidebar isUnderTitleBar={desktopBridge !== null} />
                <div className={`flex min-w-0 flex-1 flex-col pb-2 pe-2 ${desktopBridge === null ? 'pt-2' : ''}`}>
                    <main className='relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-panel'>
                        <UpdateBanner />
                        <Outlet />
                    </main>
                </div>
            </div>
        </div>
    );
};

export default AppFrame;
