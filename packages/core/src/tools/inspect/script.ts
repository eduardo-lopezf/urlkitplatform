/**
 * Reading a page's JavaScript and HTML without executing anything (001 FR-033): shared by Redirect
 * Inspector's redirect detection (`logic.ts`) and the form submitted on load (`form.ts`, 017). Moved
 * here from `logic.ts` unchanged, so both can use it without a circular import.
 */

/** `<noscript>` content: a browser with scripts enabled, as the person's is, never applies it. */
export const NOSCRIPT = /<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>/gi;

/**
 * The start of a function body registered as an event handler: `x.onclick = function () {`,
 * `addEventListener("click", () => {` or jQuery's `.on("click", function () {`.
 */
export const HANDLER_START =
  /(?:\.on[a-z]+\s*=|(?:addEventListener|\.on)\(\s*(["'\x60])[\w:. -]+\1\s*,)\s*(?:async\s+)?(?:function\b[^{}]*|(?:\([^()]*\)|[\w$]+)\s*=>\s*)$/;

/**
 * The start of the body of a function that is only defined there: a declaration `function f() {`,
 * a function or an arrow assigned with `=` or as a property with `:`, or a method `m() {`. It runs
 * when something calls it, which only executing the script would tell (013 FR-030, precised on
 * 2026-12-12). An IIFE or a function passed as an argument (a timer, a promise) is not one.
 */
export const DEFINITION_START = new RegExp(
  [
    String.raw`(?:^|[;{}\n])\s*(?:async\s+)?function\b\s*\*?\s*[\w$]+\s*\([^()]*\)\s*$`,
    String.raw`(?<![=!<>])[=:]\s*(?:async\s+)?(?:function\b\s*\*?\s*[\w$]*\s*\([^()]*\)|(?:\([^()]*\)|[\w$]+)\s*=>)\s*$`,
    String.raw`(?:^|[,{;}\n])\s*(?:(?:async|static|get|set)\s+)*(?!(?:if|for|while|switch|catch|with|function|return)\b)[\w$]+\s*\([^()]*\)\s*$`,
  ].join('|'),
);

/**
 * Whether the code at `index` is inside a block that `start` opens: walking back, some block that
 * is still open there begins with it.
 */
export function inBlock(code: string, index: number, start: RegExp): boolean {
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    if (code[i] === '}') depth++;
    else if (code[i] === '{') {
      if (depth > 0) depth--;
      else if (start.test(code.slice(Math.max(0, i - 200), i))) return true;
    }
  }
  return false;
}

/**
 * First match of a global pattern that runs on load: outside any event handler, whose code runs
 * on a click, and, with `definitions`, outside any function that is only defined.
 */
export const onLoad = (code: string, pattern: RegExp, definitions = false) =>
  [...code.matchAll(pattern)].find(
    (m) =>
      !inBlock(code, m.index, HANDLER_START) &&
      !(definitions && inBlock(code, m.index, DEFINITION_START)),
  );

/** Script elements, including one left open by the read limit. */
export const SCRIPT = /<script\b([^>]*)>([\s\S]*?)(?:<\/script\s*>|$)/gi;
const SCRIPT_TYPE = /\btype\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i;
const JS_TYPE = /^(?:|module|(?:text|application)\/(?:x-)?(?:java|ecma)script)$/i;

/** The JavaScript of a document: the content of its executable `<script>` elements only. */
export function scriptText(html: string): string {
  const parts: string[] = [];
  for (const [, attributes = '', body = ''] of html.matchAll(SCRIPT)) {
    const type = SCRIPT_TYPE.exec(attributes);
    if (JS_TYPE.test((type?.[1] ?? type?.[2] ?? type?.[3] ?? '').trim())) parts.push(body);
  }
  return parts.join('\n');
}

const NAMED_ENTITIES: Record<string, string> = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' };

export function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d+)|#x([0-9a-f]+)|(amp|quot|apos|lt|gt));/gi,
    (match, dec?: string, hex?: string, name?: string) => {
      if (name) return NAMED_ENTITIES[name.toLowerCase()] ?? match;
      const code = dec ? Number(dec) : parseInt(hex ?? '', 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : match;
    },
  );
}

/** Index of the bracket that closes the one opened at `open`, or -1. */
export function closing(code: string, open: number): number {
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  const stack: string[] = [];
  for (let i = open; i < code.length; i++) {
    const c = code[i]!;
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === stack.at(-1)) {
      stack.pop();
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

/**
 * The delay of the innermost `setTimeout(…, ms)` whose call encloses `index`: `undefined` if none,
 * seconds if the delay is a literal number, `null` otherwise.
 */
export function timerDelay(code: string, index: number): number | null | undefined {
  let depth = 0;
  for (let i = index - 1; i >= 0; i--) {
    const c = code[i];
    if (c === ')') depth++;
    else if (c === '(') {
      if (depth > 0) {
        depth--;
        continue;
      }
      if (!/setTimeout\s*$/.test(code.slice(Math.max(0, i - 30), i))) continue;
      const end = closing(code, i);
      if (end < 0) return null;
      // The arguments at the top level of the call: the delay is the second one.
      const args: string[] = [];
      let level = 0;
      let from = i + 1;
      for (let j = i + 1; j < end; j++) {
        const ch = code[j]!;
        if ('([{'.includes(ch)) level++;
        else if (')]}'.includes(ch)) level--;
        else if (ch === ',' && level === 0) {
          args.push(code.slice(from, j));
          from = j + 1;
        }
      }
      args.push(code.slice(from, end));
      const ms = args[1]?.trim() ?? '0';
      return /^\d+$/.test(ms) ? Number(ms) / 1000 : null;
    }
  }
  return undefined;
}
