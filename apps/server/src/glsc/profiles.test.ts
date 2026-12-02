import { describe, expect, it } from 'vitest';
import { createGlscIdentify } from './profiles';

const SID = 'a'.repeat(43);

function fakeFetch(
  reply: (body: { cookie: string; name: string }) => Response | Promise<Response>,
) {
  const calls: { url: string; body: { cookie: string; name: string } }[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(init?.body as string) as { cookie: string; name: string };
    calls.push({ url: url as string, body });
    return reply(body);
  }) as typeof fetch;
  return { impl, calls };
}

describe('profils glsc.fr (identify)', () => {
  it('est désactivé sans PROFILES_URL', () => {
    expect(createGlscIdentify(undefined)).toBeNull();
  });

  it('ne transmet que le cookie du profil et renvoie le profil', async () => {
    const f = fakeFetch(() => Response.json({ pid: '0123456789abcdef', name: 'Gabin' }));
    const identify = createGlscIdentify('http://profiles:3301/', f.impl)!;
    expect(await identify(SID)).toEqual({
      pid: '0123456789abcdef',
      name: 'Gabin',
      guestNameOk: true,
    });
    expect(f.calls[0]).toEqual({
      url: 'http://profiles:3301/identify',
      body: { cookie: `glsc_sid=${SID}`, name: '' },
    });
  });

  it('ignore un cookie mal formé et ne dérange pas le service pour rien', async () => {
    const f = fakeFetch(() => Response.json({ pid: null }));
    const identify = createGlscIdentify('http://profiles:3301', f.impl)!;
    expect(await identify('pas;un=cookie')).toEqual({ pid: null, name: null, guestNameOk: true });
    expect(f.calls).toHaveLength(0);
  });

  it('signale un pseudo réservé par un profil', async () => {
    const f = fakeFetch((b) => Response.json({ pid: null, guestNameOk: b.name !== 'Gabin' }));
    const identify = createGlscIdentify('http://profiles:3301', f.impl)!;
    expect((await identify(undefined, 'Gabin')).guestNameOk).toBe(false);
    expect((await identify(undefined, 'Zoé')).guestNameOk).toBe(true);
  });

  it('considère le joueur comme invité si le service répond mal ou pas du tout', async () => {
    const bad = [
      () => new Response('oops', { status: 500 }),
      () => Response.json({ pid: 'pas-un-pid', name: 'X' }),
      () => Response.json({ pid: '0123456789abcdef', name: '' }),
      () => Promise.reject(new Error('ECONNREFUSED')),
    ];
    for (const reply of bad) {
      const identify = createGlscIdentify('http://profiles:3301', fakeFetch(reply).impl)!;
      expect(await identify(SID, 'Zoé')).toEqual({ pid: null, name: null, guestNameOk: true });
    }
  });
});
