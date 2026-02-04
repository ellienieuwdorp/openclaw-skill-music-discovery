---
name: bandcamp-releases
description: >
  Monitor Bandcamp release notification emails and enrich releases with metadata
  from Bandcamp, Spotify, Last.fm, and web reviews. Use during heartbeat to check
  for new releases and match against listening history. Scripts output JSON to stdout.
  The LLM reads the output, performs vibes analysis, and writes markdown release files.
---

# Bandcamp Releases

This skill is a small pipeline of TypeScript scripts that:

1) checks your inbox for Bandcamp “New release from …” emails  
2) enriches each release with Bandcamp metadata  
3) optionally adds context from Spotify, Last.fm, and web review snippets

All scripts print JSON to stdout and never throw fatal errors (exit code stays `0`); if something fails, the JSON includes an `error` field.

## When to use

- **Heartbeat / routine discovery:** check for new Bandcamp release emails and generate candidate releases for analysis.
- **Manual lookup:** run enrichment scripts for a specific artist/title when you have a Bandcamp link.

## Data layout

- `state.json` stores the last processed IMAP UID (`lastCheckedUid`) for incremental inbox polling (in this skill directory).
- Release markdown files are written to your configured output directory (recommended: `<workspace>/music/releases/` for qmd indexing).

## Environment variables

- `IMAP_HOST` (default `imap.mail.me.com`)
- `IMAP_PORT` (default `993`)
- `IMAP_USER` (required)
- `IMAP_PASS` (required, app-specific password)
- `SPOTIFY_CLIENT_ID` (required for Spotify enrichment)
- `SPOTIFY_CLIENT_SECRET` (required for Spotify enrichment)
- `LASTFM_API_KEY` (required for Last.fm enrichment)
- `BRAVE_SEARCH_API_KEY` (required for review search)

## Scripts

Run scripts with `npx tsx` from this directory.

### 1) Check inbox

```bash
npx tsx scripts/check-inbox.ts
```

Outputs a JSON array of new releases:

```json
[
  {
    "artist": "TSVI",
    "title": "",
    "url": "https://tsvi.bandcamp.com/album/la-notte-vengeance-sound",
    "emailDescription": "",
    "dateReceived": "2026-02-03T17:33:16.000Z"
  }
]
```

**Notes:**
- Title is usually empty (Bandcamp emails say "New release from X" without the release title — use `enrich.ts` to get it)
- URLs are cleaned: tracking params stripped, HTML entities decoded
- "who brought you..." suffixes are stripped from artist names
- State is saved to `state.json` after each run (incremental via IMAP UID)

### 2) Enrich from Bandcamp

```bash
npx tsx scripts/enrich.ts "https://artist.bandcamp.com/album/some-album"
```

Outputs Bandcamp metadata (tags, description, release date, tracks, etc).

### 3) Check Spotify

```bash
npx tsx scripts/check-spotify.ts "Some Artist" "Some Album"
```

If found, outputs Spotify URL, artist genres, and averaged audio features; otherwise `{ "found": false }`.

### 4) Check Last.fm

```bash
npx tsx scripts/check-lastfm.ts "Some Artist"
```

Outputs top artist tags.

### 5) Search reviews

```bash
npx tsx scripts/search-reviews.ts "Some Artist" "Some Album"
```

Outputs top 5 Brave Search results (title, URL, snippet).

## Matching workflow (recommended)

1) Run `check-inbox.ts` to get new releases.
2) For each release URL, run `enrich.ts`.
3) Optionally enrich with:
   - `check-spotify.ts` for audio features and Spotify genres
   - `check-lastfm.ts` for Last.fm tags
   - `search-reviews.ts` for external review snippets
4) Have the LLM synthesize the combined JSON into a single markdown file in your configured output directory (recommended: `<workspace>/music/releases/`).
5) Match releases against listening history / preferences, then recommend.

## Release markdown format

Create one file per release in your configured output directory (recommended: `<workspace>/music/releases/`) with YAML frontmatter, for example:

```md
---
artist: "Some Artist"
title: "Some Album"
url: "https://artist.bandcamp.com/album/some-album"
releaseDate: "2026-02-01"
bandcamp:
  tags: ["ambient", "electronic", "experimental"]
spotify:
  found: true
  spotifyUrl: "https://open.spotify.com/album/..."
  artistGenres: ["electronic", "ambient"]
  audioFeatures:
    avgEnergy: 0.45
    avgValence: 0.3
    avgDanceability: 0.5
    avgTempo: 120
lastfm:
  found: true
  tags:
    - name: "ambient"
      count: 85
reviews:
  query: "Some Artist Some Album"
  results:
    - title: "Review: Some Artist - Some Album"
      url: "https://example.com/review"
      snippet: "Shimmering ambient textures layered over fractured percussion..."
vibes:
  moods: []
  descriptors: []
  similarTo: []
---

# Notes

Add short freeform notes, standout tracks, and recommendation logic here.
```
