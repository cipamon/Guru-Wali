import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  const win = window as Window & { gm_authFailure?: () => void };
  const prevAuthFailure = win.gm_authFailure;
  win.gm_authFailure = () => {
    window.dispatchEvent(
      new CustomEvent('gmp-quota-exceeded', { detail: { reason: 'gm_authFailure' } })
    );
    if (typeof prevAuthFailure === 'function') {
      prevAuthFailure();
    }
  };

  const origConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    origConsoleError(...args);
    const joined = args.map((a) => String(a ?? '')).join(' ');
    if (
      joined.includes('OverQuotaMapError') ||
      joined.includes('QuotaExceededError') ||
      joined.includes('OVER_QUERY_LIMIT')
    ) {
      window.dispatchEvent(
        new CustomEvent('gmp-quota-exceeded', { detail: { reason: joined } })
      );
    }
  };
}

createRoot(document.getElementById('root')!).render(<App />);

