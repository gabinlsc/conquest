'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CHOICE, type ChoiceDisplay, type ChoiceInput, type ChoiceParams } from '@conquest/shared';
import { sfx } from '@/lib/sound';
import { Answers, Countdown, GameFrame } from './GameFrame';

const COUNTDOWN_S = 3;

/** Code pays ISO -> émoji drapeau (deux lettres « régionales »), dessiné par la police Twemoji Country Flags. */
const flagEmoji = (code: string) =>
  String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

function Display({ display }: { display: ChoiceDisplay }) {
  switch (display.type) {
    case 'flag':
      return (
        <p
          className="shown-flag"
          style={{
            fontFamily:
              '"Twemoji Country Flags", "Apple Color Emoji", "Segoe UI Emoji", sans-serif',
          }}
          aria-label="Drapeau à reconnaître"
          role="img"
        >
          {flagEmoji(display.code)}
        </p>
      );
    case 'expression':
      return <p className="shown-sum num">{display.text} = ?</p>;
    case 'stroop':
      return (
        <p className="shown-word" style={{ color: display.ink }}>
          {display.word}
        </p>
      );
    case 'dots':
      return (
        <div className="shown-dots" role="img" aria-label="Ronds de couleur à compter">
          {display.dots.map((d, i) => (
            <i
              key={i}
              style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, background: d.color }}
            />
          ))}
        </div>
      );
  }
}

interface Props {
  params: ChoiceParams;
  onFinish: (input: ChoiceInput) => void;
  onAbort: () => void;
}

/**
 * Épreuves à choix (drapeaux, calcul, couleurs, boussole, comptage) : une série de questions en 30 s. Le client
 * ne connaît pas les bonnes réponses ; il enregistre l'option choisie et l'instant, le serveur corrige.
 * Jouable au clavier : touches 1 à 4 (ou A à D).
 */
export function ChoiceGame({ params, onFinish, onAbort }: Props) {
  const [countdown, setCountdown] = useState(COUNTDOWN_S);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const startRef = useRef(0);
  const answersRef = useRef<ChoiceInput['answers']>([]);
  const finishedRef = useRef(false);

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
    onFinish({ answers: answersRef.current });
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

  const answer = useCallback(
    (option: number) => {
      if (!playing || finishedRef.current || picked !== null) return;
      const t = Math.round((performance.now() - startRef.current) * 10) / 10;
      answersRef.current = [...answersRef.current, { q: index, a: option, t }];
      setPicked(option);
      sfx.click();
      setTimeout(() => {
        if (index + 1 >= params.questions.length) finish();
        else {
          setIndex(index + 1);
          setPicked(null);
        }
      }, 140);
    },
    [playing, picked, index, params.questions.length, finish],
  );

  const q = params.questions[index];

  // Clavier : 1-4 ou A-D.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!q) return;
      const k = e.key.toLowerCase();
      const n = /^[1-6]$/.test(k) ? Number(k) - 1 : 'abcdef'.indexOf(k);
      if (n >= 0 && n < q.options.length) answer(n);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [q, answer]);

  return (
    <GameFrame
      left={`${Math.min(index + 1, params.questions.length)} / ${params.questions.length}`}
      now={now}
      durationMs={params.durationMs}
      onAbort={onAbort}
    >
      <div className="page page-short">
        {!playing ? (
          <Countdown value={countdown} />
        ) : (
          q && (
            <>
              <h3>{q.prompt}</h3>
              {q.display && (
                <div className="shown">
                  <Display display={q.display} />
                </div>
              )}
              <Answers
                key={index}
                options={q.options}
                picked={picked}
                keys="123456"
                onPick={answer}
              />
            </>
          )
        )}
      </div>
      <p className="small">
        Réponds vite : jusqu’à +{CHOICE.speedBonusMax} points de bonus. Une erreur coûte{' '}
        {CHOICE.wrongPenalty} points. <span className="keys">Au clavier : touches 1 à 4.</span>
      </p>
    </GameFrame>
  );
}
