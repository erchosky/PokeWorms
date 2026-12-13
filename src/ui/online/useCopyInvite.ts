import { useEffect, useRef, useState } from 'react';
import { useOnlineStore } from '../../store/useOnlineStore';

export function useCopyInvite() {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const attempt = useRef(0);

  useEffect(() => () => {
    attempt.current++;
    window.clearTimeout(timer.current);
  }, []);

  const copyText = async (key: string, text: string, label: string) => {
    const id = ++attempt.current;
    window.clearTimeout(timer.current);
    setCopiedKey(null);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      if (id === attempt.current) {
        useOnlineStore.getState().pushToast('error', 'El navegador no ha permitido copiar. Selecciona el código para copiarlo manualmente.');
      }
      return;
    }
    if (id !== attempt.current) return;
    setCopiedKey(key);
    useOnlineStore.getState().pushToast('success', `${label} copiado al portapapeles.`);
    timer.current = window.setTimeout(() => setCopiedKey(null), 1800);
  };
  return { copiedKey, copyText };
}
