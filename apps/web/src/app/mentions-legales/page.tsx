import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Mentions légales · CONQUEST' };

export default function MentionsLegales() {
  return (
    <LegalPage title="Mentions légales" updated="2 décembre 2026">
      <h2>Éditeur</h2>
      <p>
        CONQUEST est un jeu gratuit, sans publicité ni achat, édité à titre personnel par Gabin
        LESCOAT. Contact : <a href="mailto:pro@glsc.fr">pro@glsc.fr</a>. Directeur de la publication
        : Gabin LESCOAT.
      </p>
      <h2>Hébergement</h2>
      <p>IONOS SE, Elgendorfer Str. 57, 56410 Montabaur, Allemagne — www.ionos.fr.</p>
      <h2>Données et crédits</h2>
      <ul>
        <li>
          Villes : <a href="https://www.geonames.org">GeoNames</a>, licence CC BY 4.0.
        </li>
        <li>
          Frontières et fond de carte : <a href="https://www.naturalearthdata.com">Natural Earth</a>
          , domaine public.
        </li>
        <li>Polices Fredoka et Space Grotesk : SIL Open Font License, servies depuis ce site.</li>
        <li>
          Drapeaux : graphismes <a href="https://github.com/jdecked/twemoji">Twemoji</a> (CC BY
          4.0), via la police Twemoji Country Flags (licence MIT), servie depuis ce site.
        </li>
        <li>
          Code source :{' '}
          <a href="https://github.com/gabinlsc/conquest">github.com/gabinlsc/conquest</a>.
        </li>
      </ul>
      <h2>Contenus des joueurs</h2>
      <p>
        Les pseudos et noms de clans sont choisis par les joueurs. Un nom injurieux ou illicite peut
        être signalé à <a href="mailto:pro@glsc.fr">pro@glsc.fr</a> : il sera retiré et le compte
        pourra être supprimé.
      </p>
      <h2>Données personnelles</h2>
      <p>
        Voir la <a href="/confidentialite">politique de confidentialité</a>.
      </p>
    </LegalPage>
  );
}
