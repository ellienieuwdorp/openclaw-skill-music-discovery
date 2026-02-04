type SpotifyFoundResult = {
  found: true;
  spotifyUrl: string;
  artistGenres: string[];
  audioFeatures: {
    avgEnergy: number | null;
    avgValence: number | null;
    avgDanceability: number | null;
    avgTempo: number | null;
  };
  error?: string;
};

type SpotifyNotFoundResult = {
  found: false;
  error?: string;
};

type SpotifyResult = SpotifyFoundResult | SpotifyNotFoundResult;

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
    const message = data?.error?.message ?? data?.message ?? `${res.status} ${res.statusText}`;
    throw new Error(`HTTP ${res.status}: ${message}`);
  }
  return data;
}

async function getSpotifyAccessToken(clientId: string, clientSecret: string): Promise<string> {
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const body = new URLSearchParams({ grant_type: "client_credentials" });

  const data = await fetchJson("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  const token = data?.access_token;
  if (typeof token !== "string" || !token) throw new Error("Spotify token response missing access_token");
  return token;
}

async function spotifyGet(url: string, token: string): Promise<any> {
  return fetchJson(url, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}

async function fetchAllAlbumTracks(albumId: string, token: string): Promise<any[]> {
  const tracks: any[] = [];
  let nextUrl: string | null = `https://api.spotify.com/v1/albums/${encodeURIComponent(albumId)}/tracks?limit=50`;
  while (nextUrl) {
    const page = await spotifyGet(nextUrl, token);
    if (Array.isArray(page?.items)) tracks.push(...page.items);
    nextUrl = typeof page?.next === "string" ? page.next : null;
  }
  return tracks;
}

async function fetchAudioFeatures(trackIds: string[], token: string): Promise<any[]> {
  const features: any[] = [];
  const batchSize = 100;
  for (let i = 0; i < trackIds.length; i += batchSize) {
    const batch = trackIds.slice(i, i + batchSize);
    const params = new URLSearchParams({ ids: batch.join(",") });
    const data = await spotifyGet(`https://api.spotify.com/v1/audio-features?${params}`, token);
    if (Array.isArray(data?.audio_features)) features.push(...data.audio_features);
  }
  return features;
}

function avg(values: Array<number | null | undefined>): number | null {
  const nums = values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  if (nums.length === 0) return null;
  return nums.reduce((a, b) => a + b, 0) / nums.length;
}

async function main() {
  const artist = process.argv[2]?.trim();
  const title = process.argv[3]?.trim();
  if (!artist || !title) {
    printJson({
      found: false,
      error: 'Missing arguments. Usage: npx tsx scripts/check-spotify.ts "Artist" "Album"',
    } satisfies SpotifyResult);
    return;
  }

  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    printJson({
      found: false,
      error: "Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET",
    } satisfies SpotifyResult);
    return;
  }

  try {
    const token = await getSpotifyAccessToken(clientId, clientSecret);

    const q = `artist:${artist} album:${title}`;
    const params = new URLSearchParams({ type: "album", q, limit: "1" });
    const search = await spotifyGet(`https://api.spotify.com/v1/search?${params}`, token);

    const item = search?.albums?.items?.[0];
    if (!item) {
      printJson({ found: false } satisfies SpotifyResult);
      return;
    }

    const albumId = item.id as string;
    const spotifyUrl = item?.external_urls?.spotify ?? "";
    const primaryArtistId = item?.artists?.[0]?.id ?? null;

    const [tracks, artistInfo] = await Promise.all([
      fetchAllAlbumTracks(albumId, token),
      primaryArtistId ? spotifyGet(`https://api.spotify.com/v1/artists/${encodeURIComponent(primaryArtistId)}`, token) : null,
    ]);

    const trackIds = tracks.map((t: any) => t?.id).filter((id: any): id is string => typeof id === "string");
    const features = trackIds.length ? await fetchAudioFeatures(trackIds, token) : [];

    printJson({
      found: true,
      spotifyUrl,
      artistGenres: Array.isArray(artistInfo?.genres) ? artistInfo.genres : [],
      audioFeatures: {
        avgEnergy: avg(features.map((f: any) => f?.energy)),
        avgValence: avg(features.map((f: any) => f?.valence)),
        avgDanceability: avg(features.map((f: any) => f?.danceability)),
        avgTempo: avg(features.map((f: any) => f?.tempo)),
      },
    } satisfies SpotifyResult);
  } catch (err) {
    printJson({
      found: false,
      error: toErrorMessage(err),
    } satisfies SpotifyResult);
  }
}

main().catch((err) => {
  printJson({
    found: false,
    error: toErrorMessage(err),
  } satisfies SpotifyResult);
});

