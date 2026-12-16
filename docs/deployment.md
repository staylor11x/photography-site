# Deployment

The photography site is a static Astro build deployed to Firebase Hosting. GitHub Actions validates and builds the site, deploys `main` to the live channel when enabled, and can deploy preview channels for pull requests when enabled.

Deployment is independent from the personal site: this repository has its own workflow and does not call personal-site workflows or deploy files from the personal site.

## How the repository is configured

- `firebase.json` publishes the Astro `dist/` directory, enables clean URLs and trailing slashes, and sets response headers:
  - `/_astro/**` is cached for one year as immutable because Astro fingerprints those filenames.
  - Image files are cached for one day. Current image derivative filenames are not fingerprinted, so they must not use immutable caching unless the naming scheme changes.
  - HTML, JSON manifests, and other files default to `Cache-Control: public, max-age=0, must-revalidate`.
  - Basic security headers are set for all responses: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, and `Permissions-Policy`.
- `.firebaserc` contains safe placeholders only. CI uses the `FIREBASE_PROJECT_ID` repository variable instead of relying on committed project identifiers.
- `.github/workflows/deploy.yml` runs:
  - A build job on pull requests, pushes to `main`, and manual dispatches. It runs `npm ci` and `npm run build`, uploads `dist/`, and validates YAML content, duplicate slugs, theme values, image manifests, and image variant references through the build.
  - A deploy job on pushes to `main` or a manual dispatch from `main` when `FIREBASE_DEPLOY_ENABLED` is `true`.
  - A preview job for same-repository pull requests when `FIREBASE_PREVIEW_ENABLED` is `true`. It deploys a Firebase Hosting preview channel, expires after 7 days, and comments the URL on the pull request.
- Deployment and preview jobs are gated by repository variables so merging this configuration before Firebase is connected does not make `main` fail. The build job still validates every pull request and `main` push.

Images remain static Hosting assets for the initial version. Firebase Storage, a dedicated image bucket, and upload automation are not part of this setup. Moving images to object storage is a separate future decision.

## Prerequisites

- Access to the Google Cloud/Firebase project and permission to manage Hosting, IAM, and service accounts.
- Repository admin access to configure GitHub Actions secrets and variables.
- Node.js 22.23.4 or newer and npm for local builds.
- Optional: the Firebase CLI for manual deploys and preview channels.

## One-time setup

### 1. Check cost and quota usage first

Firebase Hosting's published no-cost allowance is currently up to 10 GB of Hosting storage and 360 MB/day of data transfer per Firebase project. These limits are shared across Hosting sites and preview channels in the same project, so the existing personal site may already consume part of the allowance. Check current usage and pricing before enabling deployment.

- Review current Hosting usage in the Firebase console.
- Keep images compressed and responsive, and avoid loading images below the fold before they are needed.
- Check whether the project is on the Spark or Blaze plan. On Spark, exceeding a Hosting quota can disable Hosting until the quota resets; on Blaze, additional usage is billed.
- Set Google Cloud budget alerts if billing is enabled.
- Recheck current limits and pricing before deployment, since quotas and terms can change:
  - https://firebase.google.com/docs/hosting/usage-quotas-pricing
  - https://firebase.google.com/docs/projects/billing/firebase-pricing-plans

### 2. Select the Firebase project and Hosting site

A Firebase project is backed by a Google Cloud project. Reuse an existing Firebase/GCP project where quota, permissions, and separation are acceptable, or create a dedicated project for the photography site.

Enable Hosting in the Firebase console for the chosen project.

Do not enable deployment until you have confirmed which Hosting site will receive the files:

- The current workflow deploys to the default Hosting site for `FIREBASE_PROJECT_ID`.
- If the project already has a default Hosting site, such as the personal site, do not deploy this repository to that site. Use a separate Firebase project for photography, or create a dedicated secondary Hosting site for photography and configure a Hosting deploy target in `firebase.json`, `.firebaserc`, and the workflow before enabling deployment.
- Firebase projects support multiple Hosting sites with separate content and domains. Deploy targets distinguish them in configuration and CLI commands. See https://firebase.google.com/docs/hosting/multisites.

The `.firebaserc` placeholder can be replaced locally for Firebase CLI commands, but keep environment-specific project and site identifiers out of commits when using the placeholder-only convention. Manual CLI commands can instead pass `--project <firebase-project-id>`.

### 3. Create deployment credentials

The workflow uses the official `FirebaseExtended/action-hosting-deploy` action with a service account JSON secret.

1. In the Google Cloud console, select the same project as the Firebase project.
2. Go to **IAM & Admin > Service Accounts** and create a service account for GitHub Actions, for example `github-photography-hosting`.
3. Grant only the roles needed for Hosting deployment:
   - **Firebase Hosting Admin** (`roles/firebasehosting.admin`)
   - **API Keys Viewer** (`roles/serviceusage.apiKeysViewer`)
   - **Service Usage Consumer** (`roles/serviceusage.serviceUsageConsumer`)
   - Add **Firebase Authentication Admin** only if preview URL authentication-domain updates are needed.
   - Cloud Run or Cloud Functions roles are not needed for this static site.
4. Create and download a JSON key for the service account.
5. Add the full JSON key as the GitHub Actions secret `FIREBASE_SERVICE_ACCOUNT`. Do not commit the key, paste it into workflow files, or store it in the repository.

Workload Identity Federation is a keyless alternative supported by the Firebase action. It would replace the `firebaseServiceAccount` input with an authentication step and additional workflow permissions; it is not enabled in the current workflow. See https://github.com/FirebaseExtended/action-hosting-deploy#authenticate-with-workload-identity-federation-recommended if you want to use it.

### 4. Add GitHub secrets and variables

In the repository, go to **Settings > Secrets and variables > Actions**.

Required secret:

- `FIREBASE_SERVICE_ACCOUNT` — the service account JSON key.

Required variables:

- `FIREBASE_PROJECT_ID` — the Firebase project ID used for builds and deployments.

Opt-in gates:

- `FIREBASE_DEPLOY_ENABLED` — set to `true` only when you are ready for pushes to `main` and manual dispatches from `main` to deploy to the live channel. Leave unset or `false` until the target Hosting site and credentials are verified.
- `FIREBASE_PREVIEW_ENABLED` — set to `true` to deploy preview channels for same-repository pull requests and comment the preview URL. Leave unset or `false` to skip preview deployments. Pull requests from forks still run the build job but do not receive previews because repository secrets are not available to them.

Do not put project IDs, service account JSON, tokens, or domain credentials in `firebase.json`, `.firebaserc`, or workflow files.

### 5. Trigger and verify deployments

- **Build validation**: open a pull request or push to `main`. The build job runs `npm ci` and `npm run build`.
- **Preview**: set `FIREBASE_PREVIEW_ENABLED` to `true`, then open or update a same-repository pull request. The action creates or updates a preview channel and comments its URL. Preview channels expire after 7 days by default.
- **Production**: set `FIREBASE_DEPLOY_ENABLED` to `true`, then merge to `main` or run the workflow manually from `main`. The deploy job publishes to the live channel.

Manual alternatives for an owner with the Firebase CLI installed and authenticated:

```bash
npm ci
npm run build
firebase deploy --only hosting --project <firebase-project-id>
```

Manual preview channel:

```bash
npm run build
firebase hosting:channel:deploy preview-check --expires 7d --project <firebase-project-id>
```

If you configure a secondary Hosting site with a deploy target, include the target in local commands, for example `--only hosting:<target>` for a live deploy and `--only <target>` for a preview-channel deploy. Do not run deploy commands against a project/site until you have verified the target.

### 6. Custom domain

The preferred eventual URL is `scott-taylor11.com/photography`; the alternative is `photography.scott-taylor11.com`.

- A dedicated subdomain such as `photography.scott-taylor11.com` is the simpler option for an independently deployed Firebase Hosting site. Add the custom domain to the photography Hosting site in Firebase and follow the DNS and SSL instructions.
- Serving the site under `/photography` requires the main site or a proxy/router in front of both sites to map that path to this Hosting site. Firebase Hosting custom domains do not natively mount a separate site under a path prefix of another site, so this path option needs additional routing design and coordination with the personal site.
- Do not change DNS or domain settings until the target Hosting site and deployment workflow have been verified.

## Local checks

```bash
npm ci
npm run build
npm run preview
```

The build fails on invalid YAML, missing required fields, duplicate slugs, invalid theme values, missing image manifests, or missing referenced image variants.

## Troubleshooting

- **Deploy or preview job skipped**: confirm the variable is exactly `true`, the event is correct, and the branch is `main` for production deploys. Preview jobs require a same-repository pull request.
- **Authentication failure**: confirm `FIREBASE_SERVICE_ACCOUNT` contains the full service account JSON, `FIREBASE_PROJECT_ID` matches the project, and the service account has the required roles and Hosting API access.
- **Wrong site receives files**: verify whether the project has multiple Hosting sites and whether a secondary site/target is required. Do not enable deployment to a project default site that belongs to another site.
- **Preview comments missing**: confirm the preview job has `checks: write` and `pull-requests: write` permissions and that the pull request is from this repository, not a fork.
- **Stale images after deployment**: current image filenames are not fingerprinted. Wait for the one-day image cache to expire or add a cache-busting/versioning scheme before using longer cache lifetimes.

## Current limitations

- No Firebase project, credentials, or domain are configured in the repository; the first connection and deployment are manual owner tasks.
- No Firebase Storage bucket or upload workflow is included.
- The workflow targets the default Hosting site unless a secondary-site target is configured before enabling deployment.
