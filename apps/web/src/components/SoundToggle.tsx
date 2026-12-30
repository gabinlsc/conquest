'use client';

import { useEffect, useState } from 'react';
import { isMuted, onMuteChange, setMuted, sfx, unlockAudio } from '@/lib/sound';
import { SoundIcon } from './Icons';

export function SoundToggle() {
  const [muted, setLocal] = useState(false);
  useEffect(() => {
    setLocal(isMuted());
    return onMuteChange(() => setLocal(isMuted()));
  }, []);
  return (
    <button
      className="icon-btn sound"
      aria-label={muted ? 'Activer le son' : 'Couper le son'}
      title={muted ? 'Activer le son' : 'Couper le son'}
      onClick={() => {
        const next = !muted;
        setMuted(next);
        if (!next) {
          unlockAudio();
          sfx.hit(0);
        }
      }}
    >
      <SoundIcon muted={muted} />
    </button>
  );
}
