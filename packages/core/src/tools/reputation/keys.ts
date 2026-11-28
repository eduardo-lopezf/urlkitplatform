/**
 * Canonical keys of URL Reputation (010 research R5). The adapter reads every list line with
 * `listEntryKey` and the tool looks up with `reputationKeys`: one implementation, so equivalent
 * URLs always meet (FR-005). Pure: WHATWG parsing only, no network, no clock.
 */
import { toolError, type Result } from '../../types.ts';
import { parseUrl } from '../../url/parse.ts';
import type { ReputationFormat, ReputationKeys } from './types.ts';

/** Longer list lines are dropped: no legitimate entry needs them (research R9). */
export const MAX_ENTRY_LENGTH = 8192;

/**
 * Keys of an absolute `http` or `https` URL: the URL key (host in ASCII, non-default port, path and
 * query; no scheme, fragment or credentials) and the domain keys, from the host up to the
 * registrable domain.
 */
export function reputationKeys(input: string): Result<ReputationKeys> {
  const parsed = parseUrl(input, { standard: true });
  if (!parsed.ok) return { ok: false, error: toolError('url.invalid', 'url') };
  const { scheme, host, registrableDomain } = parsed.value;
  if (scheme !== 'http' && scheme !== 'https')
    return { ok: false, error: toolError('url.unsupported-scheme', 'scheme') };
  if (host.ascii === '') return { ok: false, error: toolError('url.invalid', 'host') };

  const url = new URL(parsed.value.href);
  const port = url.port === '' ? '' : `:${url.port}`;
  const path = url.pathname === '' ? '/' : url.pathname;
  const isIp = host.kind !== 'domain';
  return {
    ok: true,
    value: {
      url: `${host.ascii}${port}${path}${url.search}`,
      domains: isIp ? [host.ascii] : domainChain(host.ascii, registrableDomain),
      isIp,
    },
  };
}

/** `a.b.example.com` → `a.b.example.com`, `b.example.com`, `example.com`; never the suffix. */
function domainChain(host: string, registrable: string | null): string[] {
  if (registrable === null || !host.endsWith(registrable)) return [host];
  const out = [host];
  let rest = host;
  while (rest !== registrable) {
    rest = rest.slice(rest.indexOf('.') + 1);
    out.push(rest);
  }
  return out;
}

export type ListEntry = { kind: 'url' | 'domain'; key: string } | { kind: 'invalid' };

/**
 * One line of a list: `null` for a comment or a blank line, `invalid` for what cannot be read (it
 * is counted, never half-read), or its key.
 */
export function listEntryKey(line: string, format: ReputationFormat): ListEntry | null {
  const text = line.trim();
  if (text === '' || text.startsWith('#')) return null;
  if (text.length > MAX_ENTRY_LENGTH) return { kind: 'invalid' };
  if (format === 'domain-lines') {
    if (/[/?#@\s]/.test(text)) return { kind: 'invalid' };
    const keys = reputationKeys(`http://${text}/`);
    return keys.ok ? { kind: 'domain', key: keys.value.domains[0] ?? '' } : { kind: 'invalid' };
  }
  const keys = reputationKeys(text);
  return keys.ok ? { kind: 'url', key: keys.value.url } : { kind: 'invalid' };
}
