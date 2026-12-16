# Configure Firebase Hosting and deployment workflow

## Context

The Phase 2 spec requires Firebase Hosting configuration and an independent deployment workflow, but Firebase/GCP setup is not in place yet. This issue covers the required setup steps, repository config, and CI workflow so the static Astro site can be deployed safely once project credentials are available. It includes manual setup tasks because cloud/project access cannot be fully automated in-repo.

**Phase:** Phase 2 — Technical foundation / deployment setup
**Agents:** Implementer, Documentation

---

## Acceptance criteria

1. Repository includes Firebase Hosting config for Astro static output (`dist`) with sensible caching headers for fingerprinted/static assets and basic security headers where appropriate.
2. Repository includes a `.firebaserc` placeholder/template (no real project secrets committed) and README/docs notes for selecting the real Firebase project/site.
3. A GitHub Actions workflow validates content, installs dependencies, builds the site, and deploys to Firebase Hosting on `main` (or documents the exact trigger) using GitHub secrets.
4. A PR preview workflow is added if practical with Firebase Hosting preview channels; if not practical, the issue documents the blocker and provides a manual preview-channel command.
5. Workflow includes/executes the same build validation used locally (YAML/content/image reference checks and `npm run build`).
6. Documentation covers manual one-time setup steps: create/select Firebase project in existing GCP project, enable Hosting, create service account or use Firebase GitHub Action auth, required GitHub secrets/variables, custom-domain note (`/photography` vs subdomain), and cost/quota checks.
7. No secrets, service account JSON, project-private identifiers beyond safe placeholders, or personal-domain credentials are committed.
8. - [ ] All documentation affected by this change has been identified and updated

---

## Files likely affected

```
firebase.json
.firebaserc
.github/workflows/deploy.yml
.github/workflows/preview.yml (or combined workflow)
README.md
docs/ (deployment/setup note, if added)
package.json
```

## Files to not touch

```
src/** (unless strictly required for build output/config)
content/collections/**
scripts/process_images.py
docs/photography-website-design-specification.md
docs/photography-website-phase-1-design-specification.md
```

---

## Constraints

- Do not commit secrets, tokens, service account keys, or real environment-specific credentials.
- Keep deployment independent from the personal site; do not couple to personal-site repo/workflows.
- Use Firebase Hosting/static deployment only (no SSR/runtime server required for Phase 2).
- Prefer GitHub Actions + official Firebase Hosting action; avoid custom deploy scripts unless necessary.
- Document manual steps clearly where repo access cannot complete setup.

---

## Definition of done

- A reviewer can run `npm run build` and confirm Firebase config points at the correct output directory.
- A reviewer can inspect workflows and see validate/build/deploy steps and secret names (placeholders only).
- A reviewer can follow the README/setup notes to complete Firebase project connection and trigger a deploy/preview.
