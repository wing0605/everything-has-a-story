import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {installBasePathFetchInterceptor} from './utils/assetUrl';

installBasePathFetchInterceptor();

createRoot(document.getElementById('root')!).render(<App />);
