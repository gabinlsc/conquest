/** Le serveur marque ses joueurs automatiques d'un 🤖 devant le nom : ici, c'est écrit en toutes lettres. */
export function PlayerName({ name }: { name: string }) {
  const bot = name.startsWith('🤖');
  return <>{bot ? `${name.slice(2).trim()} (robot)` : name}</>;
}
