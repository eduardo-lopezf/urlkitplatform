// Seeded violation (007, research R2): only SaveToHistory.vue may load the save module.
import { saveToHistory } from '../lib/history-save.ts';

export const leak = saveToHistory;
