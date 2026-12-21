// Google Search Console API via an OAuth refresh token (read-only scope).

export type GscEnv = { clientId: string; clientSecret: string; refreshToken: string };

export function gscEnvFromProcess(): GscEnv | null {
  const clientId = process.env.GSC_CLIENT_ID ?? "";
  const clientSecret = process.env.GSC_CLIENT_SECRET ?? "";
  const refreshToken = process.env.GSC_REFRESH_TOKEN ?? "";
  if (!clientId || !clientSecret || !refreshToken) return null;
  return { clientId, clientSecret, refreshToken };
}

export class GscClient {
  private accessToken = "";

  constructor(private env: GscEnv) {}

  private async token(): Promise<string> {
    if (this.accessToken) return this.accessToken;
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.env.clientId,
        client_secret: this.env.clientSecret,
        refresh_token: this.env.refreshToken,
        grant_type: "refresh_token",
      }),
    });
    const body = (await res.json()) as { access_token?: string; error?: string; error_description?: string };
    if (!res.ok || !body.access_token) {
      throw new Error(`Google sign-in failed: ${body.error ?? res.status} ${body.error_description ?? ""}`.trim());
    }
    this.accessToken = body.access_token;
    return this.accessToken;
  }

  private async request<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
    const res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${await this.token()}`,
        "Content-Type": "application/json",
      },
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
    const body = (await res.json()) as T & { error?: { message?: string } };
    if (!res.ok) throw new Error(`Search Console API ${res.status}: ${body.error?.message ?? ""}`);
    return body;
  }

  async listSites(): Promise<{ siteUrl: string; permissionLevel: string }[]> {
    const r = await this.request<{ siteEntry?: { siteUrl: string; permissionLevel: string }[] }>(
      "https://searchconsole.googleapis.com/webmasters/v3/sites",
    );
    return r.siteEntry ?? [];
  }

  async searchAnalytics(
    property: string,
    query: { startDate: string; endDate: string; dimensions: string[]; rowLimit?: number },
  ): Promise<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[]> {
    const r = await this.request<{ rows?: { keys: string[]; clicks: number; impressions: number; ctr: number; position: number }[] }>(
      `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/searchAnalytics/query`,
      { method: "POST", body: { rowLimit: 250, ...query } },
    );
    return r.rows ?? [];
  }

  async inspectUrl(property: string, url: string) {
    const r = await this.request<{
      inspectionResult?: {
        indexStatusResult?: {
          verdict?: string;
          coverageState?: string;
          lastCrawlTime?: string;
          googleCanonical?: string;
          robotsTxtState?: string;
          pageFetchState?: string;
        };
      };
    }>("https://searchconsole.googleapis.com/v1/urlInspection/index:inspect", {
      method: "POST",
      body: { inspectionUrl: url, siteUrl: property },
    });
    const s = r.inspectionResult?.indexStatusResult ?? {};
    return {
      url,
      verdict: s.verdict ?? "UNKNOWN",
      coverageState: s.coverageState ?? "unknown",
      lastCrawlTime: s.lastCrawlTime ?? null,
      pageFetchState: s.pageFetchState ?? null,
    };
  }

  async listSitemaps(property: string) {
    const r = await this.request<{
      sitemap?: { path: string; lastSubmitted?: string; lastDownloaded?: string; isPending?: boolean; errors?: string; warnings?: string; contents?: { submitted?: string; indexed?: string }[] }[];
    }>(`https://searchconsole.googleapis.com/webmasters/v3/sites/${encodeURIComponent(property)}/sitemaps`);
    return (r.sitemap ?? []).map((s) => ({
      path: s.path,
      lastSubmitted: s.lastSubmitted ?? null,
      lastDownloaded: s.lastDownloaded ?? null,
      isPending: s.isPending ?? false,
      errors: Number(s.errors ?? 0),
      warnings: Number(s.warnings ?? 0),
      submittedUrls: Number(s.contents?.[0]?.submitted ?? 0),
    }));
  }
}
