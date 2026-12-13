import Sidebar from '@/app/components/Sidebar';
import { useGoKeys } from '@/app/hooks/use-go-keys';
import { Outlet } from 'react-router-dom';

const AppFrame = () => {
    useGoKeys();

    return (
        <div className='flex h-dvh overflow-hidden bg-side text-foreground'>
            <Sidebar />
            <div className='flex min-w-0 flex-1 flex-col py-2 pe-2'>
                <main className='relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-panel'>
                    <Outlet />
                </main>
            </div>
        </div>
    );
};

export default AppFrame;
