import React, { useEffect, useState } from 'react';
import { Button } from '@mantine/core';

type DeferredPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

declare global {
  interface Window { deferredPrompt?: DeferredPrompt | null }
}

export default function InstallPrompt({ compact }: { compact?: boolean }): React.ReactElement | null {
  const [available, setAvailable] = useState<boolean>(!!window.deferredPrompt);

  useEffect(() => {
    const onAvailable = () => setAvailable(!!window.deferredPrompt);
    const onInstalled = () => setAvailable(false);
    // The event may fire before React mounts; index.html stores it on window.
    onAvailable();
    window.addEventListener('pwa-install-available', onAvailable);
    window.addEventListener('pwa-installed', onInstalled);
    return () => {
      window.removeEventListener('pwa-install-available', onAvailable);
      window.removeEventListener('pwa-installed', onInstalled);
    };
  }, []);

  if (!available) return null;

  const install = async () => {
    const evt = window.deferredPrompt;
    if (!evt) return;
    window.deferredPrompt = null;
    setAvailable(false);
    try {
      await evt.prompt();
      await evt.userChoice;
    } catch (e) { /* ignore */ }
  };

  return (
    <Button size={compact ? 'compact-xs' : 'xs'} variant="light" onClick={install} title="Install app">
      {compact ? '⬇' : 'Install app'}
    </Button>
  );
}
