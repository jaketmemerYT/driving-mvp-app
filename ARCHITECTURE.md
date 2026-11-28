# Driving MVP: Runtime and Data Flows

This describes the current development setup and a path to a hosted, horizontally scalable deployment. The app/API repositories are [driving-mvp-app](https://github.com/jaketmemerYT/driving-mvp-app) and [driving-mvp-api](https://github.com/jaketmemerYT/driving-mvp-api).

## Device, Expo, and API

```mermaid
flowchart LR
  subgraph Device["Driver's vehicle"]
    Phone["Phone / device<br/>GPS + app permissions"]
    ExpoGo["Expo Go or installed app"]
    Phone --> ExpoGo
  end

  ExpoDev["Expo development server<br/>Metro bundle"]
  ExpoTunnel["Expo tunnel<br/>delivers app bundle"]
  ExpoDev -->|"development bundle"| ExpoTunnel
  ExpoTunnel --> ExpoGo
  ExpoGo --> App["Driving MVP app<br/>trails · groups · tracker · profile"]

  App -->|"EXPO_PUBLIC_API_BASE<br/>HTTPS API requests"| ApiTunnel["API ngrok tunnel"]
  ApiTunnel --> Api["Express API<br/>driving-mvp-api on host"]
  Api --> Sqlite[("SQLite<br/>profiles · groups · trails · runs<br/>leaderboards · photo paths")]
  Api --> Uploads[("API host uploads/<br/>vehicle image bytes")]
  Api -->|"JSON responses + /uploads URLs"| App
  App -->|"route thumbnails + leaderboard"| Driver["Dashboard / driver"]
```

The Expo development tunnel and the API ngrok tunnel are different network paths. Expo's tunnel serves the JavaScript bundle to the device; `EXPO_PUBLIC_API_BASE` points app API calls at the API's HTTPS tunnel. In the combined Windows workflow, `run_all.bat` writes the current API tunnel URL to the app's ignored `.env.local`.

## Selecting and Recording a Group Trail

```mermaid
sequenceDiagram
  actor Driver
  participant App as Expo app on phone
  participant Tunnel as API ngrok HTTPS tunnel
  participant API as Express API
  participant DB as SQLite
  participant Media as uploads/ on API host

  Driver->>App: Sign in and select a profile
  App->>Tunnel: Load groups, trails, vehicles, preferences
  Tunnel->>API: Forward HTTPS requests
  API->>DB: Read user/group/trail/vehicle records
  DB-->>API: Records and photoPath values
  API-->>App: JSON + vehicle photo URLs
  App->>Media: GET /uploads/vehicles/... (when a photo exists)
  Driver->>App: Choose group, trail, and vehicle; start run
  App->>App: Capture GPS route points and calculate run metrics
  App->>Tunnel: POST /api/routes (authenticated)
  Tunnel->>API: Forward route submission
  API->>DB: Store run, group, vehicle, and user references
  Driver->>App: Open trail leaderboard / run list
  App->>Tunnel: GET /api/leaderboard/:trailId and /api/routes
  API->>DB: Query runs and rank by duration
  DB-->>API: Leaderboard and route points
  API-->>App: Run data for list cards, maps, and thumbnails
```

Vehicle-photo uploads use authenticated `POST /api/vehicles/:id/photo` (multipart) or `POST /api/vehicles/:id/photo-base64`. SQLite stores each vehicle's relative `photoPath`; image bytes live in the API host's `uploads/vehicles/` directory. Back up the SQLite database and upload directory together. Neither local databases nor uploaded images should be committed to Git.

## Cloud-Hosted Scaling Target

```mermaid
flowchart LR
  Client["Phone app<br/>EAS build / app store"] -->|"HTTPS"| Edge["API domain + TLS<br/>load balancer / gateway"]
  Web["Optional web app"] -->|"HTTPS"| CDN["Static hosting + CDN"]
  CDN --> Client
  Edge --> API["Stateless API service<br/>containers / app service"]
  API --> DB[("Managed relational DB<br/>PostgreSQL / Azure SQL / RDS")]
  API --> Blob[("Object storage<br/>Azure Blob / S3")]
  API --> Queue["Optional queue / workers<br/>notifications, media tasks"]
  Queue --> DB
  Queue --> Blob
  API --> Observability["Logs · metrics · alerts"]
```

Expo Go and the ngrok tunnels are development conveniences, not production hosting requirements. Build and distribute the mobile app with EAS or platform stores; an optional web client can be hosted on a static web platform/CDN. To scale the API beyond one host, move SQLite to a managed database and local uploads to object storage, then keep API instances stateless behind a stable HTTPS domain. Persist database and media backups independently, and configure allowed origins, secrets, and monitoring for the deployment.

## Reproducible Local Demo Data

The API seed script creates demo profiles and vehicles, but does not include user photos or recorded runs. Run `node seed.js` in the API repository to set up demo accounts, then upload images and record runs from the app to populate leaderboards and route thumbnails. This data is stored locally; a clean clone does not contain personal profiles, runtime screenshots, `data.sqlite`, or uploaded photos. Store local screenshots in the ignored app `demo-captures/` directory for reports.
