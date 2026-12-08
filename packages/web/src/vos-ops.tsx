import { createRoot } from 'react-dom/client';
import { VosOpsSection, vosOpsEn, vosOpsZh } from '../../../ictrek.app/frontend/VosOpsSection';
import '@openchamber/ui/index.css';

const container = document.getElementById('vos-ops');
if (container) {
  const root = createRoot(container);
  const render = () => {
    const language = window.__OPENCHAMBER_HOST_LANGUAGE__?.startsWith('zh') ? 'zh' : 'en';
    document.documentElement.lang = language;
    const messages = language === 'zh' ? vosOpsZh : vosOpsEn;
    root.render(<VosOpsSection t={(key) => messages[key]} />);
  };
  void window.openchamberVosReady?.then(() => {
    render();
    window.addEventListener('openchamber:vos-locale', render);
  }, () => {
    container.textContent = 'Open OpenChamber from VOS / 请从 VOS 打开 OpenChamber';
  });
}
