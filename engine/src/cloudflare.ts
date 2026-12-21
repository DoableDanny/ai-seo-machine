// Cloudflare zone analytics (GraphQL). Needs a token with Zone → Analytics: Read.

async function graphql<T>(apiToken: string, query: string): Promise<T> {
  const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const body = (await res.json()) as { data?: T; errors?: { message: string }[] | null };
  if (!res.ok || body.errors?.length || !body.data) {
    throw new Error(`Cloudflare analytics failed: ${body.errors?.map((e) => e.message).join("; ") ?? res.status}`);
  }
  return body.data;
}

// Page-like paths only: skip framework assets, Cloudflare internals and files.
function isPagePath(path: string): boolean {
  return !path.startsWith("/_next/") && !path.startsWith("/cdn-cgi/") && !/\.[a-z0-9]{2,5}$/i.test(path);
}

export type TrafficSummary = {
  days: { date: string; pageViews: number; uniques: number }[];
  topPages: { path: string; requests: number }[];
};

/** Last 7 days of human-ish traffic. Free plans keep about a week of adaptive data. */
export async function fetchTraffic(apiToken: string, zoneId: string): Promise<TrafficSummary> {
  const end = new Date();
  const start = new Date(end.getTime() - 7 * 24 * 3600 * 1000);
  const range = `datetime_geq:"${start.toISOString()}", datetime_lt:"${end.toISOString()}", requestSource:"eyeball"`;
  type Groups = { count: number; dimensions: Record<string, string> }[];
  const data = await graphql<{
    viewer: {
      zones: {
        days: { dimensions: { date: string }; sum: { pageViews: number }; uniq: { uniques: number } }[];
        pages: Groups;
      }[];
    };
  }>(
    apiToken,
    `{ viewer { zones(filter:{zoneTag:"${zoneId}"}) {
      days: httpRequests1dGroups(limit:7, filter:{date_geq:"${start.toISOString().slice(0, 10)}"}, orderBy:[date_ASC]) { dimensions { date } sum { pageViews } uniq { uniques } }
      pages: httpRequestsAdaptiveGroups(limit:200, filter:{${range}, edgeResponseStatus:200}, orderBy:[count_DESC]) { count dimensions { clientRequestPath } }
    } } }`,
  );
  const zone = data.viewer.zones[0];
  if (!zone) throw new Error("Cloudflare analytics: zone not found or not readable with this token");
  return {
    days: zone.days.map((d) => ({ date: d.dimensions.date, pageViews: d.sum.pageViews, uniques: d.uniq.uniques })),
    topPages: zone.pages
      .filter((g) => isPagePath(g.dimensions.clientRequestPath))
      .slice(0, 40)
      .map((g) => ({ path: g.dimensions.clientRequestPath, requests: g.count })),
  };
}
