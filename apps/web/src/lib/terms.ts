/**
 * Terms of service of the paid plan (009 FR-072, FR-073, research R13). `Eduardo López Franco` until the person
 * responsible approves the text: while it is, the web builds no terms page and shows no link to it.
 * Setting the date, together with the seller's name and contact address below, is what publishes
 * them (009/T047g). The person decided on 2026-12-21 to publish without a legal review first
 * (`specs/009-paid-plans/validation/terms-draft.md`).
 */
export const TERMS_EFFECTIVE: string | null = '2026-12-21';

/**
 * Who provides the service (section 1), as in the RFC, and where to write. They are public: the
 * page prints them. The physical address and phone are not written in this repository (person's
 * decision, 2026-12-20): they are in Stripe's public details and on its receipts.
 */
export const SELLER_NAME: string | null = 'Eduardo López Franco';
export const CONTACT_EMAIL: string | null = 'admin@urlpocketknife.com';
