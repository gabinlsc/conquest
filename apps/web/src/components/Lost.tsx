import type { ReactNode } from 'react';
import { HomeLink } from './HomeLink';
import { General } from './Pieces';

/** Page d'erreur : un bout de carte, et le chat couché dessus. */
export function Lost({
  title,
  text,
  children,
}: {
  title: string;
  text: string;
  children: ReactNode;
}) {
  return (
    <div className="doc">
      <header className="rail">
        <HomeLink named />
      </header>
      <main className="lost">
        <div className="lost-map">
          <h1>{title}</h1>
          <p>{text}</p>
          <div className="row">{children}</div>
          <General />
        </div>
      </main>
    </div>
  );
}
