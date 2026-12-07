/**
 * The second barrier (egress-guard) drops the same IPv4 ranges the SSRF policy refuses, so neither
 * list can grow alone. infrastructure/check-selfhosted.sh then proves the rules really drop.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { IPV4_BLOCKED } from '../../src/inspect/ssrf.ts';

const script = readFileSync(
  fileURLToPath(new URL('../../../../infrastructure/egress/apply-rules.sh', import.meta.url)),
  'utf8',
);

describe('egress-guard rules', () => {
  it('drop exactly the IPv4 ranges of the SSRF policy', () => {
    const dropped = [...script.matchAll(/\b(\d{1,3}(?:\.\d{1,3}){3}\/\d{1,2})\b/g)].map(
      (m) => m[1],
    );
    const refused = IPV4_BLOCKED.map(([network, bits]) => `${network}/${bits}`);
    expect([...dropped].sort()).toEqual([...refused].sort());
  });
});
