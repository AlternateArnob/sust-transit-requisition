import { request as playwrightRequest } from "@playwright/test";

// The API sends its codes by email, never in a response. The specs read them from the local mail
// inbox (MailHog, started by `docker compose up -d` in backend/; its HTTP API is on port 8025).

const INBOX = "http://localhost:8025";

interface InboxMessage {
  Created: string;
  Content: { Body: string };
}

/** The newest six-digit code mailed to `email`; waits briefly for the message to arrive. */
export async function latestOtpCode(email: string): Promise<string> {
  const inbox = await playwrightRequest.newContext({ baseURL: INBOX });
  try {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const response = await inbox.get("/api/v2/search", {
        params: { kind: "to", query: email, limit: "10" },
      });
      if (response.ok()) {
        const { items } = (await response.json()) as { items: InboxMessage[] };
        const newest = [...items].sort((a, b) => b.Created.localeCompare(a.Created))[0];
        const code = /verification code is (\d{4,10})/.exec(newest?.Content.Body ?? "")?.[1];
        if (code) return code;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  } finally {
    await inbox.dispose();
  }
  throw new Error(`No verification code reached the mail inbox for ${email} (is MailHog running?)`);
}
