/**
 * 017: a form a script of the page submits on load (research R2, R4). It is detected and reported,
 * never submitted (001 FR-033): submitting is an action, not a read. Only the `<form>` and `<base>`
 * tags are read, never the fields, whose names and values may carry tokens (FR-015, research R6).
 */
import {
  closing,
  decodeEntities,
  DEFINITION_START,
  HANDLER_START,
  NOSCRIPT,
  SCRIPT,
  scriptText,
  timerDelay,
} from './script.ts';

/** What the page submits on load; `index` places it in the page's JavaScript, `delay` in time. */
export type AutoSubmit = (
  { kind: 'form'; method: 'GET' | 'POST'; action: string | null } | { kind: 'unknown' }
) & {
  /** Position of the submit in the page's JavaScript, to compare it with a `location` assignment. */
  index: number;
  /** Seconds: 0 without a timer, the timer's literal delay, or `null` if it is not literal. */
  delay: number | null;
};

interface FormTag {
  id: string | null;
  name: string | null;
  action: string | null;
  method: string | null;
  target: string | null;
}

const COMMENT = /<!--[\s\S]*?-->/g;
const FORM_TAG = /<form\b([^>]*)>/gi;
const BASE_TAG = /<base\b([^>]*)>/i;
const BODY_ONLOAD = /<body\b[^>]*?\sonload\s*=\s*(?:"([^"]*)"|'([^']*)')/i;
const CREATES_FORM = /createElement\(\s*(["'\x60])form\1\s*\)/i;
const SUBMIT_CALL = /\.(submit|requestSubmit)\s*\(/g;

/** The value of an attribute of a tag, entities decoded; `''` if present but empty. */
function attribute(attributes: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(
    attributes,
  );
  return m ? decodeEntities(m[1] ?? m[2] ?? m[3] ?? '') : null;
}

/**
 * The start of a load handler: `window.onload = function () {` or
 * `addEventListener("load" | "DOMContentLoaded", () => {`. It runs on load with nobody doing
 * anything, so a submit inside it counts (research R2).
 */
const LOAD_START =
  /(?:\.onload\s*=|addEventListener\(\s*(["'\x60])(?:load|DOMContentLoaded)\1\s*,)\s*(?:async\s+)?(?:function\b[^{}]*|(?:\([^()]*\)|[\w$]+)\s*=>\s*)$/;

/** Whether the code at `index` runs on load: no enclosing block is a non-load handler or a definition. */
function runsOnLoad(code: string, index: number): boolean {
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    if (code[i] === '}') depth++;
    else if (code[i] === '{') {
      if (depth > 0) {
        depth--;
        continue;
      }
      const before = code.slice(Math.max(0, i - 200), i);
      if (LOAD_START.test(before)) continue;
      if (HANDLER_START.test(before) || DEFINITION_START.test(before)) return false;
    }
  }
  return true;
}

/** The expression a `.submit(` is called on: identifiers, dots, and bracket or call groups. */
function receiver(code: string, dot: number): string {
  let i = dot - 1;
  while (i >= 0) {
    const c = code[i]!;
    if (c === ')' || c === ']') {
      const open = c === ')' ? '(' : '[';
      let depth = 0;
      for (; i >= 0; i--) {
        if (code[i] === c) depth++;
        else if (code[i] === open && --depth === 0) break;
      }
      i--;
    } else if (/[\w$.]/.test(c)) i--;
    else break;
  }
  return code.slice(i + 1, dot);
}

type Target = { by: 'index'; index: number } | { by: 'key'; key: string; idOnly?: boolean };

/** The form an expression names without running code, or `null` if it cannot be told. */
function named(expression: string): Target | null {
  const e = expression.replace(/\s+/g, '');
  let m: RegExpExecArray | null;
  if ((m = /^document\.forms\[(\d+)\]$/.exec(e))) return { by: 'index', index: Number(m[1]) };
  if ((m = /^document\.forms\[(["'\x60])([^"'\x60]+)\1\]$/.exec(e)))
    return { by: 'key', key: m[2]! };
  if ((m = /^document\.forms\.([\w$]+)$/.exec(e))) return { by: 'key', key: m[1]! };
  if ((m = /^document\.getElementById\((["'\x60])([^"'\x60]+)\1\)$/.exec(e)))
    return { by: 'key', key: m[2]!, idOnly: true };
  if ((m = /^document\.querySelector\((["'\x60])#([\w-]+)\1\)$/.exec(e)))
    return { by: 'key', key: m[2]!, idOnly: true };
  if (/^document\.querySelector\((["'\x60])form\1\)$/.test(e)) return { by: 'index', index: 0 };
  if ((m = /^document\.([\w$]+)$/.exec(e)) && !['forms', 'body', 'documentElement'].includes(m[1]!))
    return { by: 'key', key: m[1]! };
  return null;
}

/** What a bare variable was assigned before `index`, if anything. */
function assigned(code: string, variable: string, index: number): string | null {
  const pattern = new RegExp(
    `(?<![\\w$.])${variable.replace('$', '\\$')}\\s*=(?!=)\\s*([^;\\n]+)`,
    'g',
  );
  let last: string | null = null;
  for (const m of code.slice(0, index).matchAll(pattern)) last = m[1]!;
  if (last === null) return null;
  // `var e = document.forms[0], n = …`: the value ends at the first comma outside any bracket.
  let level = 0;
  for (let i = 0; i < last.length; i++) {
    const c = last[i]!;
    if ('([{'.includes(c)) level++;
    else if (')]}'.includes(c)) level--;
    else if (c === ',' && level === 0) return last.slice(0, i).trim();
  }
  return last.trim();
}

/** Where a form would send the browser, as the HTML form submission algorithm resolves it. */
function resolveAction(form: FormTag, base: string, pageUrl: string): string | null {
  const page = new URL(pageUrl);
  page.hash = '';
  if (form.action === null || form.action.trim() === '') return page.href;
  try {
    const url = new URL(form.action.trim(), base);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * The first form the page submits on load (research R2, R4), or `null`. A submit whose form can
 * only be told by running code is reported without an address (FR-013).
 */
export function detectAutoSubmit(pageUrl: string, html: string | null): AutoSubmit | null {
  if (!html) return null;
  const markup = html.replace(COMMENT, '').replace(NOSCRIPT, '').replace(SCRIPT, '');
  const forms: FormTag[] = [...markup.matchAll(FORM_TAG)].map(([, attrs = '']) => ({
    id: attribute(attrs, 'id'),
    name: attribute(attrs, 'name'),
    action: attribute(attrs, 'action'),
    method: attribute(attrs, 'method'),
    target: attribute(attrs, 'target'),
  }));
  // The onload attribute of <body> runs at load, after the inline scripts.
  const onload = BODY_ONLOAD.exec(markup);
  const code = [scriptText(html), onload ? decodeEntities(onload[1] ?? onload[2] ?? '') : '']
    .filter(Boolean)
    .join('\n');
  if (!code || (forms.length === 0 && !CREATES_FORM.test(code))) return null;

  const baseHref = attribute(BASE_TAG.exec(markup)?.[1] ?? '', 'href');
  let base = pageUrl;
  try {
    if (baseHref) base = new URL(baseHref, pageUrl).href;
  } catch {
    // An unusable <base> is ignored, as browsers do.
  }

  for (const call of code.matchAll(SUBMIT_CALL)) {
    const open = call.index + call[0].length - 1;
    const end = closing(code, open);
    const args = end < 0 ? '' : code.slice(open + 1, end).trim();
    // `submit()` takes no argument: jQuery's `.submit(handler)` registers a handler, never submits.
    if (call[1] === 'submit' && args !== '') continue;
    const expression = receiver(code, call.index);
    if (!expression) continue;
    const start = call.index - expression.length;
    if (!runsOnLoad(code, start)) continue;
    const delay = timerDelay(code, start);
    const at = { index: start, delay: delay === undefined ? 0 : delay };

    let target = named(expression);
    if (!target && /^[\w$]+$/.test(expression)) {
      const value = assigned(code, expression, start);
      target = value ? named(value) : null;
    }
    const t = target;
    const form = !t
      ? undefined
      : t.by === 'index'
        ? forms[t.index]
        : forms.find((f) => f.id === t.key || (!t.idOnly && f.name === t.key));
    if (!form) {
      if (forms.length === 0 && !CREATES_FORM.test(code)) continue;
      return { kind: 'unknown', ...at };
    }
    const method = (form.method ?? '').trim().toLowerCase();
    if (method === 'dialog') continue;
    const frame = (form.target ?? '').trim().toLowerCase();
    if (frame !== '' && !['_self', '_top', '_parent'].includes(frame)) continue;
    return {
      kind: 'form',
      method: method === 'post' ? 'POST' : 'GET',
      action: resolveAction(form, base, pageUrl),
      ...at,
    };
  }
  return null;
}
