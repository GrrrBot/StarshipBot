export type PlaceMatch = {
  name: string;
  lat: number;
  lon: number;
};

type GeoResult = {
  name?: string;
  admin1?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
};

/** Free Open-Meteo geocoding (no API key, CORS enabled). Returns up to `count` matches. */
export async function searchPlaces(query: string, count = 5): Promise<PlaceMatch[]> {
  const url =
    "https://geocoding-api.open-meteo.com/v1/search?name=" +
    encodeURIComponent(query) +
    "&count=" +
    count +
    "&language=en&format=json";
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error("Place search failed (" + res.status + ")");
    const data = (await res.json()) as { results?: GeoResult[] };
    return (data.results || [])
      .filter((r) => typeof r.latitude === "number" && typeof r.longitude === "number")
      .map((r) => ({
        name: [r.name, r.admin1, r.country].filter((x) => !!x).join(", "),
        lat: r.latitude as number,
        lon: r.longitude as number,
      }));
  } finally {
    window.clearTimeout(timer);
  }
}
