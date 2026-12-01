/**
 * SMTP delivery of the account mails (006/T016, research R3), against the Mailpit of development and
 * CI. Runs only with SMTP_URL and MAILPIT_URL; in CI both are required.
 */
import { randomBytes } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createSmtpMailer } from '../../src/account/mail/mailer.ts';
import { signInMail } from '../../src/account/mail/templates.ts';
import { skipUnless } from '../requires.ts';

const SMTP_URL = process.env.SMTP_URL;
const MAILPIT_URL = process.env.MAILPIT_URL;

interface Summary {
  ID: string;
}

async function waitFor(to: string): Promise<{ Text: string; HTML: string; Subject: string }> {
  for (let i = 0; i < 50; i += 1) {
    const search = (await (
      await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)
    ).json()) as { messages: Summary[] };
    const found = search.messages[0];
    if (found)
      return (await (await fetch(`${MAILPIT_URL}/api/v1/message/${found.ID}`)).json()) as {
        Text: string;
        HTML: string;
        Subject: string;
      };
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('the mail never arrived');
}

describe.skipIf(skipUnless(Boolean(SMTP_URL && MAILPIT_URL), 'SMTP_URL and MAILPIT_URL'))(
  'SMTP mail (006)',
  () => {
    it('delivers a sign-in mail with its code and its link, and logs nothing', async () => {
      const to = `t-${randomBytes(6).toString('hex')}@example.com`;
      const link = `http://localhost:4321/es/account/sign-in#t=${randomBytes(32).toString('base64url')}`;
      const write = vi.spyOn(process.stdout, 'write');
      const mailer = createSmtpMailer({
        url: SMTP_URL ?? '',
        from: 'URL Pocket Knife <no-reply@localhost>',
      });
      await mailer.send(signInMail(to, 'es', '483920', link));
      const logged = write.mock.calls.map(([chunk]) => String(chunk)).join('');
      write.mockRestore();
      const mail = await waitFor(to);
      expect(mail.Subject).toContain('483920');
      expect(mail.Text).toContain('483920');
      expect(mail.Text).toContain(link);
      expect(mail.HTML).toContain(`href="${link}"`);
      expect(mail.HTML).not.toMatch(/<img|<script/i);
      expect(logged).not.toContain('483920');
      expect(logged).not.toContain(to);
    });
  },
);

describe('SMTP_URL (006, research R3)', () => {
  it('reads host, port, TLS and credentials, with timeouts', async () => {
    const { smtpOptions } = await import('../../src/account/mail/mailer.ts');
    expect(smtpOptions('smtp://localhost:1025')).toMatchObject({
      host: 'localhost',
      port: 1025,
      secure: false,
    });
    expect(smtpOptions('smtps://u%40x:p%3Aw@mail.example.com')).toMatchObject({
      host: 'mail.example.com',
      port: 465,
      secure: true,
      auth: { user: 'u@x', pass: 'p:w' },
      connectionTimeout: 5000,
    });
    expect(smtpOptions('smtp://mail.example.com')).toMatchObject({ port: 587, secure: false });
    expect(() => smtpOptions('http://mail.example.com')).toThrow();
  });
});
