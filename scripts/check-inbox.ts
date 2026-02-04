import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

type InboxRelease = {
  artist: string;
  title: string;
  url: string;
  emailDescription: string;
  dateReceived: string;
  error?: string;
};

type State = {
  lastCheckedUid: number;
};

function printJson(value: unknown) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : JSON.stringify(err);
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function parseSubject(subjectRaw: string | undefined): { artist: string; title: string } {
  const subject = (subjectRaw ?? "").trim();
  // Try "New release from X: Title" first, then "New release from X"
  const m = /^New release from\s+(.+?)(?::\s+(.+))?$/i.exec(subject);
  if (!m) return { artist: "", title: "" };
  let artist = (m[1] ?? "").trim();
  // Strip trailing ", who brought you ..." suffix
  artist = artist.replace(/,\s+who brought you\s+.+$/i, "").trim();
  return { artist, title: (m[2] ?? "").trim() };
}

function decodeHtmlEntities(str: string): string {
  return str.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function stripTrackingParams(url: string): string {
  try {
    const u = new URL(url);
    u.search = "";
    return u.toString();
  } catch {
    return url.split("?")[0] || url;
  }
}

function extractBandcampUrlFromHtml(html: string): string {
  const bandcampLinkRe = /^https?:\/\/[^"']+\.bandcamp\.com\/(album|track)\/[^"']+/i;
  const hrefRe = /href\s*=\s*["']([^"']+)["']/gi;

  let match: RegExpExecArray | null;
  while ((match = hrefRe.exec(html))) {
    const href = decodeHtmlEntities(match[1] ?? "");
    if (href && bandcampLinkRe.test(href)) return stripTrackingParams(href);
  }
  return "";
}

function pickDescriptionFromCheerio(cheerio: any, html: string): string {
  const $ = cheerio.load(html);
  const candidates: string[] = [];
  $("p").each((_, el) => {
    const text = normalizeWhitespace($(el).text());
    if (!text) return;
    if (/bandcamp\.com/i.test(text)) return;
    if (/New release from/i.test(text)) return;
    candidates.push(text);
  });
  candidates.sort((a, b) => b.length - a.length);
  return candidates[0] ?? "";
}

async function readState(statePath: string): Promise<State> {
  try {
    const raw = await fs.readFile(statePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<State>;
    const lastCheckedUid = typeof parsed.lastCheckedUid === "number" ? parsed.lastCheckedUid : 0;
    return { lastCheckedUid };
  } catch {
    return { lastCheckedUid: 0 };
  }
}

async function writeState(statePath: string, state: State): Promise<void> {
  await fs.writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

async function main() {
  const host = process.env.IMAP_HOST ?? "imap.mail.me.com";
  const port = Number(process.env.IMAP_PORT ?? "993");
  const user = process.env.IMAP_USER;
  const pass = process.env.IMAP_PASS;

  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const statePath = path.resolve(__dirname, "..", "state.json");

  if (!user || !pass) {
    const now = new Date().toISOString();
    printJson([
      {
        artist: "",
        title: "",
        url: "",
        emailDescription: "",
        dateReceived: now,
        error: "Missing IMAP_USER or IMAP_PASS",
      },
    ] satisfies InboxRelease[]);
    return;
  }

  const state = await readState(statePath);

  const imapflowModule: any = await import("imapflow");
  const ImapFlow: any =
    imapflowModule.ImapFlow ?? imapflowModule.default?.ImapFlow ?? imapflowModule.default;

  const mailparserModule: any = await import("mailparser");
  const simpleParser: any =
    mailparserModule.simpleParser ??
    mailparserModule.default?.simpleParser ??
    mailparserModule.default;

  const cheerioModule: any = await import("cheerio");
  const cheerio: any = cheerioModule.load ? cheerioModule : cheerioModule.default;

  const client = new ImapFlow({
    host,
    port,
    secure: true,
    auth: { user, pass },
  });

  const releases: InboxRelease[] = [];

  try {
    await client.connect();

    const lock = await client.getMailboxLock("INBOX");
    try {
      const searchResult = await client.search({
        from: "noreply@bandcamp.com",
        subject: "New release from",
      }, { uid: true });

      const uids: number[] = Array.isArray(searchResult) ? searchResult : [];
      const newUids = uids.filter((uid) => uid > state.lastCheckedUid).sort((a, b) => a - b);
      if (newUids.length === 0) {
        printJson([]);
        return;
      }

      for await (const message of client.fetch(
        newUids,
        { uid: true, envelope: true, internalDate: true, source: true },
        { uid: true }
      )) {
        try {
          const parsed = await simpleParser(message.source);
          const subject = parsed.subject ?? message.envelope?.subject ?? "";
          const { artist: artistFromSubject, title: titleFromSubject } = parseSubject(subject);

          const html =
            typeof parsed.html === "string"
              ? parsed.html
              : parsed.html
                ? parsed.html.toString()
                : "";

          const url = html ? extractBandcampUrlFromHtml(html) : "";
          const emailDescription = html ? pickDescriptionFromCheerio(cheerio, html) : "";

          const artist = artistFromSubject;
          const title = titleFromSubject;

          const date = message.internalDate ?? parsed.date ?? new Date();
          releases.push({
            artist,
            title,
            url,
            emailDescription,
            dateReceived: new Date(date).toISOString(),
          });
        } catch (err) {
          const date = message.internalDate ?? new Date();
          releases.push({
            artist: "",
            title: "",
            url: "",
            emailDescription: "",
            dateReceived: new Date(date).toISOString(),
            error: toErrorMessage(err),
          });
        }
      }

      const latestUid = Math.max(...newUids);
      await writeState(statePath, { lastCheckedUid: latestUid });
    } finally {
      lock.release();
    }

    printJson(releases);
  } catch (err) {
    const now = new Date().toISOString();
    printJson([
      {
        artist: "",
        title: "",
        url: "",
        emailDescription: "",
        dateReceived: now,
        error: toErrorMessage(err),
      },
    ] satisfies InboxRelease[]);
  } finally {
    try {
      await client.logout();
    } catch {
      // ignore
    }
  }
}

main().catch((err) => {
  const now = new Date().toISOString();
  printJson([
    {
      artist: "",
      title: "",
      url: "",
      emailDescription: "",
      dateReceived: now,
      error: toErrorMessage(err),
    },
  ] satisfies InboxRelease[]);
});

