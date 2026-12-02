import type { Metadata } from 'next';
import {
  DECAY_PER_HOUR,
  ENERGY_BASE,
  ENERGY_CAP,
  FAR_KM,
  FRONT_KM,
  MISSION_ENERGY,
  SHIELD_MS,
} from '@conquest/shared';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Comment jouer · CONQUEST' };

/** Règles du jeu, tirées des constantes partagées : elles ne peuvent pas diverger du serveur. */
export default function Regles() {
  return (
    <LegalPage title="Comment jouer" updated="2 décembre 2026">
      <p>
        Une seule carte du monde, partagée par tous les joueurs en temps réel. Chaque ville
        appartient à une faction ; ton but : faire grandir le territoire de la tienne.
      </p>

      <h2>1. Ta faction</h2>
      <p>
        Tu combats d’abord pour la nation de ton pays. Tu peux ensuite fonder ou rejoindre un clan
        (ouvert, ou sur code d’invitation) : tes conquêtes vont alors au clan.
      </p>

      <h2>2. Attaquer et défendre</h2>
      <ul>
        <li>Choisis une ville sur la carte, puis une épreuve de 30 secondes.</li>
        <li>
          Huit épreuves au choix : <b>Réflexes</b> (touche les cibles), <b>Quiz géo</b> (pays et
          capitales), <b>Mémoire</b> (une séquence qui s’allonge), <b>Drapeaux</b>, <b>Calcul</b>{' '}
          mental, <b>Couleurs</b> (la couleur de l’encre, pas le mot), <b>Boussole</b> (la ville la
          plus au nord, au sud…) et <b>Comptage</b> (des ronds d’une couleur). Les épreuves à
          questions se jouent aussi au clavier (1 à 4).
        </li>
        <li>
          Ton score devient de l’<b>influence</b> (jusqu’à 100) pour ta faction sur cette ville.
          Quand l’influence de ta faction dépasse celle de l’occupant, la ville tombe.
        </li>
        <li>
          Chaque ville a une <b>garnison</b> selon son importance : l’occupant n’est jamais plus
          faible qu’elle. Jouer sur une ville de ta faction la <b>renforce</b>.
        </li>
        <li>
          Une ville qui vient de tomber est protégée {SHIELD_MS / 1000} secondes. Sans combat,
          l’influence retombe de {DECAY_PER_HOUR} points par heure.
        </li>
      </ul>

      <h2>3. Le front et le ravitaillement</h2>
      <p>
        Une attaque compte pleinement dans ton pays, sur les villes de ta faction et jusqu’à{' '}
        {FRONT_KM} km d’une ville que ta faction tient. Plus loin, elle ne vaut que la moitié
        (jusqu’à {FAR_KM.toLocaleString('fr-FR')} km), puis le quart. Avance ville après ville :
        chaque prise rapproche les suivantes. La fiche de la ville t’indique ton ravitaillement
        avant d’attaquer.
      </p>

      <h2>4. Énergie, niveaux et missions</h2>
      <ul>
        <li>
          Chaque attaque coûte 1 point d’<b>énergie</b>. Un point revient toutes les 3 minutes ; ta
          réserve commence à {ENERGY_BASE} et grandit avec ton niveau (jusqu’à {ENERGY_CAP}).
        </li>
        <li>
          Tes attaques rapportent de l’<b>expérience</b> : plus tu joues bien, et plus les villes
          que tu prends sont importantes, plus tu montes vite.
        </li>
        <li>
          Trois <b>missions du jour</b> (à minuit, heure de Paris) : chacune réussie rapporte de
          l’XP et {MISSION_ENERGY} points d’énergie.
        </li>
      </ul>

      <h2>5. Saisons et classements</h2>
      <p>
        Chaque saison dure quelques semaines. Les points viennent de tes attaques et, pour ta
        faction, des villes tenues heure après heure. À la fin, le classement est figé et la carte
        repart de zéro. Les classements des joueurs, des nations et des clans sont visibles à tout
        moment.
      </p>

      <h2>6. Fair-play</h2>
      <p>
        Le score est recalculé par le serveur à partir de tes actions : un résultat impossible ou un
        rythme de robot ne compte pas, et les comptes suspects n’ont plus d’effet sur la carte. Joue
        avec un seul compte.
      </p>
    </LegalPage>
  );
}
