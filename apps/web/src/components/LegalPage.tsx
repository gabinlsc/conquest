import Link from 'next/link';
import type { ReactNode } from 'react';

/** Mise en page des pages légales : lisible, défilante, au style du jeu. */
export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <div className="h-full overflow-y-auto px-4 py-8">
      <article className="card mx-auto max-w-2xl space-y-4 bg-white p-6 text-sm leading-relaxed sm:p-8 [&_h2]:mt-6 [&_h2]:text-xl [&_li]:ml-5 [&_li]:list-disc [&_a]:font-bold [&_a]:underline [&_a]:decoration-coral [&_a]:decoration-2 [&_a]:underline-offset-2">
        <Link href="/" className="btn !no-underline">
          ← Retour à la carte
        </Link>
        <h1 className="text-3xl uppercase">{title}</h1>
        <p className="text-xs font-medium text-ink/60">Dernière mise à jour : {updated}</p>
        {children}
        <p className="border-t-3 border-dashed border-ink pt-4 text-xs font-medium text-ink/60">
          <Link href="/confidentialite">Confidentialité</Link> ·{' '}
          <Link href="/mentions-legales">Mentions légales</Link>
        </p>
      </article>
    </div>
  );
}
