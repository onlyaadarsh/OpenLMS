# Production-Ready HLS Adaptive Bitrate Video Streaming & Worker Architecture Plan

This plan details how to add an end-to-end, multi-tenant **HLS (HTTP Live Streaming)** adaptive bitrate (ABR) pipeline to OpenLMS: direct large-file upload, asynchronous **BullMQ + FFmpeg** worker transcoding, reusable **Studio Video Library**, paywall-safe private HLS playback, and an adaptive **`hls.js`** learner player integrated directly with courses and lesson progress tracking.

---

## 1. Current Codebase Gaps & Design Drivers

Inspecting the existing OpenLMS stack highlights four specific constraints this architecture resolves:

1. **Upload Memory & Proxy Bottleneck**
   - Currently, [`LessonBlockBuilder.tsx`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/web/src/components/studio/LessonBlockBuilder.tsx) uploads files via `POST /api/v1/storage/upload` through Next.js rewrites ([`next.config.ts`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/web/next.config.ts)) into [`StorageController`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/api/src/modules/storage/storage.module.ts) (`multer` in-memory `file.buffer`). Multi-hundred-MB or GB lecture videos would time out Next.js or exhaust NestJS memory.
   - **Fix**: Direct-to-storage **S3/R2 Multipart Presigned Uploads** (with chunked upload support for local development) bypassing Next.js proxies and API memory buffering.
2. **Private Paywall Security vs. Multi-File HLS Manifests**
   - Currently, [`EnrollmentService`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/api/src/modules/enrollment/enrollment.service.ts) signs a single `assetKey` URL per block. Private paid courses cannot expose public S3 buckets, and a single presigned S3 URL for `master.m3u8` breaks relative variant playlists (`720p/index.m3u8`) and `.m4s`/`.ts` segments with `403 Forbidden`.
   - **Fix**: **Dynamic Signed Manifest Rewriting** via HMAC-signed short-lived playback tokens on `apps/api` (plus optional CDN Signed Cookies mode for high scale). Zero video segment bytes ever flow through `apps/api` when using S3/R2.
3. **HTTP Range Support on Local Storage**
   - [`LocalStorageService`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/api/src/modules/common/service/Storage/Storage.service.ts) + `serveLocalSignedFile` currently buffers whole files with `fs.readFile` + `res.send(data)` and does not serve `206 Partial Content` / `Accept-Ranges: bytes`, which breaks video scrubbing and fMP4 playback in local development.
   - **Fix**: Stream local files using `fs.createReadStream` with proper HTTP `Range` parsing and MIME headers (`.m3u8`, `.m4s`, `.mp4`, `.ts`, `.vtt`).
4. **CPU Isolation & Reusable Video Assets**
   - `docker-compose.yml` already provisions `mongo:7` and `redis:7-alpine`, and `apps/api` already includes `ioredis`, `@aws-sdk/client-s3`, and `@aws-sdk/s3-request-presigner`. However, there is no tenant-scoped video processing entity (only an unused template [`video.schema.ts`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/api/src/modules/course/schema/video.schema.ts)), and FFmpeg transcoding must not run inside API request workers.
   - **Fix**: Add a dedicated **`apps/worker`** (`@openlms/worker`) workspace app backed by **BullMQ** + Redis, paired with a reusable `VideoAsset` collection managed in Studio and linked cleanly into lessons.

---

## 2. System Architecture & Data Flow

### Component Topology

```mermaid
flowchart LR
    Studio["Studio / Video Library & Lesson Builder"] -->|1. Initiate + Complete Multipart| API["apps/api (NestJS)"]
    Studio -->|2. Direct Parallel Chunk PUT| Storage["Object Storage (S3 / R2 / Local FS)"]
    API -->|3. Enqueue Transcode Job| Redis["Redis (BullMQ Queue)"]
    Redis -->|4. Pop Job| Worker["apps/worker (FFmpeg / FFprobe)"]
    Worker -->|5. Download Source + Upload HLS Tree + Poster/VTT| Storage
    Worker -->|6. Progress + Status Updates| Mongo["MongoDB (VideoAsset)"]
    Learner["Learner Player (hls.js / Safari)"] -->|7. Fetch Lesson + Playback Token| API
    Learner -->|8. GET master.m3u8 / variant.m3u8 (token verified & rewritten)| API
    Learner -->|9. Fetch .m4s Segments + Poster + VTT Directly| Storage
```

### End-to-End Lifecycle Sequence

```mermaid
sequenceDiagram
    actor Creator
    participant Web as Studio Web (apps/web)
    participant API as NestJS API (apps/api)
    participant S3 as S3 / R2 Storage
    participant Q as Redis / BullMQ
    participant W as Video Worker (apps/worker)

    Creator->>Web: Select MP4 / MOV / MKV / WebM file
    Web->>API: POST /api/v1/videos/uploads/initiate
    API-->>Web: videoId + uploadId + partSize
    loop Parallel Part Uploads (with retry)
        Web->>API: POST /api/v1/videos/uploads/:id/part-urls
        API-->>Web: Presigned PutObject / UploadPart URLs
        Web->>S3: PUT chunk directly -> ETag
    end
    Web->>API: POST /api/v1/videos/uploads/:id/complete (ETags)
    API->>S3: CompleteMultipartUpload
    API->>Q: Enqueue transcode job (idempotent jobId)
    API-->>Web: VideoAsset (status: "queued")

    Q->>W: Consume job { videoId, tenantId, sourceKey }
    W->>API: Update VideoAsset (status: "validating")
    W->>S3: Stream source to isolated temp dir
    W->>W: Run ffprobe (streams, duration, rotation, audio)
    W->>W: Run FFmpeg ABR ladder -> fMP4 HLS + poster.webp + storyboard.vtt
    W->>S3: Upload segments first -> variant .m3u8 -> master.m3u8 last
    W->>Mongo: Mark VideoAsset status: "ready" + renditions metadata
    Creator->>Web: Pick ready video in Course / Lesson Builder
```

---

## 3. Data Contracts & Database Design

### 3.1 Shared Contracts (`packages/types/src/video.ts`)

Export typed schemas/enums from `@openlms/types` for API, Worker, and Web:

- **`VideoProcessingStatus`**:
  - `pending_upload` -> `queued` -> `validating` -> `transcoding` -> `packaging` -> `ready` | `failed` | `deleted`
- **`VideoRenditionSchema`**:
  - `name`: `'1080p' | '720p' | '480p' | '360p'`
  - `width`, `height`, `bandwidthBps`, `codecs`, `playlistKey`, `fileSizeBytes`
- **`VideoCaptionTrackSchema`**:
  - `id`, `language` (ISO 639-1), `label`, `format` (`'vtt'`), `assetKey`, `signedUrl?`
- **`VideoAssetSchema`**:
  - `id`, `tenantId`, `title`, `originalFileName`, `mimeType`, `sourceKey`, `sourceSizeBytes`
  - `hlsMasterKey`, `posterKey`, `thumbnailVttKey`, `thumbnailSpriteKey`
  - `durationSeconds`, `width`, `height`, `fps`, `hasAudio`
  - `status`, `progressPercent` (`0..100`), `processingStage`, `errorMessage`, `retryCount`, `processingVersion`
  - `renditions[]`, `captions[]`, `createdAt`, `updatedAt`

### 3.2 Backward-Compatible Lesson Integration (`packages/types/src/course.ts`)

Extend both `LessonContentSchema` (`LessonType.VIDEO`) and the `'video'` variant of `LessonContentBlockSchema` without breaking existing MP4 or external YouTube/Vimeo lessons:

```ts
// Added fields on LessonType.VIDEO and block kind: 'video'
videoAssetId: z.string().trim().max(120).optional(),
hlsStreamUrl: z.string().trim().max(2000).optional(), // Computed server-side on playback access
posterSignedUrl: z.string().trim().max(2000).optional(),
playbackStatus: z.enum(VideoProcessingStatus).optional(),
```

> [!NOTE]
> Authors store only `videoAssetId` (never ephemeral tokens or URLs) in the `Lesson` document. `EnrollmentService.getLessonAccess` dynamically resolves `hlsStreamUrl`, `posterSignedUrl`, and `playbackStatus` at watch time.

### 3.3 MongoDB Schema (`apps/api/src/modules/video/schema/video-asset.schema.ts`)

- Apply `tenantScopePlugin` to enforce strict tenant isolation on every query.
- Indexes:
  - `{ tenant_id: 1, status: 1, createdAt: -1 }` (Studio Video Library listing & filtering)
  - `{ tenant_id: 1, createdBy: 1, createdAt: -1 }`
  - `{ status: 1, updatedAt: 1 }` (sweeper for abandoned `pending_upload` uploads)
- Storage key layout (reusing `StorageAdapter` key conventions):
  - Raw source: `tenants/{tenantId}/videos/{videoId}/source/{sanitizedFileName}`
  - HLS package: `tenants/{tenantId}/videos/{videoId}/hls/v{version}/master.m3u8`, `v0/index.m3u8`, `v0/init.mp4`, `v0/seg_00001.m4s`, ...
  - Media assets: `tenants/{tenantId}/videos/{videoId}/poster.webp`, `storyboard.webp`, `thumbnails.vtt`, `captions/{lang}.vtt`

---

## 4. Transcoding Worker & Encoding Pipeline (`apps/worker`)

### 4.1 Worker Runtime Architecture

Create a new monorepo workspace app `apps/worker` (`@openlms/worker`) registered in `turbo.json`:
- **Queue Engine**: **BullMQ** using `REDIS_URL` (`maxRetriesPerRequest: null`, `enableReadyCheck: false`).
- **Concurrency & Resource Guardrails**:
  - `WORKER_CONCURRENCY` (default `1` per container; scale horizontally across worker replicas rather than running many heavy encodes in one pod).
  - `FFMPEG_THREADS` (capped per process so CPU contention doesn't cause BullMQ lock stalls).
  - Active heartbeat progress updates (`job.updateProgress(...)`) + `lockDuration: 300_000` ms + per-job watchdog timeout (default `30 min`).
- **Idempotency & Retries**:
  - Deterministic BullMQ `jobId`: `video:${videoId}:v${version}`.
  - Automatic retries (`attempts: 3`, exponential backoff: `30s`, `2m`, `10m`) for transient network/storage errors; non-retriable `UnrecoverableError` for corrupt/invalid media files.
  - Graceful `SIGTERM`/`SIGINT`: pause worker intake, terminate active `ffmpeg` child cleanly, allow stalled job recovery or mark interrupted encode cleanly, clean up temp directory in `finally`.

### 4.2 Media Inspection & Adaptive Bitrate (ABR) Ladder

1. **Preflight with `ffprobe`**:
   - Confirm video stream `v:0` exists, inspect `codec_name`, `width`, `height`, `avg_frame_rate`, `duration`, `side_data_list` (mobile portrait rotation), and `a:0` audio stream presence (`hasAudio`).
   - Reject corrupted streams, zero-byte files, or uploads exceeding configurable policy (`VIDEO_MAX_DURATION_SECONDS`, default 4h).
2. **Dynamic Non-Upscaling ABR Ladder (`H.264 + AAC-LC`)**:
   - Filter target rungs so we **never upscale** above source height (always emitting at least the baseline rung `<= sourceHeight`):

| Rendition | Target Height | Video Codec & Profile | Target Bitrate | Maxrate / Bufsize | Audio (`AAC-LC`, 48kHz) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `1080p` | `1080px` | `libx264` High / `yuv420p` | `5000 kbps` | `5350k` / `7500k` | `192 kbps` |
| `720p` | `720px` | `libx264` Main / `yuv420p` | `2800 kbps` | `2996k` / `4200k` | `128 kbps` |
| `480p` | `480px` | `libx264` Main / `yuv420p` | `1400 kbps` | `1498k` / `2100k` | `128 kbps` |
| `360p` | `360px` | `libx264` Baseline / `yuv420p` | `800 kbps` | `856k` / `1200k` | `96 kbps` |

3. **Production FFmpeg Critical Guarantees**:
   - **Aligned GOP Keyframes**: Enforce `-g <2*fps> -keyint_min <2*fps> -sc_threshold 0 -force_key_frames "expr:gte(t,n_forced*2)"` with `-hls_time 6 -hls_playlist_type vod -hls_flags independent_segments` so `hls.js` / Safari switch seamlessly between bitrates with zero audio desync or stall.
   - **Audio-Optional Stream Mapping**: Screen recordings frequently omit audio tracks; adapt `-var_stream_map` dynamically based on `ffprobe` (`v:0,a:0` vs `v:0` video-only) instead of failing.
   - **fMP4 Packaging**: `-hls_segment_type fmp4 -hls_fmp4_init_filename init.mp4` yields compact segments, faster start times, and clean browser MSE appending.
   - **Visual Previews**: Generate `poster.webp` (captured at ~10% of duration) and `storyboard.webp` + `thumbnails.vtt` (1 frame every 10s for hover scrub preview) before uploading.
4. **Atomic Publish Ordering**:
   - Upload all `.m4s` + `init.mp4` segments, poster, and storyboard first (with `Cache-Control: private, max-age=31536000, immutable`), then variant playlists, and **last** upload `master.m3u8` before atomically transitioning `VideoAsset.status = 'ready'`.

---

## 5. Secure Private HLS Delivery & Streaming API

To keep paid course videos completely private while avoiding proxying video bytes through NestJS:

### 5.1 Delivery Modes (`HlsDeliveryService`)

- **Default Mode (`manifest_rewrite`) — Zero Extra Infrastructure (Works on S3, R2, MinIO, & Local Disk)**:
  1. When `EnrollmentService.getLessonAccess` (or Studio admin `?preview=studio`) authorizes a lesson, it verifies the referenced `videoAssetId` is `ready` and mints an HMAC-SHA256 **Playback Token** (`pt`):
     - Payload: `{ sub: userId, tid: tenantId, vid: videoId, lid: lessonId, exp: now + 7200 }`
     - Endpoint `POST /api/v1/videos/:videoId/stream-token` allows active players to refresh an expiring token without reloading the lesson.
  2. `GET /api/v1/videos/:videoId/hls/master.m3u8?pt=<token>`:
     - Verifies `pt` signature + expiration.
     - Reads `master.m3u8` (cached in Redis briefly for sub-5ms response), rewrites each variant playlist URI to `/api/v1/videos/:videoId/hls/variants/:variant/index.m3u8?pt=<token>`, rewrites caption track `#EXT-X-MEDIA` URI if present, and responds with `application/vnd.apple.mpegurl` (`Cache-Control: no-store`).
  3. `GET /api/v1/videos/:videoId/hls/variants/:variant/index.m3u8?pt=<token>`:
     - Verifies `pt` + valid variant path (`v0`..`v3`).
     - Reads variant `index.m3u8` and replaces `#EXT-X-MAP:URI="init.mp4"` and every `seg_*.m4s` URI with **15-minute presigned S3/R2 `GetObject` URLs** (or signed local range URLs in dev).
     - Players fetch 100% of `.m4s` video bytes directly from S3/R2!
- **Enterprise Edge Upgrade Mode (`cdn_signed_cookies`)**:
  - Configurable via `HLS_CDN_BASE_URL` + CloudFront/Cloudflare signing keys to serve entire `tenants/{tenantId}/videos/{videoId}/hls/*` prefixes directly via edge-signed cookies without origin playlist rewrites.

### 5.2 Local Storage Range Upgrade (`StorageAdapter` & `StorageModule`)

- Add `openReadStream({ key, start?, end? })`, `statObject(key)`, and multipart methods to [`StorageAdapter.ts`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/api/src/modules/common/service/Storage/interface/StorageAdapter.ts).
- Upgrade `serveLocalSignedFile` in [`storage.module.ts`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/api/src/modules/storage/storage.module.ts) to stream with HTTP `Range` (`206 Partial Content`) and proper `video/mp4`, `video/iso.segment`, `application/vnd.apple.mpegurl`, `text/vtt` content types.

### 5.3 Course, Deletion & Orphan Safeguards

- **Safe Delete / Reference Protection**: Deleting a `VideoAsset` checks active `Lesson` references (`content.videoAssetId` or `content.blocks[].videoAssetId`); rejects hard delete if referenced (or requires force confirmation), deletes source + entire `hls/` prefix cleanly when purged.
- **Abandoned Upload Sweeper**: Periodic BullMQ repeatable job cleans up `pending_upload` records older than 24h and aborts incomplete S3 multipart uploads so storage costs never leak.

---

## 6. Studio & Learner Web Experience (`apps/web`)

### 6.1 Studio Video Library (`/studio/programs/videos`)

- Add **Video Library** under **Programs** in [`StudioShell.tsx`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/web/src/components/studio/StudioShell.tsx) (plus matching `loading.tsx`).
- **Multipart Drag & Drop Uploader**:
  - Client-side SHA/metadata inspection + `16 MB` chunked S3/R2 multipart upload with live progress %, speed/ETA, pause/resume/retry on network drop.
- **Video Management Table**:
  - Poster thumbnail, duration, status badge, live processing progress bar (short-interval polling / SSE while jobs are active), available ABR resolutions (`1080p`, `720p`, `480p`, `360p`), WebVTT caption upload, HLS preview modal, and `Retry Processing` for failed jobs.

### 6.2 Course / Lesson Integration (`LessonBlockBuilder.tsx`)

- Enhance both `LessonType.VIDEO` and `'video'` content blocks in [`LessonBlockBuilder.tsx`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/web/src/components/studio/LessonBlockBuilder.tsx):
  1. **Choose from Video Library**: Searchable picker showing ready (and currently transcoding) tenant videos with thumbnails & durations.
  2. **Upload Video Here**: Uploads directly via the multipart Video API, immediately creating the `VideoAsset`, triggering automatic HLS transcoding in the background, and saving `videoAssetId` on the lesson even before encoding finishes.
  3. **External URL**: Preserves existing YouTube / Vimeo / direct MP4 URL option cleanly.

### 6.3 Adaptive HLS Learner Player (`apps/web/src/components/player/HlsVideoPlayer.tsx`)

- Install `hls.js` in [`apps/web/package.json`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/web/package.json).
- Integrate into [`RichLessonRenderer.tsx`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/web/src/components/player/RichLessonRenderer.tsx):
  - **Cross-Browser HLS**: Uses `hls.js` (`MSE`) on Chrome/Firefox/Edge and native `<video>` HLS playback on Safari/iOS.
  - **Adaptive Quality Selector**: `Auto (ABR)` + manual resolution lock (`1080p`, `720p`, `480p`, `360p`), showing live active resolution.
  - **Rich Learner UX**: Playback speed selector (`0.75x`–`2x`), WebVTT closed captions, scrub-bar thumbnail hover preview (`thumbnails.vtt`), keyboard shortcuts, poster fallback, and friendly status card if a course preview lesson's video is still transcoding.
  - **Resiliency & Resume Progress**:
    - Auto-recovers transient segment/network errors via `hls.recoverMediaError()`.
    - Automatically refreshes playback token (`pt`) cleanly before expiration.
    - Persists playback timestamp every 15s & on pause/seek via existing `PATCH /api/v1/enrollments/courses/:courseId/lessons/:lessonId/progress` (`watchPositionSeconds` in [`EnrollmentController`](file:///Volumes/CobletSSD/SourceCode/OpenLMS/apps/api/src/modules/enrollment/enrollment.controller.ts)), resuming where the learner left off and optionally marking completion at >=90% watched.

---

## 7. Infrastructure, Implementation Phases & Verification

### 7.1 Infrastructure Updates

- **`docker-compose.yml`**: Add a `worker` service built from a multi-stage Dockerfile (`node:20-bookworm-slim` + `ffmpeg` installed) connected to `mongodb`, `redis`, and shared local upload volume (`uploads/`).
- **Environment Variables** (validated in API & Worker config):
  - `REDIS_URL`, `HLS_STREAM_SIGNING_SECRET`, `HLS_DELIVERY_MODE` (`manifest_rewrite` | `cdn_signed_cookies`), `HLS_CDN_BASE_URL` (optional), `VIDEO_MAX_UPLOAD_BYTES`, `VIDEO_MAX_DURATION_SECONDS`, `WORKER_CONCURRENCY`, `FFMPEG_THREADS`, `RAW_VIDEO_RETENTION_DAYS`.
- **S3 / R2 CORS Config**: Document & test required bucket CORS (`PUT`, `GET`, `HEAD`, `ExposeHeaders: ["ETag"]`) so browser multipart uploads and presigned `.m4s` segment reads succeed across origins.

### 7.2 Phased Implementation Order

1. **Phase 1 — Contracts, Storage & Data Layer (`@openlms/types`, `apps/api`)**
   - Add `packages/types/src/video.ts`, extend `LessonContentSchema` (`videoAssetId`, `hlsStreamUrl`), add multipart + stream-range methods to `StorageAdapter` (`S3StorageService`, `LocalStorageService`), and upgrade `serveLocalSignedFile` for HTTP `Range` `206` responses.
2. **Phase 2 — Video Upload API & Queue Producer (`apps/api`)**
   - Build `VideoModule` (`VideoAsset` schema/repository/service/controller), BullMQ producer, multipart `initiate` / `part-urls` / `complete` / `abort` endpoints, CRUD, caption upload, and abandoned-upload sweeper.
3. **Phase 3 — Transcoding Worker (`apps/worker` + Docker)**
   - Scaffold `apps/worker` (`@openlms/worker`), wire `turbo.json`, BullMQ consumer, `ffprobe` validation, dynamic ABR `ffmpeg` fMP4 pipeline (audio-optional + GOP-aligned), `poster.webp` + `thumbnails.vtt` generation, atomic S3/local upload ordering, and worker Dockerfile/`docker-compose.yml`.
4. **Phase 4 — Private HLS Delivery & Enrollment Gating (`apps/api`)**
   - Implement `HlsDeliveryService` (playback token signing/refresh, Redis-cached `.m3u8` parsing & presigned segment rewriting), wire `EnrollmentService.getLessonAccess` + `Studio` preview mode, and add reference-safe deletion.
5. **Phase 5 — Studio Video Library, Lesson Integration & `hls.js` Player (`apps/web`)**
   - Build `/studio/programs/videos` + multipart uploader, integrate Video Library picker & direct upload into `LessonBlockBuilder.tsx`, build `HlsVideoPlayer` (`hls.js` + ABR + captions + resume `watchPositionSeconds`), and update `RichLessonRenderer.tsx`.

### 7.3 Automated Testing & Verification Plan

- **Unit Tests**:
  - `@openlms/types`: Zod validation for `VideoAssetSchema` & backward-compatible `LessonContentSchema`.
  - `@openlms/api`: Manifest rewriting logic (`master.m3u8` & variant playlist segment URL rewriting, token HMAC expiry/tamper rejection, cross-tenant rejection, `EnrollmentService` gating for `videoAssetId`), HTTP `Range` header parsing for local storage.
  - `@openlms/worker`: ABR ladder selection without upscaling (1080p source vs 480p source vs vertical 9:16 mobile video), audio-less FFmpeg command generation, retry vs `UnrecoverableError` classification, temp directory cleanup.
- **Integration / E2E Smoke Verification**:
  - Upload a real multi-second synthetic FFmpeg test video (both with audio and silent video) -> verify BullMQ worker produces `master.m3u8` + `init.mp4` + `.m4s` + `poster.webp` + `thumbnails.vtt` -> fetch signed `master.m3u8` & variant `.m3u8` as enrolled learner (HTTP 200) vs unauthenticated user on paid course (HTTP 401/403) -> verify `206 Partial Content` on segment read -> verify `hls.js` playback + quality switching + resume position in Studio & Learn UI.
  - Run full `pnpm ci:verify` (`typecheck`, `lint`, `test`, `build`) across all packages including `apps/worker`.
