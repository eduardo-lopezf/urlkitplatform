/** 011/T012: extracting links from a pasted message (research R3). */
import { describe, expect, it } from 'vitest';
import { extractLinks } from '../../../src/tools/check/extract.ts';
import { MAX_INPUT_LENGTH } from '../../../src/url/parse.ts';
import messages from '../../fixtures/check/messages.json' with { type: 'json' };

describe('extractLinks', () => {
  it.each(messages.map((m) => [m.id, m.text, m.expected] as const))('%s', (_id, text, expected) => {
    expect(extractLinks(text)).toEqual({ ok: true, value: expected });
  });

  it('accepts an input of exactly MAX_INPUT_LENGTH characters', () => {
    const url = 'https://a.example/';
    const text = url + 'x'.repeat(MAX_INPUT_LENGTH - url.length);
    const r = extractLinks(text);
    expect(r.ok && r.value.kind).toBe('one');
  });

  it('rejects an input over MAX_INPUT_LENGTH with url.too-long', () => {
    const r = extractLinks('x'.repeat(MAX_INPUT_LENGTH + 1));
    expect(r).toMatchObject({ ok: false, error: { code: 'url.too-long' } });
  });

  it('is deterministic', () => {
    for (const { text } of messages) expect(extractLinks(text)).toEqual(extractLinks(text));
  });
});
