type LastFmTag = { name: string; count: number };

type LastFmResult = {
  found: boolean;
  tags: LastFmTag[];
  error?: string;
};

function printJson(value: unknown) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : JSON.stringify(err);
}

async function fetchJson(url: string): Promise<any> {
  const res = await fetch(url);
  const text = await res.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText}`);
  }
  return data;
}

async function main() {
  const artist = process.argv[2]?.trim();
  if (!artist) {
    printJson({
      found: false,
      tags: [],
      error: 'Missing artist argument. Usage: npx tsx scripts/check-lastfm.ts "Some Artist"',
    } satisfies LastFmResult);
    return;
  }

  const apiKey = process.env.LASTFM_API_KEY;
  if (!apiKey) {
    printJson({ found: false, tags: [], error: "Missing LASTFM_API_KEY" } satisfies LastFmResult);
    return;
  }

  try {
    const params = new URLSearchParams({
      method: "artist.getTopTags",
      artist,
      api_key: apiKey,
      format: "json",
    });

    const data = await fetchJson(`https://ws.audioscrobbler.com/2.0/?${params}`);
    if (typeof data?.error === "number") {
      printJson({ found: false, tags: [], error: data?.message ?? "Last.fm API error" } satisfies LastFmResult);
      return;
    }

    const rawTags = data?.toptags?.tag;
    const tagArr: any[] = Array.isArray(rawTags) ? rawTags : rawTags ? [rawTags] : [];
    const tags = tagArr
      .slice(0, 10)
      .map((t) => ({
        name: typeof t?.name === "string" ? t.name : "",
        count: Number.parseInt(String(t?.count ?? "0"), 10) || 0,
      }))
      .filter((t) => t.name);

    printJson({ found: true, tags } satisfies LastFmResult);
  } catch (err) {
    printJson({ found: false, tags: [], error: toErrorMessage(err) } satisfies LastFmResult);
  }
}

main().catch((err) => {
  printJson({ found: false, tags: [], error: toErrorMessage(err) } satisfies LastFmResult);
});

