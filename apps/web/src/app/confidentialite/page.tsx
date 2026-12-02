import type { Metadata } from 'next';
import { LegalPage } from '@/components/LegalPage';

export const metadata: Metadata = { title: 'Confidentialité · CONQUEST' };

export default function Confidentialite() {
  return (
    <LegalPage title="Confidentialité" updated="2 décembre 2026">
      <p>
        CONQUEST collecte le strict nécessaire pour faire fonctionner le jeu. Pas de publicité, pas
        de mesure d’audience, pas de traceur tiers : la carte, les polices et les données sont
        servies depuis ce site.
      </p>

      <h2>Responsable du traitement</h2>
      <p>
        Gabin LESCOAT — <a href="mailto:pro@glsc.fr">pro@glsc.fr</a>.
      </p>

      <h2>Ce qui est collecté, pourquoi, combien de temps</h2>
      <ul>
        <li>
          <b>Ton compte</b> : pseudo, pays, faction ou clan, niveau, énergie ; avec Google ou
          Discord, l’identifiant du compte et l’avatar ; avec ton profil glsc.fr, l’identifiant du
          profil. Pour faire fonctionner le jeu (exécution du service). Conservé jusqu’à la
          suppression du compte.
        </li>
        <li>
          <b>Tes parties</b> : ville visée, épreuve, score, effet sur la carte, points de saison et
          missions. Pour le jeu et les classements. Conservées avec le compte.
        </li>
        <li>
          <b>Anti-triche</b> : une empreinte chiffrée (HMAC) de ton adresse IP — jamais l’adresse
          elle-même — et le rythme de tes actions dans les épreuves. Pour détecter les bots et les
          comptes multiples (intérêt légitime : un jeu équitable). Effacées au bout de 90 jours.
        </li>
        <li>
          <b>Journaux techniques</b> du serveur (adresse IP, page demandée, date) : pour la sécurité
          et le dépannage. Effacés automatiquement par rotation (14 jours pour le serveur web, 30 Mo
          par service pour l’application).
        </li>
        <li>
          <b>Comptes invités</b> : un compte invité dont la session a expiré depuis 30 jours n’est
          plus accessible ; il est supprimé automatiquement.
        </li>
      </ul>

      <h2>Cookies</h2>
      <p>
        Uniquement des cookies indispensables, qui ne demandent donc pas de consentement : la
        session de jeu (<code>conquest_sid</code>, 30 jours), un cookie temporaire pendant une
        connexion Google ou Discord (10 minutes), et, si tu en as un, le cookie de ton profil des
        jeux de glsc.fr (<code>glsc_sid</code>), lu pour te connecter avec le même profil. Le son et
        les préférences d’affichage restent dans ton navigateur.
      </p>

      <h2>Destinataires</h2>
      <p>
        Personne d’autre que l’éditeur. Ton pseudo, tes captures et tes points sont publics dans le
        jeu (carte, flux, classements) ; avec un profil glsc.fr ou un pseudo choisi, tes résultats
        apparaissent aussi dans les classements de <a href="https://games.glsc.fr">games.glsc.fr</a>
        , du même éditeur. Les données sont hébergées en Allemagne (IONOS), dans l’Union européenne.
      </p>

      <h2>Tes droits</h2>
      <ul>
        <li>
          <b>Accès et portabilité</b> : menu de ton compte → « Télécharger mes données » (fichier
          JSON).
        </li>
        <li>
          <b>Rectification</b> : ton pseudo et ton pays se changent dans le jeu (pour un profil
          glsc.fr, sur games.glsc.fr).
        </li>
        <li>
          <b>Effacement</b> : menu de ton compte → « Supprimer mon compte ». Tout ce qui te concerne
          est effacé ; l’influence déjà posée sur la carte reste à ta faction, sans ton nom.
        </li>
        <li>
          <b>Opposition, limitation, question</b> : <a href="mailto:pro@glsc.fr">pro@glsc.fr</a>,
          réponse sous un mois. Tu peux aussi saisir la{' '}
          <a href="https://www.cnil.fr/fr/plaintes">CNIL</a>.
        </li>
      </ul>
    </LegalPage>
  );
}
