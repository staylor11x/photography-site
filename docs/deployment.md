# Deployment

The photography site is a static Astro build deployed to the `photography/` prefix of the existing Google Cloud Storage bucket `www.scott-taylor11.com`. The personal site is served at the bucket root by GCS static website hosting behind Cloudflare; the photography site is served at `https://www.scott-taylor11.com/photography/` from the same bucket without DNS changes.

GitHub Actions validates and builds the site on pull requests and `main` pushes. Production deployment runs on `main` or manual dispatch only when explicitly enabled, using keyless Workload Identity Federation and a prefix-scoped GCS sync. Pull-request preview deployments are intentionally not supported because the Astro build has a fixed `/photography` base path.

Deployment remains independent from the personal-site repository: this repository has its own workflow and does not call personal-site workflows. The existing bucket is in `europe-west2` (London); this setup does not create or move buckets.

## How the repository is configured

- `.github/workflows/deploy.yml`:
  - `build` runs on pull requests, pushes to `main`, and manual dispatches. It runs `npm ci` and `npm run build` (including YAML and offline fingerprinted manifest validation without reading image binaries) and uploads `dist/` as an artifact.
  - `deploy` runs for `main` pushes or manual dispatches from `main` when `GCS_DEPLOY_ENABLED` is `true`. A manual dispatch can also run with `dry_run` enabled while `GCS_DEPLOY_ENABLED` is not yet true.
  - The deploy job uses `google-github-actions/auth@v3` with Workload Identity Federation and no long-lived service account keys.
  - The destination is built as `gs://<GCS_BUCKET>/photography/`; the `photography/` prefix is fixed in the workflow and the bucket variable is checked for a non-empty value without slashes. The workflow cannot sync to the bucket root.
  - `gcloud storage rsync dist gs://<bucket>/photography/ --recursive --delete-unmatched-destination-objects` makes the prefix match the current build and removes stale objects only beneath `photography/`.
  - Object cache metadata is applied after a live sync: HTML, JSON, and other files use `public, max-age=0, must-revalidate`; `photography/_astro/**` uses `public, max-age=31536000, immutable`. Image derivatives are served by Cloudflare R2 with long-lived immutable caching rather than from GCS.
- `firebase.json` and `.firebaserc` are retained only as legacy placeholders for a possible future Firebase Storage evaluation and are not used by the active workflow. Firebase Hosting deployment is retired.
- No GCP keys or tokens are stored in the repository. Repository variables supply environment-specific values.

Published image derivatives are stored in Cloudflare R2 and served at `https://images.scott-taylor11.com/photography/images/<slug>/<file>`; committed manifests live in `content/manifests/`, and `site.config.yaml` sets the image base URL. Manual R2 provisioning and local `rclone` setup are documented in [Cloudflare R2 setup](r2-setup.md); the architecture rationale is in [Image storage evaluation](image-storage-evaluation.md). Legacy derivatives under `public/images/` remain until upload verification and explicit approval to remove them from Git; the GCS workflow no longer applies cache metadata to `photography/images/**`.

## Prerequisites

- Access to the Google Cloud project `personal-site-497615` and the existing bucket `www.scott-taylor11.com`.
- Workload Identity Federation provider `projects/78372225567/locations/global/workloadIdentityPools/github-actions-pool/providers/github-provider` and service account `github-actions-deploy@personal-site-497615.iam.gserviceaccount.com`.
- The separate IAM setup must allow `staylor11x/photography-site` to use the existing provider and service account before a live deploy or authenticated dry run can succeed.
- Repository admin access to configure GitHub Actions variables.
- Node.js 22.23.4 or newer and npm for local builds.
- Cloudflare already fronts `www.scott-taylor11.com`; no DNS change is expected for the static site. The separate R2 custom domain `images.scott-taylor11.com` is connected to the bucket during owner setup; see [Cloudflare R2 setup](r2-setup.md). Do not change Cloudflare or DNS settings without explicit approval.

## One-time setup

### 1. Complete WIF access

Complete the separate IAM/WIF access setup for `staylor11x/photography-site`:

- The WIF provider condition must allow the photography repository alongside `staylor11x/personal-site`.
- The existing service account must have `roles/iam.workloadIdentityUser` for the photography repository principalSet.
- Reuse the existing service account; do not create a service account key.

### 2. Add GitHub Actions variables

In GitHub, go to **Settings > Secrets and variables > Actions > Variables** and add:

- `GCP_PROJECT_ID` — `personal-site-497615`.
- `GCP_WORKLOAD_IDENTITY_PROVIDER` — `projects/78372225567/locations/global/workloadIdentityPools/github-actions-pool/providers/github-provider`.
- `GCP_SERVICE_ACCOUNT` — `github-actions-deploy@personal-site-497615.iam.gserviceaccount.com`.
- `GCS_BUCKET` — `www.scott-taylor11.com`.
- `GCS_DEPLOY_ENABLED` — leave unset or `false` until WIF access has been verified and the dry run has been reviewed; set to `true` to enable live deploys on `main` pushes and manual dispatches.

No repository secret is required. Do not store service account JSON keys in GitHub secrets or the repository.

### 3. Dry-run before the first live deploy

After WIF access and variables are configured, run the workflow manually from `main` with `dry_run` enabled. It authenticates and runs `gcloud storage rsync ... --dry-run` without uploading or deleting objects. Review the output to confirm changes are only under `gs://www.scott-taylor11.com/photography/`.

Equivalent local dry run for an authenticated owner:

```bash
npm ci
npm run build
gcloud storage rsync dist gs://www.scott-taylor11.com/photography/ \
  --recursive --delete-unmatched-destination-objects --dry-run
```

Use an account with permission to write to the bucket and set the project if gcloud prompts. Do not run a deploy against `gs://www.scott-taylor11.com/` without the `photography/` prefix.

### 4. Trigger and verify deployment

- **Build validation**: every pull request and push to `main` runs `npm ci` and `npm run build`.
- **Dry run**: run **Actions > Build and deploy to Google Cloud Storage > Run workflow** from `main`, set `dry_run` to `true`, and review the planned prefix changes.
- **Production**: after WIF and dry-run review, set `GCS_DEPLOY_ENABLED` to `true` (and `dry_run` false), then merge to `main` or run the workflow manually from `main`. The workflow syncs `dist/` to `gs://www.scott-taylor11.com/photography/`.

Manual live sync alternative for an authenticated owner (after approval):

```bash
npm ci
npm run build
gcloud storage rsync dist gs://www.scott-taylor11.com/photography/ \
  --recursive --delete-unmatched-destination-objects
```

Then apply the cache metadata described above if deploying manually; the GitHub Actions workflow does this automatically.

## Cloudflare, DNS, and headers

- The existing Cloudflare-fronted `www.scott-taylor11.com` site and GCS static website hosting serve `/photography/` from the `photography/` prefix; no DNS record change is expected.
- GCS static website hosting serves `photography/index.html` for `/photography/` and returns the bucket's configured 404 page for missing paths unless Cloudflare routing is added later.
- GCS object metadata sets `Cache-Control`. GCS static website hosting does not set the security headers that the legacy `firebase.json` configured (`X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`). If those headers are needed, add them with Cloudflare Response Header Transform Rules after explicit approval; do not change Cloudflare in this issue.
- After a deployment, purge Cloudflare cache for the GCS-hosted static site if stale HTML or Astro assets are observed and approved. R2 images use fingerprinted filenames and one-year immutable caching, so normal image updates do not need manual purges.
- Verified on the first deployment: Cloudflare served `/photography/favicon.svg` with `Cache-Control: public, max-age=14400, must-revalidate` even though the GCS object metadata is `public, max-age=0, must-revalidate`. HTML pages, `_astro` assets, and images matched the intended origin cache headers. If an exact favicon TTL matters, use an approved Cloudflare rule rather than changing the workflow metadata.
- `/photography` without a trailing slash returns a GCS 301 to `http://www.scott-taylor11.com/photography/index.html`, which resolves over HTTPS with 200. Missing paths under `/photography/` return a 404 HTML page via Cloudflare.

## Rollback and troubleshooting

- **Root site must stay untouched**: the workflow always appends `/photography/` to the bucket; never change `GCS_BUCKET` to include a path or run a sync against the bucket root.
- **Deploy job skipped**: confirm the event is `push` to `main` or `workflow_dispatch` from `main`, `vars.GCS_DEPLOY_ENABLED` is exactly `true` for live deploy (or `dry_run` is true for a dry run), and the branch is not a pull request.
- **Authentication failure**: complete the separate WIF access setup, confirm `GCP_WORKLOAD_IDENTITY_PROVIDER` and `GCP_SERVICE_ACCOUNT` variables match the project/provider, and confirm the photography repository principal is bound to the service account.
- **Missing variable error**: confirm all four values (`GCP_PROJECT_ID`, `GCP_WORKLOAD_IDENTITY_PROVIDER`, `GCP_SERVICE_ACCOUNT`, `GCS_BUCKET`) are repository variables and `GCS_BUCKET` contains no slash.
- **Wrong prefix or stale files**: inspect the workflow log and `gcloud storage ls gs://www.scott-taylor11.com/photography/`; the dry run should show only paths beneath `photography/`. Do not manually delete bucket root objects.
- **Stale images after deployment**: R2 images use fingerprinted filenames and immutable caching; upload and verify new derivatives before publishing manifests or pages that reference them, and purge GCS/static-site cache only if needed.
- **Rollback**: rebuild the previous commit and sync its `dist/` to the same `photography/` prefix after approval; the personal site at the bucket root is unaffected. Bucket versioning is not configured.

## Local checks

```bash
npm ci
npm run dev
npm run build
npm run preview
```

Open `http://localhost:4321/photography/` for local preview; during `npm run dev`, edits to collections, themes, manifests, and `site.config.yaml` refresh automatically through Astro Content Collections. The build fails on invalid or missing `site.config.yaml`, invalid collection or theme YAML, duplicate or reserved theme filenames, duplicate theme order values, missing or duplicate theme collection references, invalid layout or colour values, duplicate slugs, missing or invalid offline manifests, unsafe or duplicate variant paths, missing target widths, or missing referenced images. It does not read local image binaries.

## Current limitations

- The workflow is configured but live deployment requires the separate WIF access setup and explicit approval; no live deploy is performed by this issue.
- Pull-request preview deployments are intentionally omitted because the site uses a fixed `/photography` base path.
- Images are served from Cloudflare R2 through `images.scott-taylor11.com`; the old `public/images/` files remain only until migration cleanup is approved. Firebase Storage is not configured.
- GCS does not apply the legacy Firebase security headers; Cloudflare header rules are a possible follow-up.
