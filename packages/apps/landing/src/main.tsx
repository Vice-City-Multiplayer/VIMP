import '@/assets/styles/index.css';
import Landing from '@/components/Landing';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

const root = document.getElementById('root');
if(root === null) throw new Error('The page has no #root element.');

createRoot(root).render(
    <StrictMode>
        <Landing />
    </StrictMode>
);
