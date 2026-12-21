// Sends transactional email through Cloudflare Email Sending's REST API.
// The from-address domain must be onboarded in the Cloudflare account.

export type EmailEnv = {
  accountId: string;
  apiToken: string;
  from: string;
  to: string;
};

export function emailEnvFromProcess(): EmailEnv | null {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
  const apiToken = process.env.CLOUDFLARE_API_TOKEN ?? "";
  const from = process.env.EMAIL_FROM ?? "";
  const to = process.env.EMAIL_TO ?? "";
  if (!accountId || !apiToken || !from || !to) return null;
  return { accountId, apiToken, from, to };
}

export async function sendEmail(
  env: EmailEnv,
  message: { subject: string; html: string; text: string },
): Promise<void> {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${env.accountId}/email/sending/send`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: { address: env.from, name: "SEO Machine" },
        to: env.to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    },
  );
  const body = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    errors?: unknown;
    result?: { permanent_bounces?: string[] };
  };
  if (!res.ok || !body.success) {
    throw new Error(`Cloudflare email send failed (${res.status}): ${JSON.stringify(body.errors)}`);
  }
  if (body.result?.permanent_bounces?.length) {
    throw new Error(`Email bounced: ${body.result.permanent_bounces.join(", ")}`);
  }
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Minimal shared layout so both emails look consistent in Gmail. */
export function emailLayout(title: string, bodyHtml: string): string {
  return `<!doctype html><html><body style="margin:0;padding:24px;background:#f6f6f6;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#1a1a1a">
<div style="max-width:600px;margin:0 auto;background:#fff;border-radius:12px;padding:28px">
<h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(title)}</h1>
${bodyHtml}
</div></body></html>`;
}

export function button(href: string, label: string, color = "#1a1a1a"): string {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:600;margin:4px 8px 4px 0">${escapeHtml(label)}</a>`;
}
