import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

declare global {
  interface Window {
    gm_authFailure?: () => void;
    __GMP_QUOTA_EXCEEDED__?: boolean;
  }
}

const dispatchGmpQuotaExceeded = () => {
  window.__GMP_QUOTA_EXCEEDED__ = true;
  window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
};

window.gm_authFailure = () => {
  dispatchGmpQuotaExceeded();
};

const origError = console.error;
console.error = (...args: unknown[]) => {
  origError.apply(console, args);
  const msg = args.map((a) => String(a)).join(' ');
  if (msg.includes('OverQuotaMapError') || msg.includes('QuotaExceededError')) {
    dispatchGmpQuotaExceeded();
  }
};

createRoot(document.getElementById('root')!).render(<App />);

