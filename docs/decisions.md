# SkateGuide decision log

Add dated entries when a decision changes direction or constraints. Keep operational credentials, private notes and sensitive security triage out of this public document.

| Date | Decision | Rationale |
| --- | --- | --- |
| 2026-11 | Refactor the existing Next.js app; do not rewrite it. | Preserve the working directory and contribution flows while adding test coverage and upgrading in small steps. |
| 2026-11 | Start with Israel-first discovery and trustworthy contributions. Defer broad social features. | A useful directory and reliable submissions matter before adding feeds or follows. |
| 2026-11 | Use opt-in device location and prioritize Hebrew/RTL with English available. | Visitors should be able to browse without granting permission; locale rollout details still need review. |
| 2026-12-07 | Pilot map and shared navigation first; leave contributed text as authored. Recommendation only, pending rollout and default-language approval. | A confined surface can be tested in both directions without translating user text or committing the rest of the app to a rollout. |
| 2026-12-07 | Use GitHub issues for live work and small, checked PRs. Separate routine changes from product, paid-service, staging and production gates. | Keeps progress reviewable and avoids requiring the product owner for routine coordination. |
| 2026-12 | Use Hebrew and RTL by default for shared navigation and map discovery, with a persistent English switch. Keep user-authored text as written. | Visitors can choose either language, and this rollout is limited to navigation and map discovery. |
