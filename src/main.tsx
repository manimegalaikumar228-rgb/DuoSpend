import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { initFirebase } from './lib/firebase.ts';
import './index.css';

const rootEl = document.getElementById('root')!;

initFirebase()
  .then(() => {
    createRoot(rootEl).render(<App />);
  })
  .catch((err) => {
    const message = err instanceof Error ? err.message : 'Unable to initialize DuoSpend.';
    createRoot(rootEl).render(
      <div className="min-h-screen bg-[#F7EAE8] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#DEE6EE] p-8 shadow-sm space-y-3">
          <h1 className="text-xl font-bold text-[#1B2836]">Connection unavailable</h1>
          <p className="text-sm text-[#495E73]">{message}</p>
        </div>
      </div>
    );
  });
