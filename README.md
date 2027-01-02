<div align="center">

<img src="public/logo.png" alt="AuraPlay logo" width="96" />

# AuraPlay

**An ad-free music streaming app for the web and Android, built on React, Express and Capacitor.**

[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)](https://react.dev)
[![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)](https://vite.dev)
[![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)](https://expressjs.com)
[![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF?logo=capacitor&logoColor=white)](https://capacitorjs.com)
[![Node](https://img.shields.io/badge/Node-%E2%89%A520-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![CI](https://github.com/srohithadithya/my-player/actions/workflows/ci.yml/badge.svg)](https://github.com/srohithadithya/my-player/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-f9a826.svg)](LICENSE)

[Features](#features) · [Architecture](#architecture) · [Quick start](#quick-start) · [API reference](#api-reference) · [Android build](#building-the-android-app) · [Roadmap](#roadmap)

</div>

---

## Overview

AuraPlay searches a large catalogue of songs, albums, artists and playlists, streams them at up to 320 kbps, and saves tracks for offline listening. The same React codebase runs in the browser and ships as a native Android app through Capacitor.

A small Express service sits between the app and the catalogue. It normalises every upstream response into one track shape, removes duplicates, and adds features the catalogue does not have, such as listening-history recommendations.

## Features

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>🔍 Unified search</h3>
      Search songs, albums, artists and playlists from one bar. Input is debounced, and out-of-date responses are discarded so results always match what you typed.
    </td>
    <td width="33%" valign="top">
      <h3>💿 Album, artist and playlist pages</h3>
      Open any album, artist or playlist to see its full track list and details, then play everything or add it to the queue.
    </td>
    <td width="33%" valign="top">
      <h3>🎛️ Full player</h3>
      Play, pause, seek, skip, shuffle, repeat, volume and mute, with a queue that follows whatever list you started playing from.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>📥 Offline downloads</h3>
      On Android, tracks are written to app storage through the Capacitor Filesystem plugin. In the browser, they download as MP3 files.
    </td>
    <td valign="top">
      <h3>🤖 Recommendations</h3>
      Content-based picks: the backend finds your most-played artist in recent history and suggests tracks you have not played yet.
    </td>
    <td valign="top">
      <h3>🌐 Language filter</h3>
      Narrow results to Telugu, Hindi, English, Tamil or Malayalam with one tap.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>🚗 Driving mode</h3>
      A high-contrast accent for the controls, easier to see at a glance.
    </td>
    <td valign="top">
      <h3>⚕️ Listening health</h3>
      A one-time reminder to take a break after two hours of playback. It can be turned off.
    </td>
    <td valign="top">
      <h3>👥 Profiles</h3>
      Switch between local profiles or create new ones. Profiles, history and downloads are kept on the device.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>📋 Playlist import</h3>
      Paste a JioSaavn playlist link to bring it in. With Spotify keys configured, public Spotify playlists are matched song by song to playable tracks.
    </td>
    <td valign="top">
      <h3>⚙️ Settings</h3>
      Turn the break reminder and driving mode on or off, and clear your listening history.
    </td>
    <td valign="top">
      <h3>♿ Accessible</h3>
      Keyboard-friendly controls, labelled buttons, focus rings and support for the reduce-motion setting.
    </td>
  </tr>
</table>

> [!NOTE]
> **Spotify import limits:** Spotify only shares track names, so each track is matched by searching the catalogue; a few may not be found. Only the first 50 tracks are imported, and playlists made by Spotify itself (such as *Today's Top Hits*) can't be read by third-party apps. YouTube and Amazon Music links aren't supported yet.

## Architecture

```mermaid
flowchart LR
    subgraph Client["Client (React 19 + Vite)"]
        UI["App.jsx<br/>views, player, state"]
        API["api.js<br/>HTTP client"]
        CAP["Capacitor<br/>Filesystem"]
        LS[("localStorage<br/>history, downloads, profiles")]
    end
    subgraph Server["Backend (Express 5)"]
        R["Routes<br/>search, details, recommend"]
        F["formatTrack + mergeDuplicates"]
    end
    UP[("JioSaavn proxy API")]
    SP[("Spotify Web API<br/>optional")]

    UI --> API --> R --> F
    R --> UP
    R -.-> SP
    UI --> CAP
    UI --> LS
```

| Layer | Technology | Responsibility |
| --- | --- | --- |
| UI | React 19, custom CSS (glassmorphism) | Views, player, local state |
| Build | Vite 8 | Dev server and production bundle |
| Native shell | Capacitor 8 (Android, min SDK 24) | Packages the web build as an APK, gives file-system access |
| API | Node.js, Express 5, Axios | Proxies and normalises catalogue data |
| Data source | JioSaavn proxy (`saavn.sumit.co`) | Songs, albums, artists, playlists, audio URLs |
| Hosting | Render | Static site and Node web service |

### How a search flows

1. You type in the search bar. After 400 ms of no typing, `api.search(category, query)` is called.
2. The backend checks its cache first. On a miss it calls the catalogue with a 10-second timeout and maps each result through one formatter, so songs, album tracks and artist tracks all share the same shape.
3. Songs are de-duplicated by a normalised `title-artist` key (case and punctuation are ignored).
4. The app shows the results and, for songs, uses them as the play queue.

### Reliability

The catalogue is a free service that rate-limits, so the backend protects it and degrades gracefully:

| Mechanism | Behaviour |
| --- | --- |
| **Response cache** | Each upstream response is kept in memory. For 10 minutes it is served without calling upstream. Up to 500 entries; the least recently refreshed is dropped first. |
| **Stale fallback** | If upstream fails, a cached copy up to 6 hours old is served instead of an error. |
| **Request sharing** | Identical requests that arrive at the same time share one upstream call. |
| **Rate limiting** | 120 requests per minute per client IP on `/api/*`, and 5 per minute for playlist import (one Spotify import can trigger 50 catalogue searches). Over the limit returns `429` with `Retry-After`. Every response carries `RateLimit-Limit` and `RateLimit-Remaining`. |
| **Clear outage errors** | When upstream is throttling or down and nothing is cached, the API returns `503` with `Retry-After: 30`, and the app shows the message with a *Try again* button. |

> [!NOTE]
> The cache lives in process memory, so it empties on restart and isn't shared between instances. That suits a single Render instance; several instances would need a shared store such as Redis.

### Track shape

Every endpoint that returns songs returns this object:

```json
{
  "id": "abc123",
  "title": "Song name",
  "artist": "Artist One, Artist Two",
  "cover": "https://…/500x500.jpg",
  "lang": "telugu",
  "audioUrl": "https://…/320kbps.mp4",
  "duration": 241,
  "platform": "JioSaavn"
}
```

## Project structure

```text
my-player/
├── src/                          # React frontend
│   ├── main.jsx                  # Entry point
│   ├── App.jsx                   # App state and wiring between screens
│   ├── api.js                    # Every backend call in one place
│   ├── utils.js                  # Pure helpers (formatting, de-duplication, storage)
│   ├── hooks/
│   │   └── usePlayer.js          # Audio element, queue and transport controls
│   ├── views/                    # Home, Explore and Library screens
│   ├── components/
│   │   ├── Sidebar.jsx, TopBar.jsx, PlayerBar.jsx
│   │   ├── DetailView.jsx        # Album / artist / playlist page
│   │   ├── ResultsGrid.jsx       # Loading, error, empty and results states
│   │   ├── Card.jsx, Modal.jsx
│   │   └── dialogs/              # Import, Profiles, Settings, Health
│   ├── test/setup.js             # Vitest setup
│   ├── *.test.js(x)              # Frontend tests, next to the code they cover
│   ├── App.css                   # Component styles
│   └── index.css                 # Design tokens, base styles
├── backend/                      # Express API
│   ├── server.js                 # Routes, cache, rate limiter, helpers
│   ├── server.test.js            # Tests (node:test)
│   └── .env.example              # Backend environment template
├── .github/workflows/ci.yml      # Lint, test and build on every push and PR
├── android/                      # Capacitor Android project
├── public/                       # Static assets (logo)
├── .env.example                  # Frontend environment template
├── capacitor.config.json
├── vite.config.js                # Vite and Vitest config
└── eslint.config.js
```

## Quick start

### Prerequisites

- **Node.js 20 or later** and npm
- For Android builds: **Android Studio** with an SDK for API level 36 and JDK 21

### 1. Install

```bash
git clone <your-repo-url> my-player
cd my-player
npm install
npm --prefix backend install
```

### 2. Run the backend (optional)

The app uses the hosted API by default. To run your own:

```bash
cp backend/.env.example backend/.env
npm --prefix backend start          # http://localhost:5000
```

Then point the frontend at it:

```bash
cp .env.example .env.local          # sets VITE_API_BASE=http://localhost:5000
```

### 3. Run the frontend

```bash
npm run dev                         # http://localhost:5173
```

## Configuration

<table>
  <tr><th>Variable</th><th>Where</th><th>Default</th><th>Purpose</th></tr>
  <tr><td><code>VITE_API_BASE</code></td><td><code>.env.local</code></td><td><code>https://auraplay.onrender.com</code></td><td>Backend URL used by the app</td></tr>
  <tr><td><code>PORT</code></td><td><code>backend/.env</code></td><td><code>5000</code></td><td>Port the API listens on</td></tr>
  <tr><td><code>SPOTIFY_CLIENT_ID</code></td><td><code>backend/.env</code></td><td>none</td><td>Enables real Spotify playlist import</td></tr>
  <tr><td><code>SPOTIFY_CLIENT_SECRET</code></td><td><code>backend/.env</code></td><td>none</td><td>Pairs with the client ID</td></tr>
</table>

> [!IMPORTANT]
> `VITE_API_BASE` is read at build time. Rebuild (`npm run build`) after changing it, including before an Android build.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server with hot reload |
| `npm run build` | Build the production bundle into `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run lint` | Lint the frontend and backend with ESLint |
| `npm test` | Run frontend tests (Vitest) |
| `npm --prefix backend start` | Start the API |
| `npm --prefix backend test` | Run backend tests |

## API reference

Base URL: `https://auraplay.onrender.com` (or your own backend). All responses are JSON. Errors return `{ "error": "message" }` with a 4xx or 5xx status. `429` means you hit the rate limit and `503` means the catalogue is temporarily unavailable; both include a `Retry-After` header in seconds.

### Search

| Method | Route | Query | Returns |
| --- | --- | --- | --- |
| `GET` | `/api/search/songs` | `q` | Track array, de-duplicated |
| `GET` | `/api/search/albums` | `q` | Albums: `id, title, artist, cover, year, language, type` |
| `GET` | `/api/search/artists` | `q` | Artists: `id, title, role, cover, type` |
| `GET` | `/api/search/playlists` | `q` | Playlists: `id, title, language, songCount, cover, type` |
| `GET` | `/api/search` | `q` | Alias of `/api/search/songs`, kept for older clients |

### Details

| Method | Route | Query | Returns |
| --- | --- | --- | --- |
| `GET` | `/api/albums/:id` | | Album info plus `songs` |
| `GET` | `/api/artists/:id` | | Artist info plus top `songs` |
| `GET` | `/api/artists/:id/songs` | `page` (default `1`) | Track array, by popularity |
| `GET` | `/api/playlists/:id` | | Playlist info plus up to 100 `songs` |

### Other

| Method | Route | Body | Returns |
| --- | --- | --- | --- |
| `POST` | `/api/recommend` | `{ "history": Track[] }` | Tracks by your most-played artist, excluding ones in `history` |
| `POST` | `/api/playlist/import` | `{ "url": string }` | `{ platform, name, tracks, message, omittedDuplicates, unmatched }`. JioSaavn links always work; Spotify links need keys (`501` without them). Other links return `400`. |
| `GET` | `/` | | Health check |

**Example**

```bash
curl "https://auraplay.onrender.com/api/search/songs?q=kesariya"
```

## Building the Android app

```bash
npm run build                       # 1. build the web bundle
npx cap sync android                # 2. copy it into the Android project
cd android && ./gradlew assembleDebug   # 3. build the APK
```

The debug APK is written to `android/app/build/outputs/apk/debug/app-debug.apk`. To open the project in Android Studio instead, run `npx cap open android`.

| Setting | Value |
| --- | --- |
| App ID | `com.auraplay.app` |
| Min SDK | 24 (Android 7.0) |
| Target SDK | 36 |

## Testing and quality

- **Frontend tests** (Vitest and Testing Library, 16 tests) cover the helpers, the player queue, and the main flows: loading, error and retry, language filter, playing a song, playlist pages, import and settings: `npm test`.
- **Backend tests** (`node:test`, 16 tests) cover formatting, HTML-entity decoding, de-duplication, caching, stale fallback, request sharing, rate limiting (including the import limit), the `503` response, playlist pages and import validation (including look-alike domains), with the upstream stubbed so they run offline: `npm --prefix backend test`.
- **Linting** covers both apps with React Hooks rules: `npm run lint`.
- **CI**: GitHub Actions runs all of the above and the production build on every push to `main` and every pull request.
- **Accessibility**: icon-only controls carry `aria-label`s, toggles expose `aria-pressed`, dialogs close with Escape, and cards are keyboard-focusable buttons.

## Deployment

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Frontend: Render static site</h3>
      <b>Build command:</b> <code>npm install && npm run build</code><br/>
      <b>Publish directory:</b> <code>dist</code><br/>
      <b>Env:</b> <code>VITE_API_BASE</code> if not using the default
    </td>
    <td width="50%" valign="top">
      <h3>Backend: Render web service</h3>
      <b>Root directory:</b> <code>backend</code><br/>
      <b>Build command:</b> <code>npm install</code><br/>
      <b>Start command:</b> <code>npm start</code><br/>
      <b>Env:</b> Spotify keys (optional)
    </td>
  </tr>
</table>

> [!WARNING]
> The free Render tier sleeps when idle, so the first request after a pause can take up to a minute. The catalogue proxy is a free third-party service and can rate-limit. Cached results keep working during an outage; new searches return a `503` until the limit resets.

## Roadmap

- [x] Playlist import from JioSaavn, and from Spotify with API keys
- [x] Playlist pages with full track lists
- [x] Caching layer for catalogue responses to reduce rate limiting
- [x] Split `App.jsx` into screens, components and a player hook
- [x] Frontend tests and CI
- [ ] Playlist import from YouTube and Amazon Music
- [ ] Cloud backup of downloads to Google Drive or OneDrive (needs an OAuth app registration)
- [ ] Media Session API for lock-screen and headset controls

## Contributing

1. Create a branch: `git checkout -b feature/your-change`
2. Make your change and run `npm run lint`, `npm test` and `npm --prefix backend test` (CI runs the same checks)
3. Commit with a [Conventional Commits](https://www.conventionalcommits.org) message, for example `feat: add lock-screen controls`
4. Open a pull request describing what changed and how you tested it

## Disclaimer

AuraPlay is a personal, non-commercial project. Music metadata and audio are fetched from a third-party proxy; all rights belong to their respective owners. AuraPlay is not affiliated with JioSaavn or Spotify.

## License

Released under the [MIT License](LICENSE).
