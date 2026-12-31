# Confession Terima Jadi — release contract

New paid `confession-page_dfy` orders receive a private `/form/<projectId>#token=...` link. Self Edit and existing orders retain their previous contract. Customer submissions are immutable revisions. Admin reviews materials in Order Details, then uses **Terapkan bahan & buka Studio** with one confirmation; there are no per-field checklists. Submission never overwrites the Studio draft or published gift.

The simplified import selects changed, nonempty materials that have not already been applied in that revision. Empty optional fields and incomplete reason arrays do not clear existing manual work. Repeating import after manual polishing leaves previously applied fields alone. New MP3 uploads can replace their associated music metadata. The request still uses the current draft hash, revision, path whitelist and a stable applyId for retries. Conflict responses require a fresh review. Only the draft changes; publishing remains a separate Studio action.

The form exposes four optional photo placements directly: puzzle, cover, memory and reasons. New forms default to distinct placements; saved legacy reuse choices remain intact. Replacing distinct placements with one reused photo requires confirmation. Upload size/type validation, storage keys, token purposes, gift renderer, Self Edit and the existing Studio library are unchanged.

The Worker requires `ENVIRONMENT=production`, `DFY_FORM_ENABLED=true`, and the existing ADMIN/ingest secrets plus a dedicated stable `FORM_ACCESS_SECRET`. Keep the form secret stable: changing it invalidates existing form links. Preserve production KV/R2 bindings. Sandbox uses a separate KV namespace and its own secrets. Frontend and Worker must be released separately.

The gateway's `CONFESSION_FORM_ENABLED=true` flag applies only when new fulfillment rows are created. Add nullable columns through the gateway migration first, deploy the product Worker and both frontends, verify them, then activate the gateway flag. Do not change historical fulfillment rows or convert old customer links automatically. On rollback, stop creating new form orders with the gateway flag; keep the form backend available to customers who already received a form.

KV was explicitly selected by the owner. Revision checks, idempotency and the mutex protect local-isolate operations, but they do not provide distributed compare-and-swap or cross-region locking. Concurrent edits from different Cloudflare locations can still conflict. Use one active editor per order; stop and refresh on conflict. This is a known release limitation, not a guarantee of distributed consistency. No Durable Object was added.

Uploaded assets are validated through project-scoped IDs and R2 existence. Referenced assets are looked up directly as well as through the KV listing, so listing propagation does not make a completed upload unusable. Form/Studio saves are spaced to respect KV's per-key write limit. Customer text is preserved literally; admin notes and contact details do not enter the public gift.

Release excludes the unrelated local music-library removal pilot: the old gift renderer, Studio library UI and legacy music save/publish behavior stay intact. The form itself accepts optional MP3 uploads only.

Verification: product tests, full gateway suite with `CONFESSION_PRODUCT_REPO` pointing at this repository, storefront tests/build, remote DOKU sandbox checkout with captured email, and browser QA using synthetic photo/audio. A sandbox paid simulation does not charge money. Production checkout QA must remain pending; never forge a production payment or send a test email to a customer.
