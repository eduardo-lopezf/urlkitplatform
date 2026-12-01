/**
 * The four mails of the accounts (006, contracts/api-account.md, "Correos"), in Spanish and English.
 * Only what access and the safety of the account need (FR-055): no remote images, no tracking
 * links, nothing commercial. The HTML part is plain markup built from escaped values.
 */
import type { MailMessage } from './mailer.ts';

export type MailLang = 'es' | 'en';

const escape = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const html = (paragraphs: string[]) =>
  `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5">${paragraphs
    .map((p) => `<p>${p}</p>`)
    .join('')}</body></html>`;

/** Sign-in: the code and the link, which cancel each other (FR-002). */
export function signInMail(to: string, lang: MailLang, code: string, link: string): MailMessage {
  const es = lang === 'es';
  const lines = es
    ? [
        `Tu código para entrar en URL Pocket Knife es ${code}.`,
        `También puedes abrir este enlace y pulsar «Entrar»: ${link}`,
        'El código y el enlace valen 15 minutos y sirven una sola vez. Si no lo pediste, ignora este correo: sin el código nadie puede entrar.',
      ]
    : [
        `Your code to sign in to URL Pocket Knife is ${code}.`,
        `You can also open this link and press "Sign in": ${link}`,
        'The code and the link are valid for 15 minutes and work only once. If you did not ask for it, ignore this mail: without the code nobody can sign in.',
      ];
  return {
    to,
    subject: es ? `Tu código de URL Pocket Knife: ${code}` : `Your URL Pocket Knife code: ${code}`,
    text: lines.join('\n\n'),
    html: html([
      escape(lines[0] ?? ''),
      `${escape(es ? 'También puedes abrir este enlace y pulsar «Entrar»:' : 'You can also open this link and press "Sign in":')} <a href="${escape(link)}">${escape(link)}</a>`,
      escape(lines[2] ?? ''),
    ]),
  };
}

/** The code that confirms a new address (FR-007). */
export function emailChangeMail(to: string, lang: MailLang, code: string): MailMessage {
  const es = lang === 'es';
  const lines = es
    ? [
        `Tu código para confirmar esta dirección en tu cuenta de URL Pocket Knife es ${code}.`,
        'Vale 15 minutos y sirve una sola vez. Si no lo pediste, ignora este correo.',
      ]
    : [
        `Your code to confirm this address for your URL Pocket Knife account is ${code}.`,
        'It is valid for 15 minutes and works only once. If you did not ask for it, ignore this mail.',
      ];
  return {
    to,
    subject: es ? `Confirma tu nueva dirección: ${code}` : `Confirm your new address: ${code}`,
    text: lines.join('\n\n'),
    html: html(lines.map(escape)),
  };
}

/**
 * The notice to the old address after a change (FR-007). In both languages: the account keeps no
 * language preference, and the old address may not be the one the person reads in that language.
 */
export function emailChangedMail(to: string): MailMessage {
  const lines = [
    'La dirección de tu cuenta de URL Pocket Knife ha cambiado y esta ya no sirve para entrar.',
    'Si no lo hiciste tú, alguien tenía una sesión abierta en tu cuenta: responde a este correo para que el equipo de URL Pocket Knife te ayude a recuperarla.',
    'The address of your URL Pocket Knife account has changed, and this one no longer signs you in.',
    'If you did not do it, someone had a session open on your account: reply to this mail so the URL Pocket Knife team can help you get it back.',
  ];
  return {
    to,
    subject:
      'La dirección de tu cuenta de URL Pocket Knife ha cambiado · Your URL Pocket Knife address has changed',
    text: lines.join('\n\n'),
    html: html(lines.map(escape)),
  };
}

/** The warning 30 days before deleting an unused account (FR-042), in both languages. */
export function inactivityMail(to: string, deletesOn: Date, signInUrl: string): MailMessage {
  const day = deletesOn.toISOString().slice(0, 10);
  const lines = [
    `Tu cuenta de URL Pocket Knife lleva casi dos años sin usarse y se borrará el ${day}, con su dirección y sus claves.`,
    `Si quieres conservarla, entra en ella antes de esa fecha o usa una de sus claves: ${signInUrl}`,
    'Si ya no la necesitas, no tienes que hacer nada.',
    `Your URL Pocket Knife account has not been used for almost two years and will be deleted on ${day}, with its address and its keys.`,
    `To keep it, sign in before that date or use one of its keys: ${signInUrl}`,
    'If you no longer need it, you do not have to do anything.',
  ];
  return {
    to,
    subject: `Tu cuenta de URL Pocket Knife se borrará el ${day} · Your URL Pocket Knife account will be deleted on ${day}`,
    text: lines.join('\n\n'),
    html: html(lines.map(escape)),
  };
}
