'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { QUIZ, type QuizInput, type QuizParams } from '@conquest/shared';
import { sfx } from '@/lib/sound';
import { Answers, Countdown, GameFrame } from './GameFrame';

const COUNTDOWN_S = 3;

interface Props {
  params: QuizParams;
  onFinish: (input: QuizInput) => void;
  onAbort: () => void;
}

/**
 * Quiz géo éclair : 10 questions en 30 s. Le client ne connaît PAS la bonne réponse (elle reste sur le serveur) :
 * il enregistre seulement l'option choisie et l'instant du choix ; le serveur corrige et révèle le détail après la partie.
 */
export function QuizGame({ params, onFinish, onAbort }: Props) {
  const [countdown, setCountdown] = useState(COUNTDOWN_S);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState(0);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const startRef = useRef(0);
  const answersRef = useRef<QuizInput['answers']>([]);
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

  // Chrono global : à 30 s, on envoie ce qui a été répondu.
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

  function answer(option: number) {
    if (!playing || finishedRef.current || picked !== null) return;
    const t = Math.round((performance.now() - startRef.current) * 10) / 10;
    answersRef.current = [...answersRef.current, { q: index, a: option, t }];
    setPicked(option);
    sfx.click();
    // Enchaîne aussitôt : pas de correction affichée (le client ne la connaît pas).
    setTimeout(() => {
      if (index + 1 >= params.questions.length) finish();
      else {
        setIndex(index + 1);
        setPicked(null);
      }
    }, 140);
  }

  const q = params.questions[index];
  return (
    <GameFrame
      left={`${Math.min(index + 1, params.questions.length)} / ${params.questions.length}`}
      now={now}
      durationMs={params.durationMs}
      onAbort={onAbort}
    >
      <div className="page">
        {!playing ? (
          <Countdown value={countdown} />
        ) : (
          q && (
            <>
              <h3>{q.prompt}</h3>
              <Answers
                key={index}
                options={q.options}
                picked={picked}
                keys="ABCD"
                onPick={answer}
              />
            </>
          )
        )}
      </div>
      <p className="small">
        Réponds vite : jusqu’à +{QUIZ.speedBonusMax} points de bonus. Une erreur coûte{' '}
        {QUIZ.wrongPenalty} points.
      </p>
    </GameFrame>
  );
}
