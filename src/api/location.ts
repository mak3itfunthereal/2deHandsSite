import { parsePdokPoint } from "../utils/location";

/**
 * Find Dutch places with PDOK Locatieserver (free Dutch government API, no key needed).
 * https://api.pdok.nl/bzk/locatieserver/search/v3_1/
 *
 * Only the frontend uses this, to turn "Utrecht" or "3511" into coordinates.
 * The backend does the real distance filtering later (work item 517).
 */

const PDOK = "https://api.pdok.nl/bzk/locatieserver/search/v3_1";

export type Place = {
  city: string;
  postcode: string;
  lat: number;
  lon: number;
};

type PdokDoc = {
  woonplaatsnaam?: string;
  gemeentenaam?: string;
  postcode?: string;
  weergavenaam?: string;
  centroide_ll?: string;
};

async function pdok(path: string, params: Record<string, string>): Promise<PdokDoc[]> {
  const url = new URL(`${PDOK}/${path}`);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  const response = await fetch(url);
  if (!response.ok) throw new Error(`PDOK request failed (${response.status})`);
  const data = (await response.json()) as { response?: { docs?: PdokDoc[] } };
  return data.response?.docs ?? [];
}

function cityName(doc: PdokDoc, fallback = ""): string {
  return doc.woonplaatsnaam || doc.gemeentenaam || doc.weergavenaam?.split(",")[0] || fallback;
}

/**
 * Search a Dutch city ("Utrecht") or postcode ("3511" / "3511 AB").
 * Returns null when nothing was found.
 */
export async function searchDutchPlace(query: string): Promise<Place | null> {
  const q = query.trim();
  const isPostcode = /^\d/.test(q);
  const [doc] = await pdok("free", {
    q,
    rows: "1",
    fq: `type:${isPostcode ? "postcode" : "woonplaats"}`,
  });
  const point = parsePdokPoint(doc?.centroide_ll);
  if (!doc || !point) return null;
  return {
    city: cityName(doc, q),
    postcode: doc.postcode || (isPostcode ? q.toUpperCase() : ""),
    ...point,
  };
}

/** Find the name of the Dutch town at these coordinates (used for "my current location"). */
export async function cityAt(lat: number, lon: number): Promise<string | null> {
  const [doc] = await pdok("reverse", {
    lat: String(lat),
    lon: String(lon),
    type: "woonplaats",
    rows: "1",
    fl: "woonplaatsnaam,gemeentenaam,weergavenaam",
  });
  return doc ? cityName(doc) || null : null;
}
