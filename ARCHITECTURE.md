# Driving MVP: Runtime and Data Flows

This describes the current development setup and a path to a hosted, horizontally scalable deployment. The app/API repositories are [driving-mvp-app](https://github.com/jaketmemerYT/driving-mvp-app) and [driving-mvp-api](https://github.com/jaketmemerYT/driving-mvp-api).

## Device, Expo, and API

```mermaid
flowchart TD
  Driver["Driver in vehicle"]
  Phone["Phone or device<br/>GPS and app permissions"]
  ExpoGo["Expo Go or installed app<br/>Driving MVP"]
  ExpoDev["Expo dev server<br/>Metro bundle"]
  ExpoTunnel["Expo tunnel"]
  ApiTunnel["API ngrok tunnel"]
  Api["Express API<br/>driving-mvp-api"]
  Sqlite[("SQLite<br/>profiles, groups, trails<br/>runs, leaderboards")]
  Uploads[("API host uploads<br/>vehicle image files")]

  Driver --> Phone --> ExpoGo
  ExpoDev -->|"App bundle"| ExpoTunnel --> ExpoGo
  ExpoGo -->|"HTTPS API requests"| ApiTunnel
  ApiTunnel --> Api
  Api --> Sqlite
  Api --> Uploads
  Api -->|"JSON and image URLs"| ExpoGo
```

The Expo development tunnel and the API ngrok tunnel are different network paths. Expo's tunnel serves the JavaScript bundle to the device; `EXPO_PUBLIC_API_BASE` points app API calls at the API's HTTPS tunnel. In the combined Windows workflow, `run_all.bat` writes the current API tunnel URL to the app's ignored `.env.local`.

## Selecting and Recording a Group Trail

```mermaid
flowchart TD
  Driver["Driver signs in"] --> App["Expo app requests<br/>groups, trails, vehicles"]
  App --> Tunnel["API ngrok tunnel"]
  Tunnel --> API["Express API"]
  API --> DB[("SQLite<br/>profiles and app data")]
  DB --> API
  API --> App
  App --> Photo["App requests vehicle photo<br/>when one is available"]
  Photo --> Uploads[("API host uploads<br/>image files")]
```

Vehicle-photo uploads use authenticated `POST /api/vehicles/:id/photo` (multipart) or `POST /api/vehicles/:id/photo-base64`. SQLite stores each vehicle's relative `photoPath`; image bytes live in the API host's `uploads/vehicles/` directory. Back up the SQLite database and upload directory together. Neither local databases nor uploaded images should be committed to Git.

### Record a Group Trail Run

```mermaid
flowchart TD
  Driver["Driver chooses a group,<br/>trail and vehicle"]
  Driver --> Track["App records GPS points<br/>and calculates run metrics"]
  Track --> Submit["App submits authenticated route"]
  Submit --> Tunnel["API ngrok tunnel"]
  Tunnel --> API["Express API"]
  API --> DB[("SQLite stores route,<br/>group and user links")]
```

### View Leaderboards and Route Thumbnails

```mermaid
flowchart TD
  Driver["Driver opens run list<br/>or trail leaderboard"]
  Driver --> Request["App requests routes<br/>and leaderboard"]
  Request --> Tunnel["API ngrok tunnel"]
  Tunnel --> API["Express API"]
  API --> DB[("SQLite ranks runs<br/>by duration")]
  DB --> API
  API --> App["App displays run results,<br/>maps and thumbnails"]
```

## RF Certification Badge Flow Across Repos

```mermaid
flowchart TD
  App["driving-mvp-app<br/>Run list/detail"] --> API["driving-mvp-api<br/>/api/routes + /certification"]
  API --> DB[("SQLite<br/>routes + routeCertifications")]
  Signal["driving-signal CLI<br/>certify-api-route"] --> API
  Signal --> Report["HTML + JSON report artifacts"]
  API --> App
```

`driving-signal` exports a route, runs RF detector comparison, computes a certification decision, and posts the result back to the API. The app then reads certification status and badge metadata from API route endpoints and renders them in run cards and run detail.

Trail drift detection remains a separate GPS-only subsystem in the app tracker: route deviation thresholds drive live color changes and drift-failure outcome, independent from waypoint signal coverage analysis.

## Cloud-Hosted Scaling Target

```mermaid
flowchart TD
  Client["Phone app<br/>EAS build or app store"] -->|"HTTPS"| Edge["API domain and TLS<br/>gateway or load balancer"]
  Web["Optional web app"] --> CDN["Static hosting and CDN"]
  CDN --> Client
  Edge --> API["Stateless API service<br/>containers or app service"]
  API --> DB[("Managed database<br/>PostgreSQL, Azure SQL or RDS")]
  API --> Blob[("Object storage<br/>Azure Blob or S3")]
  API --> Queue["Optional queue and workers<br/>notifications or media jobs"]
  Queue --> DB
  Queue --> Blob
  API --> Monitoring["Logs, metrics and alerts"]
```

Expo Go and the ngrok tunnels are development conveniences, not production hosting requirements. Build and distribute the mobile app with EAS or platform stores; an optional web client can be hosted on a static web platform/CDN. To scale the API beyond one host, move SQLite to a managed database and local uploads to object storage, then keep API instances stateless behind a stable HTTPS domain. Persist database and media backups independently, and configure allowed origins, secrets, and monitoring for the deployment.

## Reproducible Local Demo Data

The API seed script creates demo profiles and vehicles, but does not include user photos or recorded runs. Run `node seed.js` in the API repository to set up demo accounts, then upload images and record runs from the app to populate leaderboards and route thumbnails. This data is stored locally; a clean clone does not contain personal profiles, runtime screenshots, `data.sqlite`, or uploaded photos. Store local screenshots in the ignored app `demo-captures/` directory for reports.
