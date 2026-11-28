# Separate account access

Live at **https://infini.golf**. Production `dpl_AHZzF965YR1PoK6XvVqUKeihWC36`, immutable deployment `https://infinigolf-eb895phsm-joel-zacharys-projects.vercel.app`, client `index-CLCsaGa3.js`. The final protected preview was `dpl_ERerqSdHnEtVE8g1LSaDYQU7nT5T` at `https://infinigolf-mg9nnmx8l-joel-zacharys-projects.vercel.app`. The same prebuilt output was deployed separately with production environment values and its existing database.

## Behavior

- **Sign in** has Email and Password, with one primary Sign in action. It opens an existing account's progress and private messages; it never posts a display name or creates an account.
- **Keep my progress** has Display name, Email and Password, with one primary Create account action. It upgrades the current guest while retaining the same identity, collection and messages.
- The footer links switch screens. Switching clears the password and prior errors; closing the dialog clears entered credentials. Each form supports Enter and password-manager autocomplete. Pending submissions prevent duplicate requests or switching/closing halfway through an account change; failures show an inline error and retain the entered form for retry.
- A registered player's profile and Collection account buttons open **Your account**, with their name and Sign out. A registered nonstaff player following the staff sign-in path can return to their account; signup is not offered there.
- Guest account access is available from the profile button, Settings, Collection and the two separate buttons on Player Feedback. Settings remains available at narrow widths where the profile chip is hidden. The restricted admin page opens the Sign in screen.

This is a client change: existing account endpoints, authorization, password policy and database schema6 remain unchanged. Password recovery by email is still unavailable and is stated during account creation. Guest progress is preserved by account creation; signing into a different existing account does not merge the guest's collection.

## Evidence and limits

- Build, TypeScript and Vercel packaging passed. `evidence/account-split-build-manifest.json` records the exact built files and hashes.
- Focused account/server and feedback unit suites: **18 passed, 2 cloud-gated skipped**, `evidence/account-split-unit-results.json`.
- Final preview acceptance: **8/8 Chromium/WebKit checks**. Six account cases exercise real signup, saved guest collection, sign-out, incorrect-password errors, subsequent sign-in, reload persistence, Enter, duplicate prevention, failed service retry, credential clearing and the 360px entry points. Two feedback cases exercise real registered staff sign-in, reply, resolution and the player's persisted reply. `evidence/account-split-acceptance-ledger.json` links both final reports.
- Browser writes use isolated preview accounts on the validation database. Auth traces are disabled; retained form screenshots contain empty email/password fields. No owner password, production account registration or production feedback reply was used for acceptance.
- An initial browser run was stopped after its first Chromium case passed: its filter omitted the signup case, and the mobile test was about to click the profile chip that is intentionally hidden at360px. The test now uses Settings → Sign in. The final complete six-case run passed; the interrupted run did not produce a retained JSON report.
- Live smoke: all three public routes serve the new client, PostgreSQL/schema6 health passes, anonymous admin returns401 and guest admin403, and a fresh guest's feedback is empty. See `evidence/account-split-production-smoke.json`.
- Live in-app browser: used the existing Save & reload banner in a separate verification tab, retained the same guest name, and confirmed the two-field Sign in screen and separate three-field Keep my progress screen with empty credentials. The user's original feedback tab and entered credentials were not inspected or submitted.
- Physical phones, native password-manager autofill and the owner's personal password sign-in were not tested. Mobile evidence is browser viewport emulation. The broad game suite was not repeated for this account-only change.

Existing cached clients may show the preceding combined form until they use **Play → Save & reload** when the update banner appears. Player saves and the existing local SQLite database are preserved.
