import { describe, expect, it, vi } from 'vitest';
import { assertUrlAllowed, guardedFetch, isHostAllowed, isPrivateOrLocalHost, readTextLimited } from '../../src/main/extension/firewall';

const HOSTS = ['api.exemplo.com', '*.midia.com'];

describe('firewall da fonte de músicas', () => {
  it('bloqueia endereços locais e IPs em qualquer formato', () => {
    for (const h of ['localhost', 'pc.local', '127.0.0.1', '192.168.0.1', '8.8.8.8', '2130706433', '0x7f000001', '0x7f.1', '[::1]', '']) expect(isPrivateOrLocalHost(h), h).toBe(true);
    expect(isPrivateOrLocalHost('exemplo.com')).toBe(false);
  });

  it('só aceita domínios declarados; curinga vale para subdomínios, não para parecidos', () => {
    expect(isHostAllowed('api.exemplo.com', HOSTS)).toBe(true);
    expect(isHostAllowed('r1.midia.com', HOSTS)).toBe(true);
    for (const h of ['midia.com', 'falsomidia.com', 'r1.midia.com.evil.com', 'exemplo.com']) expect(isHostAllowed(h, HOSTS), h).toBe(false);
    expect(isHostAllowed('qualquer.com', ['*.com'])).toBe(false);
  });

  it('recusa HTTP, credenciais e portas fora do padrão', () => {
    for (const u of ['http://api.exemplo.com/', 'https://u:p@api.exemplo.com/', 'https://api.exemplo.com:8443/', 'file:///c:/x', 'nada']) expect(() => assertUrlAllowed(u, HOSTS), u).toThrow('bloqueada');
  });

  it('confere cada redirecionamento', async () => {
    const f = vi.fn(async (url: string) => (url.includes('/ok') ? new Response(null, { status: 302, headers: { location: 'https://r1.midia.com/a' } }) : url.includes('/mau') ? new Response(null, { status: 302, headers: { location: 'https://127.0.0.1/' } }) : new Response('fim')));
    expect(await (await guardedFetch('https://api.exemplo.com/ok', {}, HOSTS, f)).text()).toBe('fim');
    await expect(guardedFetch('https://api.exemplo.com/mau', {}, HOSTS, f)).rejects.toThrow('127.0.0.1');
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('interrompe respostas grandes demais', async () => {
    await expect(readTextLimited(new Response('x'.repeat(2000)), 1000)).rejects.toThrow('limite');
    expect(await readTextLimited(new Response('ação'), 1000)).toBe('ação');
  });
});
