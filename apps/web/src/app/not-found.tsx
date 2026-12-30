import type { Metadata } from 'next';
import Link from 'next/link';
import { Lost } from '@/components/Lost';

export const metadata: Metadata = { title: 'Page introuvable · Conquest' };

export default function NotFound() {
  return (
    <Lost
      title="Rien à cet endroit"
      text="Cette page n’existe pas, ou alors le chat est couché dessus."
    >
      <Link href="/" className="btn btn-main">
        Revenir à la carte
      </Link>
    </Lost>
  );
}
