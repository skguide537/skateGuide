# First private-preview smoke check

Run this check on an approved private preview. Use preview-only access and app credentials, a separate preview signing secret, and a dedicated disposable preview database with its own credentials. Keep credential values and the preview address out of the repo and test notes.

1. Before seeding anything, open the preview home and `/map` in a fresh private browser window with no preview or SkateGuide session. Confirm the preview access gate blocks both pages. Stop if either page exposes SkateGuide before preview authentication.
2. Once the gate passes, add a synthetic, non-admin SkateGuide account and an approved synthetic spot with known coordinates to the preview database. Use synthetic names and descriptions. The Playwright seeder is reserved for disposable loopback MongoDB.
3. Enter the preview through its access gate and leave SkateGuide signed out. Find the seeded spot on the home page and open its details. Open the map, select the spot marker, and verify it opens the same spot.
4. Sign in with the synthetic SkateGuide account and confirm Profile appears in navigation. Reload the page and confirm Profile is still available. Choose Logout, wait for the login page, then reload it. Confirm Login and Register are available and Profile and Logout are absent while the preview access session remains active.
5. Record the revision, date, and pass or fail for each step. Remove the synthetic records when finished. Photo uploads and geocoding require separate verification and are unverified by this check.
