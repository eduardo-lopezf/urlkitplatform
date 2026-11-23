/**
 * Outgoing mail of the accounts (006, research R3). Production and development use `SmtpMailer`
 * with `SMTP_URL` (the provider, or the development Mailpit); tests use `MemoryMailer`, which keeps
 * the messages so the code can be read without ever being logged (FR-053).
 */
import nodemailer from 'nodemailer';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  /** Rejects if the mail could not be handed to the server: the caller answers mail.unavailable. */
  send(message: MailMessage): Promise<void>;
}

/** Keeps every message; `failing` makes `send()` reject, as an unreachable server would. */
export class MemoryMailer implements Mailer {
  readonly sent: MailMessage[] = [];
  failing = false;

  async send(message: MailMessage) {
    if (this.failing) throw new Error('mail server unavailable');
    this.sent.push(message);
  }

  /** The last message sent to an address, for tests. */
  last(to: string): MailMessage | undefined {
    return [...this.sent].reverse().find((m) => m.to === to);
  }
}

/**
 * `SMTP_URL` is `smtp://[user:password@]host[:port]` (STARTTLS when the server offers it) or
 * `smtps://…` (TLS from the start). The timeouts keep a request from hanging on a slow server.
 */
export function smtpOptions(url: string) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'smtp:' && parsed.protocol !== 'smtps:')
    throw new Error('SMTP_URL must start with smtp:// or smtps://');
  const secure = parsed.protocol === 'smtps:';
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : secure ? 465 : 587,
    secure,
    ...(parsed.username
      ? {
          auth: {
            user: decodeURIComponent(parsed.username),
            pass: decodeURIComponent(parsed.password),
          },
        }
      : {}),
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10_000,
  };
}

export function createSmtpMailer({ url, from }: { url: string; from: string }): Mailer {
  const transport = nodemailer.createTransport(smtpOptions(url));
  return {
    async send({ to, subject, text, html }) {
      await transport.sendMail({ from, to, subject, text, html });
    },
  };
}
