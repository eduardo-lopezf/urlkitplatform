// Seeded fixture (007, research R2): the one module besides the account islands allowed to read the
// account session, when a confirmed save calls it.
import { sessionToken } from './account-session.ts';

export const saveToHistory = () => sessionToken();
