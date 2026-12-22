/**
 * Firewall de rede das fontes de músicas (mesmas regras do app Android): só HTTPS, só domínios públicos
 * declarados em `allowedHosts`, nunca endereços locais. Cada redirecionamento é conferido de novo.
 */
export class FirewallError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FirewallError';
  }
}

export function isPrivateOrLocalHost(rawHostname: string): boolean {
  const host = (rawHostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  // IPs literais (v4, v6, inteiro ou hexadecimal) são sempre bloqueados: fontes declaram domínios públicos
  if (host.includes(':') || /^\d+$/.test(host) || /^0x[0-9a-f]+$/.test(host)) return true;
  return /^(?:0x[0-9a-f]+|\d+)(?:\.(?:0x[0-9a-f]+|\d+)){1,3}$/.test(host);
}

export function isHostAllowed(hostname: string, allowedHosts: readonly string[]): boolean {
  const host = (hostname || '').trim().toLowerCase();
  if (!host || isPrivateOrLocalHost(host)) return false;
  return allowedHosts.some((raw) => {
    const pattern = raw.trim().toLowerCase();
    if (!pattern.startsWith('*.')) return pattern !== '' && host === pattern;
    const suffix = pattern.slice(2);
    return suffix.includes('.') && host.endsWith(`.${suffix}`) && host.length > suffix.length + 1;
  });
}

export function assertUrlAllowed(url: string, allowedHosts: readonly string[]): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new FirewallError('Requisição bloqueada: URL inválida.');
  }
  if (parsed.protocol !== 'https:') throw new FirewallError(`Requisição bloqueada: protocolo não permitido (${parsed.protocol}).`);
  if (parsed.username || parsed.password || (parsed.port && parsed.port !== '443')) {
    throw new FirewallError('Requisição bloqueada: credenciais ou porta fora do padrão na URL.');
  }
  if (!isHostAllowed(parsed.hostname, allowedHosts)) {
    throw new FirewallError(`Requisição bloqueada: domínio "${parsed.hostname}" não declarado em allowedHosts.`);
  }
  return parsed;
}

const MAX_REDIRECTS = 5;
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export async function guardedFetch(
  url: string,
  init: RequestInit,
  allowedHosts: readonly string[],
  fetchImpl: FetchLike = (u, i) => fetch(u, i)
): Promise<Response> {
  let current = assertUrlAllowed(url, allowedHosts).toString();
  let request = init;
  for (let hop = 0; ; hop++) {
    const res = await fetchImpl(current, { ...request, redirect: 'manual', credentials: 'omit' });
    const location = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (!location) return res;
    await res.body?.cancel().catch(() => {});
    if (hop >= MAX_REDIRECTS) throw new FirewallError('Requisição bloqueada: redirecionamentos demais.');
    current = assertUrlAllowed(new URL(location, current).toString(), allowedHosts).toString();
    // Como nos navegadores: 303 (e 301/302 de POST) vira GET sem corpo
    if (res.status === 303 || (res.status < 303 && request.method === 'POST')) request = { ...request, method: 'GET', body: undefined };
  }
}

/** Lê texto sem deixar uma resposta sem fim ocupar a memória. */
export async function readTextLimited(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new FirewallError(`Resposta excede o limite de ${Math.round(maxBytes / 1024)} KB.`);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
