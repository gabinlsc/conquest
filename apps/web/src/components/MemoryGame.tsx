'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MEMORY, replayTaps, type MemoryInput, type MemoryParams } from '@conquest/shared';
import { sfx } from '@/lib/sound';
import { Countdown, GameFrame } from './GameFrame';

const PAD_COLORS = [
  '#B8321F',
  '#E9A934',
  '#4C8B4F',
  '#2E6FB0',
  '#D4707F',
  '#2B8790',
  '#7D539F',
  '#DD7130',
  '#B9A37C',
];
const COUNTDOWN_S = 3;
/** Fraction de chaque pas où la pastille reste éteinte (sépare deux allumages consécutifs). */
const GAP_FRACTION = 0.25;

interface Props {
  params: MemoryParams;
  onFinish: (input: MemoryInput) => void;
  onAbort: () => void;
}

/**
 * Mémoire (Simon 3×3) : la séquence s'allume, tu la reproduis, elle s'allonge. Une erreur termine la partie.
 * Le calendrier (début de manche, fin d'affichage) est calculé par `replayTaps`, le MÊME code que le serveur.
 */
export function MemoryGame({ params, onFinish, onAbort }: Props) {
  const [countdown, setCountdown] = useState(COUNTDOWN_S);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [taps, setTaps] = useState<MemoryInput['taps']>([]);
  const [flash, setFlash] = useState<{ pad: number; ok: boolean; until: number } | null>(null);
  const startRef = useRef(0);
  const tapsRef = useRef<MemoryInput['taps']>([]);
  const finishedRef = useRef(false);
  const lastLitRef = useRef(-1);

  const replay = useMemo(() => replayTaps(params, taps), [params, taps]);

  useEffect(() => {
    if (playing) return;
    if (countdown === 0) {
      startRef.current = performance.now();
      sfx.go();
      setPlaying(true);
      return;
    }
    sfx.tick();
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown, playing]);

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish({ taps: tapsRef.current });
  }, [onFinish]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const t = performance.now() - startRef.current;
      if (t >= params.durationMs) {
        setNow(params.durationMs);
        finish();
        return;
      }
      setNow(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, params.durationMs, finish]);

  // Fin de partie sur erreur ou séquence complète : petite pause pour voir le résultat du dernier appui.
  useEffect(() => {
    if (replay.status !== 'wrong' && replay.status !== 'complete') return undefined;
    const t = setTimeout(finish, 900);
    return () => clearTimeout(t);
  }, [replay.status, finish]);

  const over = replay.status === 'wrong' || replay.status === 'complete';
  const { round } = replay;
  const showing = playing && !over && now >= round.startedAt && now < round.showEnd;
  const inputPhase = playing && !over && now >= round.showEnd;

  // Pastille allumée pendant l'affichage.
  let lit = -1;
  if (showing) {
    const step = Math.floor((now - round.startedAt) / params.stepMs);
    const within = ((now - round.startedAt) % params.stepMs) / params.stepMs;
    if (step >= 0 && step < round.length && within < 1 - GAP_FRACTION) lit = params.sequence[step]!;
  }
  useEffect(() => {
    if (lit >= 0 && lit !== lastLitRef.current) sfx.pad(lit);
    lastLitRef.current = lit;
  }, [lit]);

  function press(pad: number) {
    if (!inputPhase || finishedRef.current) return;
    const t = Math.round((performance.now() - startRef.current) * 10) / 10;
    const next = [...tapsRef.current, { pad, t }];
    tapsRef.current = next;
    setTaps(next);
    const ok = replayTaps(params, next).status !== 'wrong';
    if (ok) sfx.pad(pad);
    else sfx.wrong();
    setFlash({ pad, ok, until: t + 260 });
  }

  const flashing = flash && now < flash.until ? flash : null;
  const progress = inputPhase ? replay.partialTaps : 0;

  return (
    <GameFrame
      left={`Manche ${replay.completedRounds + 1}`}
      now={now}
      durationMs={params.durationMs}
      onAbort={onAbort}
      square
    >
      <p className="say num">
        {!playing
          ? 'Prépare-toi…'
          : over
            ? replay.status === 'complete'
              ? 'Séquence complète !'
              : 'Raté !'
            : showing || now < round.startedAt
              ? 'Regarde bien'
              : `À toi : ${progress} / ${round.length}`}
      </p>

      <div className="pads">
        {!playing && <Countdown value={countdown} />}
        {Array.from({ length: MEMORY.pads }, (_, i) => {
          const isLit = lit === i;
          const f = flashing?.pad === i ? flashing : null;
          return (
            <button
              key={i}
              aria-label={`Pastille ${i + 1}`}
              onPointerDown={(e) => {
                e.preventDefault();
                press(i);
              }}
              disabled={!inputPhase}
              className={
                f ? (f.ok ? 'good' : 'bad') : isLit ? 'lit' : inputPhase ? undefined : 'dim'
              }
              style={{ background: PAD_COLORS[i] }}
            />
          );
        })}
      </div>
      <p className="small num">
        {replay.score} points. La séquence s’allonge d’un pas à chaque manche réussie.
      </p>
    </GameFrame>
  );
}
