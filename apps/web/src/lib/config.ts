/** Base URL of the API, fixed at build time. The local tools never call it to run (FR-006). */
export const API_URL: string =
  (import.meta.env.PUBLIC_API_URL as string | undefined) ?? 'http://localhost:8787';
