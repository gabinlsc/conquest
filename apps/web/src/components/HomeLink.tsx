/** Retour à la Salle de jeux, commun à tous les jeux de glsc.fr. */
export const HomeLink = ({ named = false }: { named?: boolean }) => (
  <a
    className={named ? 'home home-named' : 'home'}
    href="https://games.glsc.fr"
    aria-label="Salle de jeux"
  >
    <img src="/icon.svg" alt="" width="36" height="36" />
    <span>Salle de jeux</span>
  </a>
);
