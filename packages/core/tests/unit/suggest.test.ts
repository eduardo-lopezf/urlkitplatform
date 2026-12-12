import { describe, expect, it } from 'vitest';
import { suggestTool as suggest } from '../../src/tools/suggest.ts';
import { catalog } from '../fixtures/catalog.ts';

// Synthetic shorteners: the real list is catalog data (011 research R12).
const rules = catalog({ shorteners: ['bit.ly', 't.co', 'tinyurl.com', 'lnkd.in', 'bitly.com'] });
const suggestTool = (text: string) => suggest(text, rules);

describe('suggestTool (home input)', () => {
  it('suggests the cleaner for one URL', () => {
    expect(suggestTool('https://ejemplo.com/?utm_source=x')).toEqual({
      tool: 'clean',
      urls: ['https://ejemplo.com/?utm_source=x'],
    });
  });

  it('suggests the diff for two URLs', () => {
    expect(suggestTool('https://a.example/1\nhttps://a.example/2')).toEqual({
      tool: 'diff',
      urls: ['https://a.example/1', 'https://a.example/2'],
    });
  });

  it('suggests the inspector for known shorteners', () => {
    for (const url of [
      'https://bit.ly/3abc',
      'http://t.co/xyz',
      'tinyurl.com/abc',
      'https://lnkd.in/e123',
    ]) {
      expect(suggestTool(url)?.tool, url).toBe('inspect');
    }
    expect(suggestTool('https://bitly.com.ejemplo.com/x')?.tool).toBe('clean');
    expect(suggest('https://bit.ly/3abc', catalog())?.tool).toBe('clean');
  });

  it('returns null for empty input and keeps unparseable input for the cleaner to explain', () => {
    expect(suggestTool('   ')).toBeNull();
    expect(suggestTool('https://exa<mple.com')?.tool).toBe('clean');
  });
});
