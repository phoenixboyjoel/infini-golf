import {createRoot} from 'react-dom/client';
import PortalApp from './PortalApp';
import './portal.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-700.css';

// Deliberately independent from the website's router, API and service worker.
createRoot(document.getElementById('root')!).render(<PortalApp/>);
