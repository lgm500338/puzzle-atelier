import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { isNativeApp } from './utils/native';

if ('caches' in window) {
  caches
    .keys()
    .then((keys) =>
      Promise.all(
        keys
          .filter((key) => key === 'puzzle-atelier-v1')
          .map((key) => caches.delete(key))
      )
    )
    .catch(() => {});
}

// 아이폰 앱 안에서는 서비스워커가 필요 없어요 (파일이 앱 안에 들어 있음)
if ('serviceWorker' in navigator && !isNativeApp()) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
      })
      .catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(<App />);
