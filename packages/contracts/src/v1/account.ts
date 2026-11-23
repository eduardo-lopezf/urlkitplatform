/**
 * Accounts and self-service (006, contracts/api-account.md). The web's own API: it uses a session
 * token (`accountSession`), never an API key, and a session is never valid on the tools.
 */
import { z } from './common.ts';

const Lang = z.enum(['es', 'en']);
/** An address as the person types it; normalized by the API (lower case, trimmed). */
const Email = z.string().trim().min(3).max(254).email();

export const SignInRequest = z
  .object({ email: Email, lang: Lang.default('es') })
  .openapi('SignInRequest');

export const ChallengeSchema = z
  .object({ challengeId: z.uuid(), expiresAt: z.iso.datetime() })
  .openapi('Challenge', {
    description:
      'Reto de un solo uso. Se responde igual tenga la dirección cuenta o no: nunca revela si existe.',
  });

export const VerifyRequest = z
  .union([
    z.object({ challengeId: z.uuid(), code: z.string().regex(/^\d{6}$/) }),
    z.object({ link: z.string().min(20).max(200) }),
  ])
  .openapi('VerifyRequest', {
    description:
      'El código de 6 cifras del correo con su `challengeId`, o el token del enlace del correo. Usar uno anula el otro.',
  });

export const BucketLimitSchema = z.object({
  bucket: z.string(),
  hour: z.number().int().optional(),
  day: z.number().int().optional(),
  remaining: z.number().int(),
  resetSeconds: z.number().int(),
});

export const AccountSchema = z
  .object({
    email: z.string(),
    createdAt: z.iso.datetime(),
    organization: z.object({
      id: z.uuid(),
      name: z.string(),
      status: z.enum(['active', 'inactive']),
      plan: z.string(),
    }),
    limits: z.array(BucketLimitSchema),
    batch: z
      .object({
        itemsPerDay: z.number().int(),
        itemsPerBatch: z.number().int(),
        concurrentBatches: z.number().int(),
        remainingToday: z.number().int(),
      })
      .optional(),
    maxActiveKeys: z.number().int(),
  })
  .openapi('Account');

export const SessionSchema = z
  .object({ session: z.string().regex(/^uks_/), account: AccountSchema })
  .openapi('AccountSession', {
    description:
      'El token de sesión, para la cabecera `Authorization: Bearer` de `/v1/account`. Caduca tras 30 días sin uso.',
  });

export const AccountKeySchema = z
  .object({ id: z.string(), createdAt: z.iso.datetime(), revokedAt: z.iso.datetime().optional() })
  .openapi('AccountKey');

export const AccountKeyListSchema = z
  .object({ keys: z.array(AccountKeySchema) })
  .openapi('AccountKeyList');

export const CreatedKeySchema = z
  .object({ id: z.string(), key: z.string().regex(/^uk_/), createdAt: z.iso.datetime() })
  .openapi('CreatedKey', { description: 'La clave completa se muestra solo en esta respuesta.' });

export const RevokedKeySchema = z
  .object({ id: z.string(), revokedAt: z.iso.datetime() })
  .openapi('RevokedKey');

export const KeyIdParamSchema = z.object({ id: z.string().min(1).max(64) });

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const UsageQuerySchema = z.object({ from: Day.optional(), to: Day.optional() });

export const UsageSchema = z
  .object({
    rows: z.array(
      z.object({ day: Day, keyId: z.string(), bucket: z.string(), count: z.number().int() }),
    ),
    total: z.number().int(),
  })
  .openapi('AccountUsage');

export const EmailChangeRequest = z
  .object({ email: Email, lang: Lang.default('es') })
  .openapi('EmailChangeRequest');

export const EmailChangeVerifyRequest = z
  .object({ challengeId: z.uuid(), code: z.string().regex(/^\d{6}$/) })
  .openapi('EmailChangeVerifyRequest');

export const DeleteAccountRequest = z
  .object({ confirm: z.string().min(1).max(254) })
  .openapi('DeleteAccountRequest', {
    description: 'La dirección de la cuenta, escrita como confirmación.',
  });
