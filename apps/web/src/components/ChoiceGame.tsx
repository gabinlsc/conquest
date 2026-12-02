'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CHOICE,
  type ChoiceDisplay,
  type ChoiceGameId,
  type ChoiceInput,
  type ChoiceParams,
} from '@conquest/shared';
import { sfx } from '@/lib/sound';

const OPTION_COLORS = ['bg-banana', 'bg-mint', 'bg-sky', 'bg-peach', 'bg-lilac', 'bg-white'];
const COUNTDOWN_S = 3;

/** Code pays ISO -> émoji drapeau (deux lettres « régionales »), dessiné par la police Twemoji Country Flags. */
const flagEmoji = (code: string) =>
  String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

function Display({ display }: { display: ChoiceDisplay }) {
  switch (display.type) {
    case 'flag':
      return (
        <p
          className="text-center text-[7rem] leading-none"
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
      return <p className="text-center font-display text-6xl font-bold">{display.text} = ?</p>;
    case 'stroop':
      return (
        <p
          className="text-center font-display text-7xl font-bold uppercase [-webkit-text-stroke:1.5px_#111]"
          style={{ color: display.ink }}
        >
          {display.word}
        </p>
      );
    case 'dots':
      return (
        <div
          className="relative mx-auto aspect-square w-full max-w-[16rem] rounded-xl border-3 border-ink bg-cream"
          role="img"
          aria-label="Ronds de couleur à compter"
        >
          {display.dots.map((d, i) => (
            <span
              key={i}
              className="absolute h-[9%] w-[9%] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink"
              style={{ left: `${d.x * 100}%`, top: `${d.y * 100}%`, background: d.color }}
            />
          ))}
        </div>
      );
  }
}

interface Props {
  id: ChoiceGameId;
  label: string;
  params: ChoiceParams;
  onFinish: (input: ChoiceInput) => void;
  onAbort: () => void;
}

/**
 * Épreuves à choix (drapeaux, calcul, couleurs, boussole, comptage) : une série de questions en 30 s. Le client
 * ne connaît pas les bonnes réponses ; il enregistre l'option choisie et l'instant, le serveur corrige.
 * Jouable au clavier : touches 1 à 4 (ou A à D).
 */
export function ChoiceGame({ label, params, onFinish, onAbort }: Props) {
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
    <div className="flex w-full max-w-xl select-none flex-col items-center gap-3">
      <div className="flex w-full items-center justify-between text-sm">
        <span className="card-sm bg-banana px-3 py-0.5 font-display text-lg font-bold">
          {Math.min(index + 1, params.questions.length)} / {params.questions.length}
        </span>
        <span className="card-sm bg-white px-3 py-0.5 font-display text-lg font-bold">
          {Math.max(0, Math.ceil((params.durationMs - now) / 1000))} s
        </span>
        <button
          onClick={onAbort}
          className="text-sm font-bold underline decoration-coral decoration-4 underline-offset-4"
        >
          Abandonner
        </button>
      </div>
      <div className="h-4 w-full overflow-hidden rounded-full border-3 border-ink bg-white">
        <div
          className="h-full bg-mint"
          style={{ width: `${Math.max(0, 1 - now / params.durationMs) * 100}%` }}
        />
      </div>

      <div className="card relative w-full bg-white p-5">
        {!playing ? (
          <p className="grid h-56 place-items-center font-display text-8xl font-bold text-coral [-webkit-text-stroke:3px_#111]">
            {countdown || 'GO'}
          </p>
        ) : (
          q && (
            <>
              <p className="pill mb-3 bg-lilac">{label}</p>
              <h3 className="text-2xl leading-tight">{q.prompt}</h3>
              {q.display && (
                <div className="my-4">
                  <Display display={q.display} />
                </div>
              )}
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {q.options.map((opt, i) => (
                  <button
                    key={`${index}-${i}`}
                    onClick={() => answer(i)}
                    disabled={picked !== null}
                    className={`btn !justify-start !py-3 text-left text-base ${OPTION_COLORS[i]} ${picked === i ? 'ring-4 ring-ink' : ''}`}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border-2 border-ink bg-white text-xs">
                      {i + 1}
                    </span>
                    {opt}
                  </button>
                ))}
              </div>
            </>
          )
        )}
      </div>
      <p className="text-sm font-bold">
        Vite et juste : jusqu’à +{CHOICE.speedBonusMax} points de bonus · une erreur coûte{' '}
        {CHOICE.wrongPenalty} points · touches 1 à 4.
      </p>
    </div>
  );
}
