# First private-preview smoke check

Run this check on an approved private preview. Use preview-only access and app credentials, a separate preview signing secret, and a dedicated disposable preview database with its own credentials. Keep credential values and the preview address out of the repo and test notes.

## Preflight

1. Name the owner and cleanup deadline before opening any temporary access. Identify the disposable resources and synthetic records in scope, and confirm an approved operator can clean them up after the preview is stopped.
2. Keep preview data isolated and the access gate enabled. Limit temporary network access to the approved test path. Keep broad network access closed by default.

## Smoke check

1. Before seeding anything, open the preview home and `/map` in a fresh private browser window with no preview or SkateGuide session. Confirm the preview access gate blocks both pages. Stop if either page exposes SkateGuide before preview authentication.
2. Once the gate passes, add a synthetic, non-admin SkateGuide account and an approved synthetic spot with known coordinates to the preview database. Use synthetic names and descriptions. The Playwright seeder is reserved for disposable loopback MongoDB.
3. Enter the preview through its access gate and leave SkateGuide signed out. Find the seeded spot on the home page and open its details. Open the map, select the spot marker, and verify it opens the same spot.
4. Sign in with the synthetic SkateGuide account and confirm Profile appears in navigation. Reload the page and confirm Profile is still available. Choose Logout, wait for the login page, then reload it. Confirm Login and Register are available and Profile and Logout are absent while the preview access session remains active.

## Exit checklist

Use this checklist after completion, interruption, or a failed gate. If a gate fails or the run is interrupted, stop the smoke check and close tester access. Keep the access gate in place until the preview is retired.

1. Stop the preview runtime and close its database connection pools. Retire the preview configuration so it cannot be reused to start another instance.
2. Through the approved cleanup access, remove only the identified synthetic records from the disposable preview database. Then remove any test-only network access and revoke the test-only database credentials.
3. Verify through the approved administrative access that the retired preview identity can no longer connect and has no active connections. Keep the runtime stopped and keep credentials out of the verification record.
4. Record the revision, date, and redacted outcomes for the gates and cleanup, including any unfinished action and its owner. Photo uploads and geocoding remain unverified and require separate verification.
