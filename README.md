# openclaw-skill-music-discovery

## Experimental disclaimer

This is a personal experiment. It is rough around the edges, built for a specific OpenClaw setup, and not polished or generalized. It works, but expect to tweak it for your environment.

## What it does

Monitors Bandcamp release notification emails via IMAP, enriches releases with metadata from multiple sources (Bandcamp page scraping, Spotify audio features, Last.fm tags, and web reviews via Brave Search), and outputs structured JSON for an LLM to analyze and write personalized recommendations.

## How it works

The 5-script pipeline:

1. `check-inbox.ts` — IMAP inbox scanner for Bandcamp notification emails. Tracks state via IMAP UIDs for incremental polling.
2. `enrich.ts` — fetches Bandcamp page metadata (tags, description, release date, tracklist) using bandcamp-fetch
3. `check-spotify.ts` — looks up the release on Spotify, returns artist genres and averaged audio features (energy, valence, danceability, tempo)
4. `check-lastfm.ts` — fetches top artist tags from Last.fm
5. `search-reviews.ts` — searches for reviews via Brave Search API

All scripts output JSON to stdout. Only `check-inbox.ts` writes to disk (`state.json` for tracking processed emails).

## Requirements

- OpenClaw (https://github.com/openclaw/openclaw)
- Node.js 22+
- An IMAP email account receiving Bandcamp release notifications
- API keys: Spotify (client ID + secret), Last.fm, Brave Search

## Installation

1. Clone into your OpenClaw skills directory (e.g. `~/.openclaw/skills/`)
2. Run `npm install`
3. Copy `.env.example` and configure the required environment variables in your OpenClaw config (skills can access env vars set in the skill config)

## Configuration

Set these environment variables (typically via your OpenClaw skill config):

| Variable | Required | Description |
| --- | --- | --- |
| `IMAP_HOST` | Yes | IMAP server hostname (default: `imap.mail.me.com`). |
| `IMAP_PORT` | Yes | IMAP server port (default: `993`). |
| `IMAP_USER` | Yes | IMAP username. |
| `IMAP_PASS` | Yes | IMAP password (use an app-specific password when needed). |
| `SPOTIFY_CLIENT_ID` | Yes | Spotify API client ID (required for Spotify enrichment). |
| `SPOTIFY_CLIENT_SECRET` | Yes | Spotify API client secret (required for Spotify enrichment). |
| `LASTFM_API_KEY` | Yes | Last.fm API key (required for Last.fm enrichment). |
| `BRAVE_SEARCH_API_KEY` | Yes | Brave Search API key (required for review search). |

## Usage

Run each script from this directory:

```bash
npx tsx scripts/check-inbox.ts
npx tsx scripts/enrich.ts "https://artist.bandcamp.com/album/title"
npx tsx scripts/check-spotify.ts "Artist Name" "Album Title"
npx tsx scripts/check-lastfm.ts "Artist Name"
npx tsx scripts/search-reviews.ts "Artist Name" "Album Title"
```

Recommended full workflow:

1. Run `check-inbox.ts` first to discover new Bandcamp releases.
2. For each release, run `enrich.ts` with the Bandcamp URL.
3. Optionally run `check-spotify.ts`, `check-lastfm.ts`, and `search-reviews.ts`.
4. Have the LLM synthesize the combined JSON into a single release markdown file in your configured output directory (recommended: `<workspace>/music/releases/`).

## How OpenClaw uses it

In practice, OpenClaw runs this skill during heartbeat checks. The LLM reads the JSON output from each script, performs a vibes analysis matching releases against the user’s listening preferences, and writes markdown release files with YAML frontmatter to the workspace.

## Output format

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

## License

MIT
