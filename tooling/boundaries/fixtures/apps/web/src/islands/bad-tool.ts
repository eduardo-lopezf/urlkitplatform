// Seeded violation (006, FR-052): a tool island must never read the account session.
import { sessionToken } from '../lib/account-session.ts';

export const leak = sessionToken;
