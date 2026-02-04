type EnrichedRelease = {
  artist: string;
  title: string;
  url: string;
  label: { name: string; url: string };
  tags: string[];
  description: string;
  releaseDate: string;
  imageUrl: string;
  tracks: { name: string; duration: string; position: number }[];
  error?: string;
};

function printJson(value: unknown) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function toErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  return typeof err === "string" ? err : JSON.stringify(err);
}

function formatDuration(seconds: unknown): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "";
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function normalizeDate(dateRaw: unknown): string {
  if (typeof dateRaw !== "string") return "";
  // bandcamp-fetch commonly returns YYYY-MM-DD or ISO-like strings
  return dateRaw.length >= 10 ? dateRaw.slice(0, 10) : dateRaw;
}

async function fetchBandcampInfo(url: string): Promise<any> {
  const mod: any = await import("bandcamp-fetch");
  const bandcampFetch: any = mod.default ?? mod;

  const isTrack = /\/track\//i.test(url);
  const api = isTrack ? bandcampFetch.track : bandcampFetch.album;

  if (api?.getInfo) {
    const argKey = isTrack ? "trackUrl" : "albumUrl";
    return await api.getInfo({ [argKey]: url });
  }

  if (!isTrack && bandcampFetch.getAlbumInfo) {
    return await bandcampFetch.getAlbumInfo(url);
  }

  if (isTrack && bandcampFetch.getTrackInfo) {
    return await bandcampFetch.getTrackInfo(url);
  }

  throw new Error("Unsupported bandcamp-fetch API shape (expected album.getInfo / track.getInfo).");
}

async function main() {
  const url = process.argv[2]?.trim();
  if (!url) {
    printJson({
      artist: "",
      title: "",
      url: "",
      label: { name: "", url: "" },
      tags: [],
      description: "",
      releaseDate: "",
      imageUrl: "",
      tracks: [],
      error: 'Missing URL argument. Usage: npx tsx scripts/enrich.ts "https://..."',
    } satisfies EnrichedRelease);
    return;
  }

  try {
    const info = await fetchBandcampInfo(url);

    const artist = info?.artist?.name ?? "";
    const title = info?.name ?? info?.title ?? "";
    const resolvedUrl = info?.url ?? url;

    const labelName = info?.label?.name ?? "";
    const labelUrl = info?.label?.url ?? "";

    const tags = Array.isArray(info?.keywords) ? info.keywords : [];
    const description = typeof info?.description === "string" ? info.description : "";
    const releaseDate = normalizeDate(info?.releaseDate);
    const imageUrl = typeof info?.imageUrl === "string" ? info.imageUrl : "";

    const tracksRaw = Array.isArray(info?.tracks) ? info.tracks : [];
    const tracks = tracksRaw
      .map((t: any, idx: number) => ({
        name: typeof t?.name === "string" ? t.name : "",
        duration: formatDuration(t?.duration),
        position: typeof t?.position === "number" ? t.position : idx + 1,
      }))
      .filter((t: any) => t.name);

    printJson({
      artist,
      title,
      url: resolvedUrl,
      label: { name: labelName, url: labelUrl },
      tags,
      description,
      releaseDate,
      imageUrl,
      tracks,
    } satisfies EnrichedRelease);
  } catch (err) {
    printJson({
      artist: "",
      title: "",
      url,
      label: { name: "", url: "" },
      tags: [],
      description: "",
      releaseDate: "",
      imageUrl: "",
      tracks: [],
      error: toErrorMessage(err),
    } satisfies EnrichedRelease);
  }
}

main().catch((err) => {
  printJson({
    artist: "",
    title: "",
    url: process.argv[2]?.trim() ?? "",
    label: { name: "", url: "" },
    tags: [],
    description: "",
    releaseDate: "",
    imageUrl: "",
    tracks: [],
    error: toErrorMessage(err),
  } satisfies EnrichedRelease);
});

