'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { sfx } from '@/lib/sound';
import { Countdown, GameFrame } from './GameFrame';
import { replayClicks, type ReflexInput, type ReflexParams } from '@conquest/shared';

type Click = ReflexInput['clicks'][number];
interface Mark {
  id: number;
  x: number;
  y: number;
  hit: boolean;
  at: number;
}

const COUNTDOWN_S = 3;
const MARK_MS = 350;

interface Props {
  params: ReflexParams;
  /** Appelé une seule fois, avec la preuve brute (liste des clics). */
  onFinish: (input: ReflexInput) => void;
  onAbort: () => void;
}

/**
 * Rendu du mini-jeu « Réflexes ». Le client n'applique AUCUNE règle de score autoritaire :
 * il affiche le planning issu de la graine, enregistre les clics bruts {t, x, y} et les envoie.
 * Le score affiché en direct est une estimation (même code partagé que le serveur) ;
 * seul le résultat renvoyé par le serveur fait foi.
 */
export function ReflexGame({ params, onFinish, onAbort }: Props) {
  const [countdown, setCountdown] = useState(COUNTDOWN_S);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0); // ms depuis le début de la partie
  const [clicks, setClicks] = useState<Click[]>([]);
  const [marks, setMarks] = useState<Mark[]>([]);
  const startRef = useRef(0);
  const finishedRef = useRef(false);
  const clicksRef = useRef<Click[]>([]);
  const comboRef = useRef(0);
  const field = useRef<HTMLDivElement>(null);

  // Compte à rebours 3-2-1.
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

  // Boucle d'animation : l'horloge de jeu est performance.now() depuis le 1er rendu « playing ».
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const t = performance.now() - startRef.current;
      if (t >= params.durationMs) {
        setNow(params.durationMs);
        if (!finishedRef.current) {
          finishedRef.current = true;
          onFinish({ clicks: clicksRef.current });
        }
        return;
      }
      setNow(t);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, params.durationMs, onFinish]);

  const replay = useMemo(() => replayClicks(params, clicks), [params, clicks]);
  const hitIds = useMemo(
    () => new Set(replay.outcomes.flatMap((o) => (o.targetId === null ? [] : [o.targetId]))),
    [replay],
  );
  const liveScore = Math.max(
    0,
    replay.outcomes.reduce((sum, o) => sum + o.points, 0),
  );

  const onPointerDown = useCallback(
    (e: PointerEvent<HTMLDivElement>) => {
      if (!playing || finishedRef.current || !field.current) return;
      e.preventDefault();
      const t = performance.now() - startRef.current;
      const rect = field.current.getBoundingClientRect();
      const click: Click = {
        t: Math.round(t * 10) / 10,
        x: Math.round(((e.clientX - rect.left) / rect.width) * 1e4) / 1e4,
        y: Math.round(((e.clientY - rect.top) / rect.height) * 1e4) / 1e4,
      };
      clicksRef.current = [...clicksRef.current, click];
      setClicks(clicksRef.current);
      const last = replayClicks(params, clicksRef.current).outcomes.at(-1);
      // Son de feedback immédiat : la note monte avec la série de coups au but.
      if (last?.targetId != null) {
        comboRef.current += 1;
        sfx.hit(comboRef.current);
      } else {
        comboRef.current = 0;
        sfx.miss();
      }
      setMarks((m) => [
        ...m.filter((k) => t - k.at < MARK_MS),
        {
          id: clicksRef.current.length,
          x: click.x,
          y: click.y,
          hit: last?.targetId != null,
          at: t,
        },
      ]);
    },
    [playing, params],
  );

  const visible = params.targets.filter(
    (t) => !hitIds.has(t.id) && now >= t.appearAt && now <= t.appearAt + t.lifetime,
  );

  return (
    <GameFrame
      left={`${liveScore} points`}
      now={now}
      durationMs={params.durationMs}
      onAbort={onAbort}
      square
    >
      <div ref={field} onPointerDown={onPointerDown} className="square">
        {!playing && <Countdown value={countdown} />}
        {visible.map((t) => {
          const life = (now - t.appearAt) / t.lifetime; // 0 -> 1 : sert d'indice visuel du temps restant
          return (
            <div
              key={t.id}
              className="target"
              style={{
                left: `${t.x * 100}%`,
                top: `${t.y * 100}%`,
                width: `${t.radius * 200}%`,
              }}
            >
              <i style={{ width: `${(1 - life) * 80}%`, height: `${(1 - life) * 80}%` }} />
            </div>
          );
        })}
        {marks
          .filter((m) => now - m.at < MARK_MS)
          .map((m) => (
            <div
              key={m.id}
              className={m.hit ? 'shot shot-hit' : 'shot'}
              style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }}
            />
          ))}
      </div>
      <p className="small">Touche les cibles avant qu’elles disparaissent.</p>
    </GameFrame>
  );
}
