import type { City, EnergyState, Faction, Supply } from '@conquest/shared';
import { CloseIcon, Flag } from './Icons';
import { Piece, RARITY_NAME } from './Pieces';

/** Rapport de force : influence de chaque faction ; il faut dépasser celle de l'occupant (≥ garnison). */
function InfluenceBars({ city }: { city: City }) {
  const rows = city.influence.filter((i) => i.value > 0);
  const top = Math.max(city.garrison, ...rows.map((r) => r.value));
  if (rows.length === 0) {
    return (
      <section>
        <p>Garnison de {city.garrison}. Personne n’attaque pour l’instant.</p>
      </section>
    );
  }
  return (
    <section>
      <h3>Influence</h3>
      <ul className="forces num">
        {rows.slice(0, 5).map((r) => (
          <li key={r.factionId}>
            <p className="between">
              <span>
                {r.factionId === city.ownerFactionId ? <b>{r.name}, occupant</b> : r.name}
              </span>
              <b>{r.value}</b>
            </p>
            <div className="bar">
              <span style={{ width: `${(r.value / top) * 100}%`, background: r.color }} />
              <i style={{ left: `${(city.garrison / top) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="small muted">Le trait marque la garnison : {city.garrison}.</p>
    </section>
  );
}

const SUPPLY_TEXT: Record<Supply['zone'], { cls: string; title: string; text: string }> = {
  home: { cls: '', title: 'Chez toi', text: 'Influence à 100 %' },
  front: { cls: '', title: 'Sur le front', text: 'Influence à 100 %' },
  far: { cls: ' supply-far', title: 'Loin du front', text: 'Influence ÷ 2' },
  remote: { cls: ' supply-remote', title: 'Très loin du front', text: 'Influence ÷ 4' },
};

/** Ravitaillement : plus la ville est loin du territoire de ta faction, moins une attaque y pèse. */
function SupplyLine({ supply }: { supply: Supply }) {
  const t = SUPPLY_TEXT[supply.zone];
  const where =
    supply.zone === 'home'
      ? 'Ville de ton pays ou de ta faction.'
      : supply.nearestKm === null
        ? 'Aucune ville de ta faction à moins de 1 500 km.'
        : `Ta ville la plus proche est à ${supply.nearestKm.toLocaleString('fr-FR')} km.`;
  return (
    <div className={`supply${t.cls}`}>
      <p className="between">
        <b>{t.title}</b>
        <b>{t.text}</b>
      </p>
      <p className="small">
        {where}
        {supply.zone === 'far' || supply.zone === 'remote'
          ? ' Prends des villes plus proches pour avancer ton front.'
          : ''}
      </p>
    </div>
  );
}

interface Props {
  city: City;
  owner: Pick<Faction, 'name' | 'color'> | undefined;
  onClose: () => void;
  action: {
    label: string;
    enabled: boolean;
    onClick: () => void;
    kind: 'attack' | 'defend' | 'other';
  };
  /** Ravitaillement de la ville pour le joueur connecté (absent : invité ou pas encore chargé). */
  supply?: Supply | null;
  /** Énergie du joueur connecté (coût affiché sur le bouton). */
  energy?: EnergyState;
}

export function CityPanel({ city, owner, onClose, action, supply, energy }: Props) {
  const fight = action.kind === 'attack' || action.kind === 'defend';
  return (
    <aside className="panel">
      <div className="panel-head">
        <h2>{city.name}</h2>
        <button aria-label="Fermer" onClick={onClose} className="icon-btn">
          <CloseIcon />
        </button>
      </div>
      <p className="muted">{[city.admin1, city.countryName].filter(Boolean).join(', ')}</p>

      <dl className="facts num">
        <dt>Occupant</dt>
        <dd>
          {owner ? (
            <>
              <Flag color={owner.color} />
              {owner.name}
            </>
          ) : (
            'Personne'
          )}
        </dd>
        <dt>Population</dt>
        <dd>{city.population.toLocaleString('fr-FR')}</dd>
        <dt>Rareté</dt>
        <dd>
          <Piece rarity={city.rarity} />
          {RARITY_NAME[city.rarity]}
        </dd>
        <dt>Rapporte</dt>
        <dd>
          {city.value} point{city.value > 1 ? 's' : ''} par heure
        </dd>
      </dl>
      <InfluenceBars city={city} />
      {supply && <SupplyLine supply={supply} />}

      <button
        disabled={!action.enabled}
        onClick={action.onClick}
        className={`btn wide ${action.kind === 'defend' ? 'btn-defend' : action.kind === 'attack' ? 'btn-attack' : 'btn-main'}`}
      >
        {action.label}
        {energy !== undefined && fight && ' (1 énergie)'}
      </button>
      {energy !== undefined && energy.value < 1 && energy.nextAt !== null && (
        <p className="small" style={{ marginTop: 8 }}>
          Tu n’as plus d’énergie. Le prochain point arrive bientôt : ouvre « Énergie » pour voir
          quand.
        </p>
      )}
    </aside>
  );
}
