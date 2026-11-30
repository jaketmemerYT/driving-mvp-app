# Driving MVP App

A React Native (Expo SDK 58) MVP for authoring trails, recording runs, and comparing on leaderboards. It uses Google/Apple maps via `react-native-maps` (with optional MapTiler tiles), plus a small snapshot layer for smooth list thumbnails.

## Table of Contents
- [Architecture](#architecture)
- [Core Concepts](#core-concepts)
- [Colors & Deviation](#colors--deviation)
- [Screens](#screens)
- [Data & API](#data--api)
- [Map Rendering](#map-rendering)
- [Performance](#performance)
- [Development](#development)
- [Known Issues / Notes](#known-issues--notes)

---

## Architecture

- **App.js**  
  - If no active user in `UserContext`, shows **AuthNavigator** (UserList, AddUser).
  - Otherwise shows **MainTabs** (Home, Trails, Runs, Groups, Categories, Profile).

- **UserContext**  
  - Stores the active user profile and preferences, e.g. route colors & thresholds.

- **Stacks inside tabs**  
  - **Trails**: TrailList → TrailDetail → AddTrail → Tracker
  - **Runs**: RunList → RunDetail → AddRun → Tracker
  - **Groups**: GroupList → AddGroup
  - **Categories**: CategoryList → AddCategory
  - **Profile**: ProfileHome → Contact, VehicleList → AddVehicle, Preferences, UserList, AddUser

---

## Core Concepts

- **Trail (official route)**  
  Authored once via **AddTrail** (or future editor). Stored as `coords` (start), required `endCoords` (target endpoint), optional manual `waypoints`, and `route` polyline. Rendered in *Official Route Color*.

- **Run (user attempt)**  
  Recorded via **Tracker** launched from **AddRun**. Run’s live polyline is colored based on deviation from the official route:
  - within threshold → *Live Route Color*
  - beyond warn threshold → *Warning Color 1*
  - beyond critical threshold → *Warning Color 2*
  - sustained critical drift is marked as a trail-drift failure for the run

- **Waypoint signal subsystem (separate from drift)**  
  Tracker computes route waypoints with adaptive spacing based on route distance (plus any manual trail waypoints) and monitors per-sample GPS signal quality score from location accuracy.  
  Waypoint hit/miss coverage is recorded separately and surfaced in run list/detail cards.

- **Preferences** (per active user)  
  - `liveRouteColor`, `officialRouteColor`, `warningColor1`, `warningColor2`
  - `warningThreshold1` (ft), `warningThreshold2` (ft)

## End-to-End Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for Mermaid diagrams of the device, Expo, ngrok, API, SQLite, image-upload, route-recording, and leaderboard flows, plus a cloud-scaling target.

---

## Colors & Deviation

- Centralized in `useRouteColors()`:
  - Provides colors + thresholds.
  - Exposes **granular signatures** for caching:
    - `signatureOfficial` (only official color)
    - `signatureRunThumb` (live/warn/critical colors and thresholds)
- **Tracker** uses `useRouteColors()` for real-time deviation styling and (optionally) haptics on threshold crossings.
- **Thumbnails** regenerate when the relevant color signatures change:
  - TrailList depends on `signatureOfficial` only.
  - RunList depends on `signatureRunThumb`.

---

## Screens

### Auth
- **UserList**: Select active profile. Shows all profiles, marks “Active”, supports **Edit**, **Delete**, and a **New** button.
- **AddUser**: Create or edit a profile. On create, new profile becomes active.

### Home
- Leaderboard marquee for most popular trail, cycling through top runs.  
- Shows current **ActiveUserPill** and allows quick switching.

### Trails
- **TrailList**:  
  - Scrollable cards with category chips and a **thumbnail map** (snapshot to avoid flicker).
  - Tapping a card → **TrailDetail**.
  - Thumbnail re-snapshots when `signatureOfficial` changes.
- **TrailDetail**:  
  - Read-only map; fits to official polyline + markers.
  - Functional **Navigate to Trailhead** button opens external navigation to trailhead coordinates.
  - Shows live distance-to-trailhead status and only enables Start Run after arrival radius is met.
- **AddTrail**:  
  - Requires choosing a target endpoint on map.
  - Supports optional manual waypoints before save.
  - Can record route live or save a waypoint-defined route.
  - Creates an initial seeded run at trail creation time (vehicle required), so each new trail starts with a baseline run.
  - Drawn using **Official Route Color** for visual consistency.

### Runs
- **RunList**:  
  - Filter by groups/categories.
  - **Thumbnail map** shows official route + run colored by deviation.
  - Shows driver profile name and high-value run metadata.
  - Shows creator-only metric chips (for run owner profile) such as top speed and peak signal.
  - Shows RF certification badges (when present) from API route certification records.
  - Shows run names when present (default naming: `Trail Name - Run #N`).
  - Owner-focused progress chips include personal-best and improvement deltas versus prior attempts.
  - Re-snapshots when `signatureRunThumb` changes.
- **RunDetail**:  
  - Read-only map of the run vs. official route; honors Preferences colors.
  - Shows top-level run metadata (driver, duration, distance, speeds, timestamp).
  - Keeps creator-focused deeper insights visible to the run owner profile.
  - Adds personal performance intelligence for owners: personal-best detection, delta-to-best, and delta-vs-previous run.
  - Includes TrailSignal analysis controls: queue analysis for a run and open the hosted HTML report when available.
  - Shows a polished analysis timeline (queued → processing → certified → report ready) with badge-delta messaging when a new analysis completes.
  - Displays route certification status, detector, and headline metrics.
  - Displays waypoint signal coverage and separate trail-drift outcome.
- **AddRun**:  
  - Guided wizard flow:
    1) pick trail (with map thumbnail/date clues),
    2) choose group/tags/name,
    3) choose vehicle,
    4) review and start.
  - Trailhead presence is enforced before run start; Start Run remains disabled until device is within trailhead radius.
  - Trail list is proximity-aware (nearest trailhead shown first) and auto-selects nearest by default until manually changed.
  - Default run name is auto-generated as `Trail Name - Run #N` using the next run index for that trail.

### Tracker
- Live recorder:
  - **Checkpoints**: RunDetail shows a chip strip of the run's checkpoints (default 10) colored by worst signal on each leg. Tap a chip or map pin to fly there and see split time, leg speed, RSSI/latency/beacon margin, and whether the data is `simulated` or `measured`. Owners can flag a checkpoint for RF retest.
  - **RF telemetry**: each GPS fix carries a compact `rf` block (network type/generation, API probe latency, GPS accuracy, nearest beacon distance and RSSI). The HUD shows link and beacon chips; RSSI is marked "(est.)" because it is modeled from geometry unless a receiver supplies measured values. Uses `expo-network` and `expo-cellular`, so rebuild/restart after installing.
  - On stop, an `rfSummary` (`trailsignal.rf-summary.v1`) and per-waypoint RF stats are posted with the signal analysis; **RunDetail** shows an RF Telemetry panel (owner-only: placement viability, dead-zone map overlays).
  - Trail creation has a *plan physical beacons* toggle: waypoint pins are orange (planned-physical site) or purple (virtual).
  - Centers camera on you, shows official polyline (official color),
  - Draws your live route with deviation-aware colors.
  - Optional **haptics** on crossing thresholds.
  - On stop, uploads and navigates to **RunDetail**.

### Groups / Categories
- Simple CRUD lists with add screens, used for filtering and labeling.
- Group detail now includes a **Weekly Group Challenge** module:
  - challenge trail chips based on recent group activity,
  - weekly standings (best clean run per member),
  - personal target card (beat your PB by ~2%),
  - quick launch into New Run with trail + group preselected.

### Profile
- **ProfileHome**: Entry to Contact, My Vehicles, Preferences, Switch Profile.
- **VehicleList**: Now has a **New** button; scoped to active user.
- **AddVehicle**: Add vehicle for the active user.
- **Preferences**: Color + threshold pickers; saves to user prefs. Triggers thumbnail cache invalidation via signatures.
- **UserList / AddUser**: As above.

---

## Data & API

The app connects to the Express API in [`driving-mvp-api`](https://github.com/jaketmemerYT/driving-mvp-api). Set `EXPO_PUBLIC_API_BASE` in an ignored `.env.local` file, or set `API_BASE` in Expo app config. Without either, the app uses localhost (`10.0.2.2` on Android emulators).

The API persists profiles, groups, trails, runs, settings, and vehicle-photo paths in SQLite. Vehicle image bytes are stored on the API host under `uploads/vehicles/` and served from `/uploads`; the photo bytes are not embedded in SQLite. SQLite files and uploaded media are runtime data and are intentionally excluded from Git. Back up the database and upload directory together.

To populate a fresh local database with demo profiles and vehicles, run `node seed.js` from the API repository. This seed data has no vehicle photos or completed runs; add profiles, upload images, and record runs in the app to create local dashboard and leaderboard examples. Do not use the demo credentials or seed data in a public deployment.

- Users:  
  `GET /api/users`, `GET /api/users/:id`, `POST /api/auth/register`, `POST /api/auth/login`

- Vehicles:  
  `GET /api/vehicles?userId=...`, `POST /api/vehicles`, `POST /api/vehicles/:id/photo`, `DELETE /api/vehicles/:id`

- Trails:  
  `GET /api/trailheads`, `GET /api/trailheads/:id`, `POST /api/trailheads`  
  `GET /api/trailheads/:id/categories`

- Runs (routes):  
  `GET /api/routes`, `GET /api/routes?userId=...`, `POST /api/routes`  
  `GET /api/routes/certifications?routeIds=...`, `GET /api/routes/:id/certification`  
  `GET /api/routes/signal-analyses?routeIds=...`, `GET /api/routes/:id/signal-analysis`, `POST /api/routes/:id/signal-analysis`

- Leaderboard:  
  `GET /api/leaderboard/:trailId` → top runs for a trail

---

## Map Rendering

- **MapBase**: shared `MapView` wrapper with optional **MapTiler UrlTile** overlay. If tiles fail, MapBase falls back to default provider (never blanks the map).
- **MapThumbSnapshot**: miniature `MapView` that:
  - fits to provided route coords,
  - waits a tick for tiles/overlays,
  - captures a snapshot via `takeSnapshot` for buttery scrolling,
  - caches images by `cacheKey` (uses color/threshold **signatures** to know when to refresh),
  - keeps a live map behind the image until the snapshot is ready (so no blank flashes).

---

## Performance

- **List thumbnails**: snapshot + small memory cache per key (no flicker).
- **Downsampled polylines**: limit to ~200–300 points in list views.
- **Android** quirks: `removeClippedSubviews=false` for FlatList to avoid premature unmounts of map views on some OEM builds.

---

## Development

- Expo managed: `npx expo install` for deps (including `expo-haptics`).
- Use an Expo Go build compatible with SDK 58. After upgrading dependencies, restart the Expo server with `npx expo start --clear`.
- API URL: set `EXPO_PUBLIC_API_BASE=https://your-api-host` in `.env.local`. The API `run_all.bat` writes the current development ngrok URL to this ignored file before starting Expo.
- Maps: configure Google Maps / Apple Maps as usual; optionally set `EXPO_PUBLIC_MAPTILER_KEY` in `.env.local` to enable MapTiler tiles.
- Preferences are stored in `UserContext`’s user object; saving them triggers re-renders and thumbnail refresh via signatures.

---

## Known Issues / Notes

- **Hook rules**: Never call hooks inside `renderItem` callbacks; use memoized row components instead (we do this now).
- **Thumbnail refresh**: If the **underlying geometry changes** (e.g., trail officially edited), you may want to add a `routeHash` to the cache key (e.g., `trail:${id}:${signatureOfficial}:${routeHash}`) to force fresh snapshots.
- **Deletion safety**: We block deleting the active profile; switch first.
