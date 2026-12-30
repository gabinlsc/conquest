import Link from 'next/link';
import type { ReactNode } from 'react';
import { HomeLink } from './HomeLink';

/** Mise en page des pages légales : une feuille posée sur la table. */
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
    <div className="doc">
      <header className="rail">
        <HomeLink />
        <Link href="/" className="home">
          Retour à la carte
        </Link>
      </header>
      <article>
        <h1>{title}</h1>
        <p className="small muted">Dernière mise à jour : {updated}</p>
        {children}
        <p className="links">
          <Link href="/regles">Comment jouer</Link>
          <Link href="/confidentialite">Confidentialité</Link>
          <Link href="/mentions-legales">Mentions légales</Link>
        </p>
      </article>
    </div>
  );
}
