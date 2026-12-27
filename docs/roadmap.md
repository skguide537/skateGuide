# SkateGuide roadmap

**Aim:** a reliable Israel-first directory for skateparks and street spots, with Hebrew/RTL and trustworthy community submissions. Improve the existing Next.js app incrementally. GitHub issues carry live status and acceptance criteria; this document records the order and release gates.

## Baseline

- [#90](https://github.com/skguide537/skateGuide/pull/90) restored typecheck and build gates; [#91](https://github.com/skguide537/skateGuide/pull/91) updated Mongoose; [#92](https://github.com/skguide537/skateGuide/pull/92) modernized Next.js and React; [#93](https://github.com/skguide537/skateGuide/pull/93) added browser smoke coverage; [#94](https://github.com/skguide537/skateGuide/pull/94) refreshed dependencies.
- Baseline main `776af7b`; [post-merge CI #206](https://github.com/skguide537/skateGuide/actions/runs/44995135755) passed. It runs build, types, lint, Jest and Chromium against disposable MongoDB, with separate databases.
- Architecture: Next.js App Router and API route handlers; MUI and client-loaded Leaflet for discovery; service layer and MongoDB via Mongoose plus the native driver; server-side auth and admin flows; Cloudinary images and Geoapify geocoding.
- Pilot: reproducible setup, explicit geolocation and bilingual discovery were tested off-main. Review and ship each separately; no assumptions about rollout.

## Priorities

| Priority | Work | Class |
| --- | --- | --- |
| P0 | [Dependency maintenance](https://github.com/skguide537/skateGuide/issues/95) | Autonomous |
| P0 | [Authorization and privacy regression coverage](https://github.com/skguide537/skateGuide/issues/96) | Autonomous |
| P1 | [Reproducible developer setup](https://github.com/skguide537/skateGuide/issues/97) | Autonomous |
| P1 | [Supported CI action runtimes](https://github.com/skguide537/skateGuide/issues/98) | Autonomous |
| P1 | [Explicit location access](https://github.com/skguide537/skateGuide/issues/99) | Autonomous |
| P2 | [Hebrew/RTL rollout and default language](https://github.com/skguide537/skateGuide/issues/100) | Approved for shared navigation and map discovery |
| P2 | [Contribution moderation and launch gates](https://github.com/skguide537/skateGuide/issues/101) | Product-owner approval |
| P2 | [Real-service staging verification](https://github.com/skguide537/skateGuide/issues/102) | Blocked by external dependency |

## Release readiness

- Verify discovery, search, mobile navigation, account and submission flows against synthetic test data. Use the [private-preview smoke runbook](private-preview-smoke.md) for the first preview check.
- Confirm approved visibility and moderation rules, check language and keyboard navigation, and verify uploads and geocoding in isolated staging.
- Document unresolved risks and rollback choices. Production settings, paid services and public launch are separate approvals.
