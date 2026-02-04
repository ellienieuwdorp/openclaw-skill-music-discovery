type ReviewSearchResult = {
  title: string;
  url: string;
  snippet: string;
};

type ReviewSearchOutput = {
  query: string;
  results: ReviewSearchResult[];
  error?: string;
};

function printJson(value: unknown) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : JSON.stringify(err);
}

async function fetchJson(url: string, init?: RequestInit): Promise<any> {
  const res = await fetch(url, init);
  const text = await res.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const msg = data?.message ?? `${res.status} ${res.statusText}`;
    throw new Error(`HTTP ${res.status}: ${msg}`);
  }
  return data;
}

async function main() {
  const artist = process.argv[2]?.trim();
  const title = process.argv[3]?.trim();
  const query = `${artist ?? ""} ${title ?? ""}`.trim();

  if (!artist || !title) {
    printJson({
      query,
      results: [],
      error: 'Missing arguments. Usage: npx tsx scripts/search-reviews.ts "Some Artist" "Some Album"',
    } satisfies ReviewSearchOutput);
    return;
  }

  const apiKey = process.env.BRAVE_SEARCH_API_KEY;
  if (!apiKey) {
    printJson({ query, results: [], error: "Missing BRAVE_SEARCH_API_KEY" } satisfies ReviewSearchOutput);
    return;
  }

  try {
    const params = new URLSearchParams({ q: query, count: "5" });
    const data = await fetchJson(`https://api.search.brave.com/res/v1/web/search?${params}`, {
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": apiKey,
      },
    });

    const rawResults = data?.web?.results;
    const resultsArr: any[] = Array.isArray(rawResults) ? rawResults : [];
    const results = resultsArr.slice(0, 5).map((r) => ({
      title: typeof r?.title === "string" ? r.title : "",
      url: typeof r?.url === "string" ? r.url : "",
      snippet: typeof r?.description === "string" ? r.description : typeof r?.snippet === "string" ? r.snippet : "",
    }));

    printJson({ query, results } satisfies ReviewSearchOutput);
  } catch (err) {
    printJson({ query, results: [], error: toErrorMessage(err) } satisfies ReviewSearchOutput);
  }
}

main().catch((err) => {
  const artist = process.argv[2]?.trim();
  const title = process.argv[3]?.trim();
  const query = `${artist ?? ""} ${title ?? ""}`.trim();
  printJson({ query, results: [], error: toErrorMessage(err) } satisfies ReviewSearchOutput);
});

