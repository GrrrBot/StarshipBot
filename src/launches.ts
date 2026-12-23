export type UpcomingLaunch = {
  id: string;
  name: string;
  net: string; // ISO date
  status: string;
  pad?: string;
  url?: string;
};

export async function fetchUpcomingStarships(limit = 5): Promise<UpcomingLaunch[]> {
  try {
    const url =
      "https://ll.thespacedevs.com/2.2.0/launch/upcoming/?search=Starship&limit=" +
      limit +
      "&ordering=net";
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{
        id: string;
        name: string;
        net: string;
        status?: { name?: string };
        pad?: { name?: string };
        url?: string;
      }>;
    };
    return (data.results || [])
      .filter((l) => l.name.toLowerCase().includes("starship"))
      .map((l) => ({
        id: l.id,
        name: l.name,
        net: l.net,
        status: l.status?.name || "TBD",
        pad: l.pad?.name,
        url: l.url,
      }));
  } catch {
    return [];
  }
}
