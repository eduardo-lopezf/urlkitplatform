/**
 * Challenge pages (013 FR-020–FR-024, research R2): a response is a challenge only when it carries
 * a header its provider documents for that purpose, as data of the catalog. Never by the HTML: a
 * page with a verification widget can be the destination.
 */
import type { ChallengeMarker } from '../clean/catalog.ts';

/** The first marker of the catalog whose header carries one of its values, or `null`. */
export function findChallenge(
  headers: ReadonlyArray<readonly [string, string]>,
  markers: readonly ChallengeMarker[],
): ChallengeMarker | null {
  for (const marker of markers)
    for (const [name, value] of headers)
      if (
        name.toLowerCase() === marker.header &&
        marker.values.includes(value.trim().toLowerCase())
      )
        return marker;
  return null;
}
