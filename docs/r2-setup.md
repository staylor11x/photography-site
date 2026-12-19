# Cloudflare R2 setup for image hosting

This is the manual owner runbook for provisioning Cloudflare R2 and local
`rclone` access for the photography image migration described in
[Image storage evaluation](image-storage-evaluation.md). Normal builds and
deployments do not need R2 or any credentials.

Agents must not perform this setup or handle credentials. Keep all API keys,
tokens, rclone configuration, and account identifiers such as the Cloudflare
account ID outside Git, CI, docs, and GitHub issue comments. Never paste secrets
into a terminal transcript or issue; use placeholders in notes.

## Values used by the migration

| Setting | Value |
| --- | --- |
| R2 bucket | `photography-images` |
| Storage class | Standard |
| Location | **Automatic** (location cannot be changed later) |
| Custom domain | `images.scott-taylor11.com` |
| Public image base URL | `https://images.scott-taylor11.com/photography/images` |
| R2 object key prefix | `photography/images/<slug>/...` |
| `r2.dev` public URL | Disabled |
| Cache Rule | Hostname equals `images.scott-taylor11.com`; eligible for cache; one-year edge/browser TTL; ignore query string |
| Rate limit expression | `starts_with(http.request.uri.path, "/photography/images/")` |
| Suggested rate limit | 120 requests per 10 seconds per IP, block for 10 seconds |
| API token | **Object Read & Write**, scoped only to the `photography-images` bucket |
| rclone remote | `r2` |
| Billing notifications | Suggested `$5` and `$20` thresholds (informational, not a hard cap) |

The shared `/photography/images/` path prefix lets one Free-plan rate-limit rule
cover every current and future collection. Do not use `/photography/`: it would
also match the personal site's `/photography/` HTML, CSS, and JavaScript pages.
After cutover, `www.scott-taylor11.com/photography/images/...` is no longer
served; all collection images come from the R2 custom domain.

## 1. Create the bucket and connect the custom domain

1. In the Cloudflare dashboard, open **R2 Object Storage** and create a bucket
   named `photography-images` in the same Cloudflare account as the
   `scott-taylor11.com` zone.
2. Choose **Standard** storage and **Automatic** location. Do not choose
   Infrequent Access or a location that you may need to change later.
3. Keep the bucket private. Public read access is provided only through the
   custom domain.
4. Under the bucket's **Settings > Custom Domains**, connect
   `images.scott-taylor11.com`. Cloudflare creates the required DNS record and
   certificate in the existing zone; wait until the domain is active.
5. Disable the bucket's **Public Development URL** (`r2.dev`). It is
   rate-limited, lacks the cache/WAF/bot controls, and would provide a second
   public path to the bucket.

Do not change hosting, DNS, or other settings for `www.scott-taylor11.com`.

## 2. Add the Cache Rule

In the Cloudflare zone, create a **Cache Rule** with:

- Hostname equals `images.scott-taylor11.com`.
- **Eligible for cache**.
- Edge TTL and browser TTL of one year, or respect the origin's immutable
  one-year header.
- Cache key: **ignore query string**.

Uploaded objects must also carry this header (set by the upload command in
step 5):

```http
Cache-Control: public, max-age=31536000, immutable
```

Fingerprinted filenames mean normal image changes do not require manual cache
purges. Ignoring the query string prevents `?random=...` cache-busting from
forcing extra R2 reads.

## 3. Add the rate-limit rule and review bot controls

Create one **Rate limiting rule** in **Security > WAF** using the path
condition:

```text
starts_with(http.request.uri.path, "/photography/images/")
```

Suggested starting values are 120 requests per 10 seconds per IP with a
10-second block, then adjust from observed traffic. On the Free plan, rate-limit
rules cannot filter by hostname; they support only limited fields such as path
and Verified Bot. Using the shared image path prefix is therefore what makes
one rule cover all collections without touching the personal site's
`/photography/` pages. Hostname filtering requires a paid plan, so do not
attempt to scope this rule by hostname.

Review **Bot Fight Mode** and **Hotlink Protection** without enabling zone-wide
changes that could affect `www.scott-taylor11.com`:

- Bot Fight Mode is zone-wide and cannot be scoped on the Free plan. Leave it
  unchanged initially unless its effect on the personal site has been checked.
- Hotlink Protection applies zone-wide, covers only some extensions, and does
  not cover WebP. Do not enable it zone-wide without checking both sites.
- WAF, Bot Fight Mode, and rate limiting are supplementary to caching; most
  repeated image traffic should be answered by Cloudflare's cache.

## 4. Create the bucket-scoped R2 API token

In **R2 Object Storage > Manage R2 API Tokens**, create an API token with:

- Permission: **Object Read & Write**.
- Scope: **Apply to specific buckets only**, selecting only
  `photography-images`.
- No account-wide or Admin permissions.

Copy the **Access Key ID**, **Secret Access Key** (shown only once), and account
R2 endpoint (`https://<ACCOUNT_ID>.r2.cloudflarestorage.com`) into a password
manager or other location outside the repository. The token can read, write,
list, and delete objects inside that one bucket; revoke and replace it
immediately if it is exposed. Never place it in `.env` files tracked by Git,
GitHub Actions secrets, repository variables, docs, or issue comments.

## 5. Install and configure rclone locally

Installing rclone requires owner approval. On Windows, a documented package
install can be run by the owner:

```powershell
winget install --id Rclone.Rclone
```

Configure a remote named `r2` with the interactive configurator
(`rclone config`) or by editing `%APPDATA%\rclone\rclone.conf` directly. Keep
the file outside the repository and readable only by the owner. The relevant
settings are:

```ini
[r2]
type = s3
provider = Cloudflare
access_key_id = <ACCESS_KEY_ID>
secret_access_key = <SECRET_ACCESS_KEY>
endpoint = https://<ACCOUNT_ID>.r2.cloudflarestorage.com
region = auto
acl = private
no_check_bucket = true
```

`no_check_bucket = true` and `acl = private` are required for a bucket-scoped
token that cannot list all buckets or set bucket-level ACLs. Use the account
R2 endpoint, not a public `r2.dev` URL.

Verify the connection without writing an object:

```bash
rclone version
rclone lsf r2:photography-images
rclone lsf r2:photography-images/photography/images
```

Use `rclone lsf r2:photography-images` to verify the bucket. Do not use
`rclone lsd r2:` as the primary test: a bucket-scoped token is not intended to
list every bucket in the account. Empty output for the image prefix is expected
before uploads.

Do not upload derivatives until setup is complete and the owner has explicitly
approved the upload. When approved, the script defaults the rclone remote
(`r2`), bucket (`photography-images`), key prefix (`photography/images`), and
immutable `Cache-Control` header.

For the existing collections already migrated and staged under
`publishing/processed/`, upload and verify all five with:

```bash
python scripts/process_images.py --publish-staged
```

Or target one slug with, for example:

```bash
python scripts/process_images.py --publish-staged jodipan
```

`--publish-staged` checks that each staged folder matches its existing manifest
before uploading. For each collection it runs `rclone copy --checksum`, verifies
the uploaded files with `rclone check --one-way --checksum`, deletes remote
objects under that collection's prefix that are not in the staged folder, then
runs the exact `rclone check`. Deletion is limited to
`r2:photography-images/photography/images/<slug>/` and never affects other
collections. It does not reprocess images or rewrite manifests.

For a new collection processed from `publishing/<slug>/`, use:

```bash
python scripts/process_images.py publishing/<slug> <slug> --publish
```

After uploads, verify remote state against all committed manifests without
modifying objects:

```bash
python scripts/process_images.py --audit
```

## 6. Configure usage alerts

In **Manage Account > Billing > Billable Usage**, configure billing/usage
notifications using thresholds such as `$5` and `$20`. These alerts are
informational and do not enforce a hard cap. R2 has no default hard spend cap;
monitor storage, Class A operations, and especially cache-miss Class B
operations in the R2 dashboard. Expected normal usage is inside the free tier,
but bot or random-path traffic can still cause origin reads.

## 7. Verify and record the setup

Without sharing secrets, confirm:

- [ ] The private bucket `photography-images` exists in Standard storage with
  Automatic location.
- [ ] `images.scott-taylor11.com` is active on the bucket and `r2.dev` is
  disabled.
- [ ] The Cache Rule is active for the image hostname with one-year TTL and
  query-string ignoring.
- [ ] The rate-limit rule is active on `/photography/images/` with the chosen
  threshold and block duration.
- [ ] Bot Fight Mode and Hotlink Protection settings were reviewed and do not
  unintentionally affect `www.scott-taylor11.com`.
- [ ] The Object Read & Write token is scoped only to `photography-images`.
- [ ] rclone is installed and `rclone lsf r2:photography-images` succeeds with
  credentials stored outside VCS.
- [ ] Billing/usage notifications are configured and their thresholds recorded.
- [ ] The setup summary and any required approvals are recorded in the tracking
  issue without tokens, keys, or config contents.

## Troubleshooting

- **`rclone lsd r2:` fails or returns unexpected results:** use
  `rclone lsf r2:photography-images`; the token is bucket-scoped and does not
  need account-wide bucket listing.
- **403 or signature errors:** confirm the endpoint uses the account ID, region
  is `auto`, the token has Object Read & Write on the right bucket, and both
  `acl = private` and `no_check_bucket = true` are set.
- **Custom domain pending:** wait for Cloudflare DNS/TLS provisioning and check
  that no unrelated `www` DNS records were changed.
- **Personal site affected by rate limiting:** verify the expression is
  `starts_with(http.request.uri.path, "/photography/images/")`, not
  `/photography/` and not a hostname condition that the Free plan cannot use.
- **Stale or missing images:** fingerprinted URLs avoid normal purges; confirm
  the object was uploaded under `photography/images/<slug>/` with the immutable
  cache header and that manifests were only committed after upload verification.
  Cloudflare can also cache a 404 if the URL was requested before the object
  existed; confirm the object with rclone, then purge that exact URL in
  Cloudflare and hard-refresh.
- **Token or rclone config exposed:** revoke the R2 token immediately, create a
  replacement, update the local config, and remove the exposed value from Git or
  any shared location before continuing.
