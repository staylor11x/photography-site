# Image storage evaluation

This document evaluates moving published image derivatives out of Git and
records **Cloudflare R2 as the adopted image host**. It covers the previous
static approach, the R2 architecture, the implemented publishing workflow,
manifest and URL resolution, fingerprinted caching, security and cost controls,
and rollout status.

The offline implementation is in progress on the issue #21 feature branch:
`site.config.yaml`, offline manifest validation in `src/lib/collections.ts`,
staged fingerprinted derivatives, `content/manifests/<slug>.json`,
`scripts/process_images.py` with `--publish`/`--audit`, migration tooling, and
the workflow cache-header change are in the worktree. R2 provisioning, uploads,
removal of legacy `public/images/**`, and live deployment remain pending owner
setup and explicit approval; see [Cloudflare R2 setup](r2-setup.md), issue #20,
and issue #21.

Pricing, quotas, plan features, and regional availability are time-sensitive.
Figures below were checked on **18 December 2026** against the linked
Cloudflare documentation.

## Recommendation summary

- Move published image derivatives to the dedicated Cloudflare R2 bucket
  `photography-images`, served publicly through the custom domain
  `images.scott-taylor11.com` under the shared path prefix
  `/photography/images/`.
- Store all collection objects under the shared R2 key prefix
  `photography/images/<slug>/...`, giving public URLs of the form
  `https://images.scott-taylor11.com/photography/images/<slug>/<file>`. One
  Free-plan path-prefix rate-limit rule then covers all current and future
  collections without matching `www.scott-taylor11.com` pages.
- Preserve the existing collection YAML structure, Astro components, and
  GCS-hosted static site deployment; replace filesystem image checks with
  offline manifest validation and resolve image URLs from `site.config.yaml`.
- Upload derivatives directly from the owner's machine with a bucket-scoped R2
  token and a CLI uploader (`rclone` recommended); remove image binaries from
  Git going forward.
- Use **fingerprinted filenames** and long-lived immutable caching so updates
  never need manual cache purges.
- Use R2's zero-egress pricing, Cloudflare's cache, the custom domain (with
  `r2.dev` disabled), and the Free-plan WAF/rate-limit/bot/hotlink controls to
  bound abusive traffic. Accept that residual operation charges remain possible
  under extreme cache-miss traffic, and monitor them.
- Do not use Firebase Storage, add a GCP bucket, add Cloudflare Workers, add a
  backend API, add signed URLs, or add user accounts. None of those is needed
  for public static photography assets.

## Previous approach: static images in Git and the existing bucket

Before the R2 migration, images were generated locally, committed to Git, built
into the static site, and synced to the existing GCS bucket alongside HTML, CSS,
and JavaScript. This is the pre-migration baseline retained for evaluation
context; the legacy files remain tracked only until upload verification and
explicit approval to remove them.

### Generation and storage (pre-migration)

- The original `scripts/process_images.py` read source exports from
  `publishing/<slug>/` (Git-ignored) and wrote derivatives and a manifest to
  `public/images/<slug>/`:
  - WebP and JPEG at long edges of 600, 1600, and 2400 pixels, preserving aspect
    ratio without cropping (quality 82).
  - EXIF, GPS, and other source metadata were stripped before saving.
  - `manifest.json` mapped each source filename to its width, height, and
    variant filenames.
- Those derivatives and `manifest.json` were committed to Git under
  `public/images/`. At the time of this evaluation the directory was about
  120 MB across five collections. The planned image library is approximately
  1–2 GB, which is not sustainable as committed Git assets.

### Rendering and URL resolution (pre-migration)

- `src/lib/collections.ts` loaded each collection manifest, resolved `file`
  values to `/images/<slug>/<file>`, and validated at build time that every
  referenced cover and variant existed under `public/`.
- `src/lib/url.ts` applied the Astro `base` (`/photography`), so the public URL
  was `/photography/images/<slug>/<file>`.
- `src/components/CollectionImage.astro` renders a `<picture>` element with a
  WebP `<source>` srcset and a JPEG `<img>` srcset, using manifest dimensions to
  prevent layout shift; this component is unchanged by the migration.
- Astro builds statically; `public/` is copied into `dist/` and collection pages
  are generated under `dist/collections/<slug>/`.

### Serving, caching, and deployment (pre-migration)

- `.github/workflows/deploy.yml` builds `dist/` and runs
  `gcloud storage rsync dist gs://<bucket>/photography/ --recursive
  --delete-unmatched-destination-objects`, then applies object cache metadata:
  - HTML, JSON, and other files: `public, max-age=0, must-revalidate`.
  - `photography/_astro/**`: `public, max-age=31536000, immutable`.
  - The workflow no longer applies cache metadata to `photography/images/**`;
    R2 images use immutable caching through the custom domain.
- The destination for static HTML/CSS/JS remains the `photography/` prefix of
  the existing bucket `www.scott-taylor11.com` in `europe-west2` (London),
  served by GCS static website hosting behind Cloudflare. The bucket root serves
  the personal site.
- Before the migration, image filenames were not fingerprinted, so image caching
  was limited to one day.
- Git history contains the previously committed images; bucket versioning is
  not configured (see [Deployment](deployment.md)).
- `firebase.json` and `.firebaserc` are legacy placeholders only and are not used
  by the active workflow.

## Chosen architecture: Cloudflare R2

### Implemented arrangement

- One R2 bucket dedicated to published photography derivatives:
  `photography-images` (Standard storage, Automatic location).
- All collection objects live under the shared key prefix
  `photography/images/<slug>/...`, so the custom domain exposes them at
  `https://images.scott-taylor11.com/photography/images/<slug>/...`.
- The custom domain `images.scott-taylor11.com` connects to the bucket. The
  domain is a new hostname in the existing Cloudflare zone/account that already
  fronts `www.scott-taylor11.com`; no new Cloudflare account or DNS provider is
  needed.
- Public read access is only through the custom domain. R2 buckets are private
  by default; connecting a custom domain exposes the bucket read-only
  (`GET`/`HEAD` only) through Cloudflare. Object keys are not listable at the
  bucket root.
- The `r2.dev` public development URL is disabled. It is rate-limited, not
  suitable for production, does not support caching/WAF/bot controls, and would
  be a second public path to the bucket if left enabled.
- No public upload path. Uploads use the S3-compatible API with a scoped API
  token from the owner's machine only. The custom domain refuses writes.
- No Firebase Storage, no new GCP bucket, no IAM/WIF changes, and no change to
  how the static HTML/CSS/JS is built or deployed.

R2 has not been provisioned by an agent. Manual provisioning, local `rclone`
configuration, and verification steps are documented in
[Cloudflare R2 setup](r2-setup.md) and tracked in issue #20.

### Integration with the existing Cloudflare setup

- The existing Cloudflare zone continues to front the personal site on GCS. R2
  sits alongside it and serves only the image hostname.
- Cloudflare automatically creates the DNS record/CNAME and certificate for the
  R2 custom domain. Caching, Cache Rules, WAF, rate limiting, bot controls, and
  hotlink protection apply to that hostname under the existing zone.
- The R2 S3 API endpoint (`https://<account_id>.r2.cloudflarestorage.com`) is
  used only for local uploads and audits; it is not a public origin URL, never
  appears in the site, and requires signed credentials.

### R2 pricing and expected cost

Checked 18 December 2026 from Cloudflare's R2 pricing documentation:

| Component | Free allowance each month | Paid rate (Standard) | Infrequent Access |
| --- | --- | --- | --- |
| Storage | 10 GB-month | $0.015 / GB-month | $0.01 / GB-month, 30-day minimum, no free tier |
| Class A operations (writes, lists, uploads) | 1 million requests | $4.50 / million | $9.00 / million |
| Class B operations (reads, heads, downloads) | 10 million requests | $0.36 / million | $0.90 / million |
| Data retrieval | None | None | $0.01 / GB |
| Internet egress | Free | Free | Free |
| Buckets | First 100,000 included | $0.10 / bucket / month after that | Same |

Notes:

- **Upcoming storage price change:** R2 Standard storage is changing from
  $0.015 to $0.0185 per GB-month for new/re-subscribing pay-as-you-go accounts
  on or after 1 January 2027; existing subscriptions keep $0.015 until
  15 March 2027. Egress and operation rates are unchanged.
- **Use Standard storage.** Infrequent Access has retrieval fees, higher
  operation rates, a 30-day minimum, and no free tier, so it is a poor fit for
  actively viewed website images.
- **Egress is free**, which is the main reason to prefer R2 here. R2 does not
  charge for serving objects to the internet, including through the custom
  domain.
- At the anticipated **1–2 GB** library size, storage falls inside the 10 GB-month
  free allowance, so monthly R2 cost is expected to be **$0** for normal
  personal-site usage:
  - Storage: 1–2 GB vs 10 GB-month free.
  - Class A operations: only uploads/lists by the owner, far below 1 million.
  - Class B operations: reads that miss Cloudflare's cache and reach R2; normal
    site traffic is far below 10 million/month.
- R2 is not completely without potential charges: if usage exceeds the free
  allowances, storage, Class A, and especially Class B operations are billable.
  See [Security and cost protection](#security-and-cost-protection) for the
  abuse scenario and residual exposure. Usage is rounded up to the next billing
  unit (for example, 1,000,001 operations bill as 2 million).
- R2 requires a Cloudflare account (already present for the zone). A paid
  Cloudflare website plan is not required for R2 or for the custom domain.

### Data location

- R2 does not offer a London-specific region. Bucket placement is set once at
  creation via an optional location hint (`weur` for Western Europe, etc.) or
  automatic nearest placement; location hints are best-effort, not a guarantee.
- For European data residency, R2 supports an **`eu` jurisdiction** that
  guarantees objects are stored and processed within the EU, using the
  jurisdiction endpoint `https://<account_id>.eu.r2.cloudflarestorage.com`.
  This is the closest available guarantee for UK/European users; it is not a
  UK-only guarantee, whereas the existing GCS bucket is specifically in
  `europe-west2` (London).
- Choose the bucket location/jurisdiction deliberately at creation; it cannot
  be changed later. For a personal photography portfolio, either `weur` or the
  `eu` jurisdiction is reasonable; pick `eu` if an EU data-residency guarantee
  is desired.
- Cloudflare's CDN caches images at edge locations globally, as it already does
  for the existing site. If data residency must extend to edge caches, that is a
  separate Cloudflare configuration question and is not changed here.
- No bucket or location was created by this document; provisioning is tracked
  in issue #20. The implementation uses the **Automatic** location hint.

## Publishing workflow

### Local experience

1. Export selected photographs locally into `publishing/<slug>/`.
2. Run `scripts/process_images.py`; it stages fingerprinted WebP/JPEG
   derivatives under `publishing/processed/<slug>/`, writes
   `content/manifests/<slug>.json`, and generates a starter collection YAML.
3. For a verified upload, run the processor with `--publish` (after setup and
   approval): it uploads with `rclone copy`, verifies with `rclone check`, and
   writes or replaces the manifest only after verification succeeds.
4. Commit the collection YAML, verified manifest, and any `site.config.yaml`
   change (no image binaries) to Git.
5. GitHub Actions builds and deploys the static website to the existing GCS
   prefix as before.

YAML authoring, metadata review, and Git-based content review stay the same.
Local preview reads images from R2, so upload and verification are needed for
images to load; offline processing and builds do not require `rclone`.

### Processor implementation

The implemented processor keeps `scripts/process_images.py` as the single entry
point and adds an optional `--publish` step, so offline processing still works
without an uploader or credentials. A separate migration helper,
`scripts/migrate_images.py`, converted existing collections' manifests and
staged derivatives.

Implemented behavior:

- Staged derivatives live in the Git-ignored `publishing/processed/<slug>/`
  directory rather than `public/images/`.
- Manifests live in `content/manifests/<slug>.json`. Offline runs write a local
  manifest for validation; `--publish` uploads and verifies before writing or
  replacing it, so committed metadata never points at unuploaded objects.
- Fingerprinted filenames make re-runs idempotent at the URL level.
- Existing collection-generation flags (`--layout`, `--no-yaml`, `--overwrite-yaml`, etc.)
  continue to work, and `--audit` compares the remote prefix with all manifests.

### Upload mechanism: rclone vs AWS CLI

Both are simple S3-compatible CLI tools and require an R2 API token. `rclone`
is the documented implementation choice and must be installed locally by the
owner with approval; neither tool is vendored into the repository or needed in
CI.

- **`rclone` (recommended):** has a native Cloudflare R2 provider, is built for
  directory copy/sync, stores its config outside the repository, and supports
  verification (`rclone check`, checksums). Example shape:
  - remote `r2:` configured with provider `Cloudflare`, region `auto`,
    endpoint `https://<account_id>.r2.cloudflarestorage.com`,
    `no_check_bucket = true` for a bucket-scoped token;
  - `rclone copy <staging>/ r2:<bucket>/photography/images/<slug>/ --checksum --header-upload "Cache-Control: public, max-age=31536000, immutable"`.
  - Use `copy` (not destructive `sync`) for routine publishing; use an explicit
    audit/cleanup step for orphaned old derivatives.
- **AWS CLI (viable alternative):** S3-compatible with
  `--endpoint-url https://<account_id>.r2.cloudflarestorage.com` and region
  `auto`; `aws s3 sync --cache-control "public, max-age=31536000, immutable"`.
  Slightly more verbose to configure (endpoint/region per profile) but familiar
  if already installed.
- Avoid adding an SDK or writing an application backend; a CLI tool is enough.

### Credentials and upload security

- Create an R2 API token with **Object Read & Write** permission, scoped to
  **only the photography bucket** (`Apply to specific buckets only`). Do not use
  `Admin Read & Write` or account-wide tokens; a bucket-scoped token cannot list
  or create other buckets or change bucket/account settings.
- Note the scoped Object Read & Write token can read, write, list, and delete
  objects within that one bucket. Keep it local and revoke/rotate it if exposed.
- Store the Access Key ID and Secret Access Key **outside the repository**, for
  example in the user's rclone config (`%APPDATA%\rclone\rclone.conf` on
  Windows) with user-only permissions, or in environment variables populated
  from the OS credential store. Never commit them, place them in `.env` tracked
  by Git, paste them into docs, or store them in GitHub Actions; CI does not
  need R2 credentials because uploads are local and manual.
- No public upload capability, no browser upload interface, no Firebase
  Authentication or user accounts, and no signed URLs/Workers are needed.
  Visitors only ever get read-only public images through the custom domain.

## Image manifests and URL resolution

### Preserve YAML, decouple storage with a base URL

Collection YAML keeps referencing stable logical image identifiers (manifest
keys), for example:

```yaml
cover: "01.jpg"
images:
  - file: "01.jpg"
```

A single site-level configuration value is committed in `site.config.yaml` and
read by `src/lib/collections.ts`:

```yaml
image_base_url: "https://images.scott-taylor11.com/photography/images"
```

The site-level setting avoids repeating the base URL in every collection YAML.
Switching to GCS or another host later requires changing configuration and the
upload target, not rewriting collection data or components. Manifest paths
remain relative to this base (`<slug>/<filename>`), while R2 object keys include
the shared `photography/images/` prefix.

### Manifest shape

The manifest continues to map logical source filenames to dimensions and
relative variant paths, now including the per-variant fingerprinted names:

```json
{
  "schemaVersion": 1,
  "collection": "indonesia",
  "images": {
    "01.jpg": {
      "width": 2400,
      "height": 1600,
      "variants": [
        {
          "width": 600,
          "height": 400,
          "webp": "indonesia/01-a81c93d2f0e4-600.webp",
          "jpg": "indonesia/01-a81c93d2f0e4-600.jpg"
        },
        {
          "width": 1600,
          "height": 1067,
          "webp": "indonesia/01-6ea01d358e83-1600.webp",
          "jpg": "indonesia/01-6ea01d358e83-1600.jpg"
        },
        {
          "width": 2400,
          "height": 1600,
          "webp": "indonesia/01-7a1b5ec54839-2400.webp",
          "jpg": "indonesia/01-7a1b5ec54839-2400.jpg"
        }
      ]
    }
  }
}
```

- Manifest variant paths are **relative** to `image_base_url` (for example
  `indonesia/01-a81c93d2f0e4-600.webp`). The resolved public URL is
  `https://images.scott-taylor11.com/photography/images/indonesia/01-a81c93d2f0e4-600.webp`,
  and the R2 key is `photography/images/indonesia/01-a81c93d2f0e4-600.webp`.
- Collection YAML still references `01.jpg` (the stable manifest key). Changing
  an image changes the fingerprint/filenames in the manifest, not the YAML key.
- `src/lib/collections.ts` resolves `image_base_url + "/" + relativePath` for
  each variant without duplicating the `/photography/images` prefix, and
  continues returning `webpUrl`/`jpgUrl`/`src` so `CollectionImage.astro` needs
  no change.
- Manifests are committed under `content/manifests/<slug>.json`, keeping
  `public/` free of image assets and avoiding publishing build metadata.

### Build-time validation without image binaries

Image files are no longer read from `public/`; the build uses **offline manifest
validation**:

1. Parse `site.config.yaml` and each committed manifest, validating:
   - `image_base_url` is an absolute HTTPS base URL without credentials, query,
     or fragment.
   - `schemaVersion` is supported and `collection` matches the slug.
   - At least one image; each has positive integer width/height.
   - Each image has WebP/JPEG variants covering the `600`, `1600`, and `2400`
     target labels (smaller sources retain native dimensions without upscaling),
     with matching WebP/JPEG fingerprints and target widths, and dimensions
     consistent with the largest variant.
   - Paths are relative (`<slug>/...`), safe (no leading slash, `..`, or URL
     scheme), unique, and use the expected 12-hex fingerprinted filename
     pattern.
2. Cross-check collection YAML:
   - `cover` and every `images[].file` exist as manifest keys.
   - Every referenced image resolves to complete variant metadata and URLs.
3. Fail the build on any missing/invalid reference; no live R2 request and no
   R2 credentials are needed in ordinary CI builds.

### Publish-time verification

- The implemented `--publish` step uploads all staged derivative files with
  `rclone copy --checksum --header-upload "Cache-Control: public, max-age=31536000, immutable"`
  and fails if any upload fails. The manifest is written or replaced only after
  upload and verification succeed, so committed metadata does not point at
  unuploaded objects. Offline mode prints a warning and does not upload.
- Verification runs `rclone check --checksum` against the staged directory and
  `r2:photography-images/photography/images/<slug>/`.
- `--audit` lists objects under `photography/images/`, compares them with all
  manifests, reports missing or orphaned objects, and does not modify or delete
  anything.
- Ordinary website builds stay offline and fast while validation prevents
  broken manifest references.

## Fingerprinted filenames and caching

### Fingerprints

Fingerprinted filenames are implemented for every derivative. Example
manifest-relative paths (R2 keys add the `photography/images/` prefix, and
public URLs add the full base URL); each target has its own fingerprint:

```text
indonesia/01-a81c93d2f0e4-600.webp
indonesia/01-a81c93d2f0e4-600.jpg
indonesia/01-6ea01d358e83-1600.webp
indonesia/01-6ea01d358e83-1600.jpg
indonesia/01-7a1b5ec54839-2400.webp
indonesia/01-7a1b5ec54839-2400.jpg
```

- The implemented processor derives a 12-hex-character SHA-256 prefix from each
  variant's dimensions plus its WebP and JPEG bytes, including processing
  output so changed settings or pixels change the name. WebP and JPEG in the
  same variant pair share a fingerprint; the 600/1600/2400 variants differ.
- When an image or its derivative changes, the filename changes; unchanged
  images keep the same filenames and can be reused without re-upload.
- `content/manifests/<slug>.json` maps the stable YAML key (`01.jpg`) to the
  fingerprinted variant paths, so collection YAML never contains
  storage-specific hashes.

### Cache policy

Apply long-lived immutable caching on the custom image domain:

```http
Cache-Control: public, max-age=31536000, immutable
```

- Set this header on uploaded objects at write time (for example via the upload
  tool's cache-control option/metadata). R2 serves whatever `Cache-Control` was
  stored on the object.
- Add a Cloudflare **Cache Rule** for `images.scott-taylor11.com` so all image
  files are eligible for cache with Edge TTL and Browser TTL of one year (or
  respect the origin one-year header), independent of extension defaults. Free
  plan supports up to 10 Cache Rules and long TTLs (minimum edge TTL 2 hours).
- Configure the cache key to **ignore the query string** for the image host
  (available on the Free plan), so cache-busting query parameters cannot force
  origin reads. This is safe because image responses do not vary by query.
- No manual cache purge is needed for normal updates: changed images get new
  fingerprinted URLs, and the updated pages/manifests reference the new URLs.
  Old URLs may remain cached until their long TTL or can be purged if ever
  necessary.
- When an object is deleted, a Cloudflare cache hit may still serve it until TTL
  expiry; this is acceptable because active pages no longer reference it. Upload
  new objects before publishing pages that reference them.
- Cloudflare caches 404 responses by default; because fingerprinted names are
  new, a cached 404 for a path should not occur in normal publishing order. If
  an object is uploaded at a path previously requested and cached as 404, purge
  that path or wait out the 404 TTL.
- Browser caches retain fingerprinted assets for a year; purging Cloudflare's
  edge cache does not clear browsers, which is another reason not to reuse
  fingerprinted names for different content.

## Security and cost protection

Publicly displayed images can always be downloaded by a determined visitor;
the goal is to prevent abusive traffic from creating significant cost.

### How R2 billing interacts with abuse

- **Egress is $0** from R2 even under heavy downloading, including malicious
  traffic. This eliminates the classic image-hosting bill spike.
- **Cache hits at Cloudflare never reach R2**; a hit consumes Cloudflare CDN
  delivery, not an R2 Class B operation. Thus repeated requests for the same
  image are normally free from R2's perspective.
- **Remaining R2 charges:**
  - Storage: ~1–2 GB is inside the 10 GB-month free tier, so $0 expected; only a
    small charge if account usage exceeds 10 GB-month (at most a few cents per
    month for a couple of GB at current/announced rates).
  - Class A ops: only the owner's uploads/lists; far below 1 million/month and
    impossible for outsiders without credentials.
  - Class B ops: cache misses that reach R2 (including requests for random or
    nonexistent paths, and unique-URL path probing). First 10 million/month are
    free; beyond that $0.36/million. A sustained 100 million origin-hitting
    requests in a month would be about **$32.40**; 1 billion would be about
    **$356.40**. Cloudflare caching, bot controls, and rate limiting make this an
    extreme scenario, but it is the residual variable exposure. R2 has no
    default hard spend cap; monitor usage and set billing alerts.
- Cloudflare's Free website plan has no per-request overage charge; upgrading
  to Pro (~$20/month billed yearly or $25 monthly per domain, checked Dec 2026)
  is a flat predictable cost that unlocks stronger WAF/bot controls if needed.

### Cloudflare protections available on the existing (Free) plan

| Protection | Free plan availability | Role for the image host |
| --- | --- | --- |
| Unmetered DDoS protection | Yes | Automatic L3/4 and HTTP DDoS mitigation at the edge. |
| Cache Rules | Yes (10 rules) | Cache all image types, set one-year edge/browser TTL, ignore query string in cache key. Most bot traffic then never reaches R2. |
| Hotlink Protection (Scrape Shield) | Yes | Blocks image requests with foreign `Referer` for gif/ico/jpg/jpeg/png. Deterrent against casual hotlinking; does **not** cover WebP, allows blank referers/direct downloads, and can be spoofed. |
| WAF custom rules | Yes (5 rules) | Block/challenge suspicious methods or hosts/paths; useful for static-host tightening. Regex is Pro+. |
| Rate limiting rules | Yes (1 rule, IP-based, limited fields, 10-second window/mitigation) | Basic cap on per-IP request bursts; on Free plan scope the rule to the shared `/photography/images/` path prefix (path field only; hostname filtering requires Pro+). |
| Bot Fight Mode | Yes (simple toggle) | Challenges known bot patterns across the zone; cannot be customized/skipped on Free. "Block AI Bots" is an optional toggle. |
| WAF Managed Rules | Free Managed Ruleset only | General protection; full managed rulesets and attack score require Pro/Business. |
| Super Bot Fight Mode | No (Pro/Business+) | Granular bot categories/actions if Free bot controls prove insufficient. |

Available but not necessary: Cloudflare Access (would require authentication,
unsuitable for public images), WAF token authentication (Pro+; introduces
tokens/URLs), Workers (unnecessary backend complexity), signed URLs (unnecessary
for public images). Do not add them.

### Cost-protection recommendations

1. **Disable `r2.dev`** and serve only through the custom domain (so caching,
   WAF, and bot controls apply and there is no alternate public origin).
2. Enable a Cache Rule on `images.scott-taylor11.com`: cache eligible, Edge TTL
   and Browser TTL one year (or respect origin immutable header), cache key
   ignore query string. Ensure WebP and JPEG are cached.
3. Turn on **Bot Fight Mode** and consider **Hotlink Protection** (understanding
   its WebP limitation).
4. Add one Free-plan **rate limiting rule** scoped by the shared path prefix
   `/photography/images/` (for example
   `starts_with(http.request.uri.path, "/photography/images/")`), because the
   Free plan cannot filter by hostname. This covers every current and future
   collection without matching `www.scott-taylor11.com/photography/` pages.
   Start with 120 requests per 10 seconds per IP and a 10-second block, then
   adjust from observed traffic. Add a **WAF custom rule** to block non-read
   methods (`POST`/`PUT` are refused by the custom domain anyway) or obviously
   abusive paths if observed.
5. Monitor R2 usage/operations in the Cloudflare dashboard and configure billing
   notifications. No dependency on manual cache purges for normal updates.
6. Budget for Cloudflare Pro only if free WAF/bot controls prove inadequate;
   it is a flat monthly cost, not metered per request.

### Cache-busting and origin protection

- Ignoring query strings in the cache key defeats `?random=...` cache-busting.
- Random path probing cannot be collapsed into a cached object; each first
  request for a new path can reach R2 as a Class B operation. Rate limiting, bot
  challenges, and DDoS protection reduce this; it cannot be reduced to zero
  while images remain public. This is the main residual cost risk and is bounded
  by the low per-million Class B price.
- The bucket itself stays private; only the custom domain is public and it only
  allows `GET`/`HEAD` (no uploads, no deletes, no listing). There is no public
  origin IP to bypass Cloudflare; the S3 API requires signed credentials.
- Do not expose the bucket name/account S3 endpoint or tokens in frontend code,
  logs, or Git.

## Alternatives considered

| Option | Assessment |
| --- | --- |
| Keep images in Git + existing GCS bucket (status quo) | Simplest today, but repository growth (~120 MB now, 1–2 GB target) is the problem being solved; no longer preferred for image binaries. Continue using GCS for the static site itself. |
| **Cloudflare R2 + custom domain (chosen)** | Zero egress, free tier covers 1–2 GB storage, S3-compatible local upload, existing Cloudflare account/zone provides custom domain, cache, WAF/bot/rate-limit controls, and simple scoped credentials. Minimal new infrastructure; no GCP/Firebase changes; no Workers/backend. |
| Firebase Storage | Requires Blaze billing; new buckets get no-cost allowance only in US regions (London has none); adds Firebase project/rules/tokenized-URL complexity; unnecessary without auth or client uploads. Not preferred. |
| Dedicated GCS bucket (e.g. `europe-west2`) | Viable fallback if London-specific data residency is mandatory. Adds a bucket, IAM/WIF binding, and deploy/upload setup, and internet egress is billed (Cloudflare may absorb most traffic, but R2's zero egress is simpler/cost-predictable). Not preferred unless data-residency requirements demand it. |

The static site's HTML, CSS, JS, and Astro build remain on GCS with the existing
GitHub Actions workflow; only image binaries move to R2. No additional GCP
bucket unless a compelling reason (such as strict London residency) emerges.

## Existing infrastructure and migration

Keep the existing personal site infrastructure unchanged:

- GCS bucket `www.scott-taylor11.com` in `europe-west2` (London), static website
  hosting behind Cloudflare, and its GitHub Actions deployment workflow using
  the shared GCP service account and Workload Identity Federation remain as they
  are.
- The photography repository `staylor11x/photography-site` remains separate and
  keeps deploying its static build to the `photography/` prefix.
- R2 is alongside for images only; Cloudflare zone/DNS needs the
  `images.scott-taylor11.com` custom-domain connection during owner setup
  (tracked in #20). Do not change the personal website's hosting or deployment.

### Rollout status (issues #20 and #21)

1. Bucket `photography-images`, custom domain `images.scott-taylor11.com`,
   Standard storage, Automatic location, and rclone are chosen and documented
   in [Cloudflare R2 setup](r2-setup.md).
2. Owner provisioning in Cloudflare (bucket, custom domain, `r2.dev` disabled,
   Cache Rule, path-prefix rate-limit rule, bot/WAF review, billing alerts) is
   tracked in #20 and has not been confirmed complete.
3. The bucket-scoped Object Read & Write token and local rclone config are owned
   by the owner outside the repository; agents must not handle them.
4. The offline implementation in #21 is present on the feature branch:
   `scripts/process_images.py` fingerprints/stages derivatives, writes
   manifest-relative paths, supports `--publish` and `--audit`, and
   `site.config.yaml` plus `src/lib/collections.ts` provide URL resolution and
   offline validation. `scripts/migrate_images.py` generated five manifests and
   594 staged derivatives from the existing collections.
5. Uploads beneath `photography/images/<slug>/`, remote verification, and
   removal of legacy `public/images/**` binaries remain pending owner setup and
   explicit approval. Git history still contains previously committed images
   unless a history rewrite is separately approved.
6. Docs and the workflow cache-header change are updated in #21; live deployment
   and cutover are still separate, approved steps. GCS rsync with
   `--delete-unmatched-destination-objects` removes old static image files from
   the `photography/` prefix once they leave `dist/`; confirm the bucket
   root/personal site is untouched.
7. Run `--audit` after upload/migration and periodically, and monitor R2 usage.

### Risks and mitigations

- **Broken image references:** manifest validation plus publish-time upload
  verification; commit manifest only after successful verified upload.
- **Credential leakage:** bucket-scoped token, stored outside Git, never in CI;
  rotate/revoke on suspicion; no upload access in public clients.
- **Accidental deletion/overwrite:** upload before publishing; use `rclone copy`,
  keep original exports locally/elsewhere; optional bucket lock rules/lifecycle
  rules for retention; R2 object versioning is not assumed, so plan backup
  explicitly.
- **Cost from cache-miss/bot traffic:** ignore-query cache key, cache rules, Bot
  Fight Mode, path-prefix rate limiting, WAF, DDoS protection, usage monitoring
  and billing alerts; residual Class B exposure remains bounded but nonzero.
- **Data residency:** R2 has no London region; use `weur` hint or `eu`
  jurisdiction if EU residency is required; Cloudflare edge caches are global.
- **Tooling dependency:** `rclone` is the chosen uploader and must be installed
  with owner approval; the image processor still works offline without it.
- **Cache/cutover issues:** fingerprinted URLs avoid purges; upload-before-link
  ordering; verify old GCS image URLs are no longer referenced before removal.

## Decision

Adopt **Cloudflare R2 with the custom `images.scott-taylor11.com` domain and
shared `/photography/images/` URL/key prefix** as the image-hosting
architecture, retaining collection YAML, Astro rendering, and GCS static-site
deployment while moving image browsing/resolution to offline manifests. The
offline/tooling work is implemented in #21; provisioning, uploads, cleanup of
legacy `public/images/**`, and live deployment remain gated on owner setup and
explicit approval. This document itself authorizes no production change.

## Sources checked (18 December 2026)

- R2 pricing and free tier: <https://developers.cloudflare.com/r2/pricing/>
- R2 public buckets and custom domains: <https://developers.cloudflare.com/r2/buckets/public-buckets>
- R2 caching / enable cache with custom domain: <https://developers.cloudflare.com/cache/interaction-cloudflare-products/r2>
- R2 data location and jurisdictions: <https://developers.cloudflare.com/r2/reference/data-location/>
- R2 API tokens: <https://developers.cloudflare.com/r2/api/tokens/>
- R2 CLI / rclone / AWS CLI: <https://developers.cloudflare.com/r2/get-started/cli>
- R2 consistency/caching caveats: <https://developers.cloudflare.com/r2/reference/consistency>
- R2 lifecycle and bucket locks: <https://developers.cloudflare.com/r2/buckets/object-lifecycles>, <https://developers.cloudflare.com/r2/buckets/bucket-locks>
- Cloudflare Cache Rules and plan availability: <https://developers.cloudflare.com/cache/how-to/cache-rules>
- Cloudflare cache keys (ignore query string by plan): <https://developers.cloudflare.com/cache/how-to/cache-keys>
- Cloudflare edge/browser TTL: <https://developers.cloudflare.com/cache/how-to/edge-browser-cache-ttl>
- Cloudflare WAF plan features and custom rules: <https://developers.cloudflare.com/waf>, <https://developers.cloudflare.com/waf/custom-rules/>
- Cloudflare rate limiting rules and plan availability: <https://developers.cloudflare.com/waf/rate-limiting-rules>
- Bot Fight Mode (Free plan): <https://developers.cloudflare.com/bots/get-started/bot-fight-mode>
- Hotlink Protection: <https://developers.cloudflare.com/waf/tools/scrape-shield/hotlink-protection>
- Firebase Storage locations/pricing (comparison only): <https://firebase.google.com/docs/storage/locations>, <https://firebase.google.com/pricing>
- Cloud Storage pricing (comparison only): <https://cloud.google.com/storage/pricing>
