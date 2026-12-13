import '@/assets/styles/index.css';
import AppFrame from '@/app/frames/AppFrame';
import { appCopy } from '@/shared/copy/app-copy';
import { followSystemScheme } from '@/shared/theme/scheme';
import { Toast } from '@heroui/react';
import { mount } from '@pollium/readable-react/app/mount';

followSystemScheme();

mount({
    name: 'sixm',
    apiUrl: window.location.origin,
    pages: import.meta.glob('/src/modules/*/pages/**/index.tsx'),
    frame: AppFrame,
    copy: appCopy,
    wrap: (app) => (
        <>
            {app}
            <Toast.Provider placement='bottom end' />
        </>
    )
});
