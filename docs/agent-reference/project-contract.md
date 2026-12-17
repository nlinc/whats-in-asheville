# Required project contract

Code paths in the preserved contract are repository-relative unless explicitly absolute; this file is a required route from AGENTS.md.

Current detailed instructions moved intact from the app entry point on October27,2026, with only shared production/review-branch wording clarified. Read the applicable complete contract before app changes, testing, diagnosis or release. This is current guidance, not a chronology-only archive. Direct owner instructions and explicitly narrower app/program restrictions still apply.

# AGENTS.md — Asheville Condo Tracker (whats-in-asheville)

> **Self-maintenance rule.** If a change alters this repo's shape, stack, verification loop, or guardrails, update this file as part of the same change. This rule does not authorize creating a commit.

Remembers what is in Asheville and what to bring next time for Nick and Christina.
The main view follows the device’s current location: Morganton → pack for Asheville;
Asheville → capture next-time and take-home reminders, plus a short departure checkpoint. Location
selection is a device preference, not an inventory filter or a shared household
setting. Search the Asheville memory from either packing list or browse its
illustrated room guide. Saved Morganton inventory and older reminders remain
accessible. A single household has two allowed users. Local storage uses the
original key, with optional Firebase sync.
The service worker supports cold offline starts after one online visit. Sharing,
cloud photos, and some browser voice services need a connection.

## Stack (authoritative)

Vanilla static HTML/CSS/ES modules. No build step, no bundler, no framework.
This is NOT a React/Vite/Next project — do not add a build system, package.json,
or npm dependency unless explicitly asked.

- Firebase services in use: **Hosting, Firestore, Storage, Authentication (Google
  sign-in)**.
- **No Cloud Functions.** There is no `functions/` folder and none should be
  added without an explicit ask — all logic runs client-side in `app.js`.
- Firebase project: `lincoln-second-home` (see `.firebaserc`). Household doc id:
  `asheville-condo` (see `firebase-config.js`).
- Firebase SDK is loaded via versioned CDN ES module imports inside
  `firebase-client.js` (`https://www.gstatic.com/firebasejs/10.12.5/...`), not npm
  packages. Keep that pattern; don't switch to `npm install firebase`.

## Project shape

App entry files live at the **repo root**, with install icons under `icons/`.
There is no `public/` folder. Firebase Hosting's `public` in `firebase.json` is `.`
(the root itself), with `firebase.json`,
`.firebaserc`, `*.rules`, the preview PNG, Markdown, `.git/**`, and `.firebase/**`
excluded via `ignore`. Keep the explicit recursive dot-directory exclusions;
Firebase's general `**/.*` pattern does not exclude their contents.

- App entry / UI shell: `index.html`
- Main client logic (state, rendering, event wiring): `app.js`
- The inline SVG drawing and route in `index.html` use the existing static asset
  list. The four rooms are illustrative shortcuts. Never create inventory from
  an illustration. Keep custom names, standalone room photos and notes reachable
  in the directory. A saved record determines its own room, home and status.
  Retain native dialogs, availability controls and swipe right for Have it or
  left for Bring next time with Undo.
- State: `homes`, `items`, `places` (room photos/notes), `tasks`, `updatedAt`.
  Keep the original `asheville-condo-tracker-v1` localStorage key. Old items and
  tasks without `homeId` migrate to `asheville`; old backups remain importable.
  Both homes still share the original single Firestore household document.
  Items additionally retain `packedForTrip` and `checkedAt`; room photos retain
  `photoUpdatedAt` and `checkedAt`. Old data defaults these safely. A packing check
  never changes inventory status. Only an explicit inventory update / Here now
  changes what is present. Packed needs stay in Confirm arrival across trips
  until confirmed or returned to pending. This section opens in Asheville
  and names the first outstanding item when collapsed at home. Neither the
  pending count nor the copy/export handoff includes packed needs.
  Completed reminders persist and can be unchecked;
  switching locations never clears or resets them. To Morganton uses existing tasks
  with `homeId: morganton`; Next time/packing uses `homeId: asheville`. Neither
  direction moves inventory automatically. Draft text stays separate between the
  two lists; Browser Back restores the selected list. Other-home inventory stays
  in the memory filter; reminders for additional homes stay in a collapsed section.
  Tabs name destinations explicitly: To Asheville, To Morganton, and In Asheville
  (using editable home names). The memory tab shows a saved-entry count; searchable
  items appear before room cards. Compact phone headings keep the list in reach.
  Each item’s native availability picker saves immediately with Undo: Running low,
  Used up, Have it / Restocked, Not sure, and Took home while in Asheville. Used up
  and Took home both set Out; neither changes the item’s saved home.
- Voice capture: optional native SpeechRecognition/webkitSpeechRecognition in
  app.js, started only by a tap. It fills an editable reminder; Add is explicit.
  Cancel capture on navigation/backgrounding and preserve typing on errors.
  **Use in Smart Packer** is an explicit local file handoff, not cloud sharing:
  review at most 100 unfinished reminders/needs from the current direction,
  select entries, then download `lincoln-weekend-reminders` version 1 JSON.
  Only stable source IDs, text/action, destination and export date leave the app;
  exclude photos, accounts, full inventory, completed entries and the other
  destination. The source list and inventory never change. A changed source list
  invalidates an open export review. Verify downloaded bytes with Packer’s parser,
  cancellation, empty selection, both directions and Back/offline behavior.
  Unsupported browsers keep typing/keyboard dictation. No audio storage, AI
  parsing, paid transcription service, dependency, or server endpoint.
- Styles: `styles.css`
- Installable app: `manifest.webmanifest`, `sw.js`, `pwa.js`, and `icons/` (the SVG
  mark, 192px/512px PNG icons, and 180px Apple touch icon). No native wrapper or
  build step. `pwa.js` also fits dialogs to the visual viewport above a keyboard.
- Item room picker: a native select lists defaults, saved item rooms, and room
  photos for the item’s saved home. It preserves existing custom room names.
  Add a new room reveals a required name field. Room is visible outside optional
  details; home selection remains inside those details.
- Item and room-photo forms scroll their fields independently; their Save footers
  remain visible. Keep this separation when editing these forms.
- Navigation: the History API tracks homes, rooms, views, and open dialogs.
  Browser Back closes a form before leaving its room. The standalone Home Screen
  app adds a right swipe from the leftmost 24px; item status swipes exclude this
  edge. Required shared-list decisions cannot be dismissed with Back.
- Firebase browser config (public config + `householdId`): `firebase-config.js`
- Firebase service wrapper (auth, Firestore sync, Storage photo upload): `firebase-client.js`
- Firestore rules: `firestore.rules` — locks `households/asheville-condo` to two
  hardcoded emails (`nlincoln28@gmail.com`, `cspritke@gmail.com`)
- Storage rules: `storage.rules` — same household and two-email lock, scoped to
  `households/asheville-condo/**`
- Hosting/Firestore/Storage config: `firebase.json`
- `.firebaserc`: points at project `lincoln-second-home`
- Project notes and Firebase setup: `README.md`
- Preview image: `asheville-tracker-preview.png` (not deployed — excluded in
  `firebase.json` `ignore`)
- Tests use the Node built-in test runner. There is no package manager or browser build.
- Cloud Functions: none — do not add a `functions/` directory.

## The loop (run before declaring done)

Reserve `PROCESS_TEST_PORT` for the local fixture, then run
`node scripts/hosting-release.mjs gate` for syntax, shared-list, inventory search
and Hosting checks. No browser build or package manager is needed. Also verify
the applicable manual flows:

1. Serve the repo root over HTTP (`python3 -m http.server` works fine), then open
   it in a browser. Do not rely on opening `index.html` as a `file://` URL because
   the app uses ES modules. Exercise the flow you touched:
   - **Local mode** (no sign-in): add/edit an item through the Add item dialog;
     change a saved item’s room using the native picker and add a custom room.
     Reopen/reload to verify its room, photo, details, and packing check survive;
     switching the item’s saved home must refresh that home’s room choices.
     Use its form status select, plus the card’s native availability picker for
     Running low/Used up/Have it or Restocked/Not sure, and Took home in Asheville.
     Verify packing needs, Undo, reload, preserved item details/photos/home, and
     that tapping the native picker does not trigger an item swipe. Swipe right
     and left, then Undo. Delete through the edit dialog and check both cancel
     and confirm. Attach/replace/remove an item photo and open it full size.
   - **Room photos**: Quick photo creates a standalone room/closet card without
     item records. Test update/removal, full-size viewing, notes search, and
     renaming a photographed room (its items move along with it).
   - **Current location**: Morganton opens the packing list; Asheville opens
     next-time capture. The same Asheville reminders/needs appear in both.
     To Morganton adds/checks/copies a separate Morganton-bound list, including
     existing Morganton reminders. Switch between lists, preserve each draft,
     reload, and use Back; checking a take-home task must not move inventory.
     Location is remembered on this device only. Other saved home inventory is
     reachable under Other homes & filters; older reminders remain accessible.
   - **Packing/capture**: add with text only, check/uncheck, remove/Undo, copy.
     With mocked slow sharing, a locally saved reminder clears immediately.
     Text entered next survives the earlier sharing result, list switches and
     Back. A failed local write keeps the submitted draft for retry.
     Check a low/out inventory need and confirm its status is unchanged. Here now
     explicitly updates it after arrival. Confirm arrival must show per-item
     choices on arrival and after returning home. Test Pack again, confirmation
     from both locations, Undo, reload, pending/export counts and separate
     take-home entries. Check keyboard focus after a middle and last action,
     the final remaining item, Undo, collapse and partner edits. Preserve the
     next surviving item or a nearby fallback without taking focus from drafts.
     From that landing point, Ctrl+Z or Command+Z uses the same timed Undo.
     Verify expiry, a second action, a delayed save and native input Undo.
     Completed reminders must survive reload
     and location switches; a repeated completed reminder reopens without duplicates.
   - **Upkeep**: exercise all Leaving Asheville checkpoint paths. Took home adds
     an inventory need; Here now removes it. The departure Morganton shortcut
     opens the Morganton-bound list with capture ready. Refresh only a changed photo or use
     Still looks right for that specific room. Other edits and All set must not
     stamp every photo as checked. Show saved dates honestly for older records.
   - **Voice**: verify final transcript is editable before Add, errors/denial,
     unsupported fallback, and abort on navigation/background or typing. Use
     isolated speech mocks; actual microphone/transcription needs a phone check.
   - **Search and room guide**. From either list, search mixed-case item names and
     room notes. Compare plain text with “Do we have a coffee grinder in Asheville?”
     using two different saved grinders. Keep plain text literal. A matching home
     suffix in a question may narrow the selected scope. Check both homes, empty
     rooms, unknown status, no results, filters and Clear. Preserve the typed
     heading. Try highlighted rooms, custom spaces, photo preview, directory,
     keyboard and Back. Check the guide folds on narrow arrival and expands on
     search. Follow packing progress in both directions with motion on and off.
     The route reflects saved checkmarks. Only explicit arrival changes stock.
   - **Import/Export** (Settings): export/import round-trips both homes, room
     photos, and tasks; also import an old items/tasks-only backup. Check import
     cancel and confirm. Invalid backup entries must not replace existing data.
   - **Sign-in flow** (if `firebase-config.js` has real values and you can reach
     Firebase): Sign In, confirm sharing updates from On this device →
     Connecting → Shared & saved, add an item, confirm it round-trips through Firestore.
     Settings names Nick & Christina’s shared list and shows the signed-in identity
     separately from connection/save status. Check both users and signed-out/local
     states; the household label does not imply both users are currently online. If
     the device has signed-out changes, verify the explicit local-versus-shared
     choice before either list is replaced. For independent changes to items
     or reminders, compare both values, select a side per entry and Save choices.
     Verify both changes survive reload, omission is explicit, and a concurrent
     edit forces review again. Check keyboard and narrow-screen access, whole-list
     fallback and the unchanged device location.
   - **Mobile viewport**: check 390px and 320px widths plus desktop. Search must
     be easy to reach in the memory view; dialogs must fit and swipe must not block vertical
     scrolling. This app is used from a phone while packing.
   - **Asset freshness**: index.html versions its CSS/app URLs and app.js versions
     its firebase-client import with matching release query strings. Bump them
     together when changing browser assets so cached versions cannot mix. Also
     bump the release in sw.js and update its explicit ASSETS list. Service-worker
     updates wait normally. The explicit ↻ Refresh app button in pwa.js checks for
     updates and requests activation of a waiting worker via APPLY_UPDATE. Only
     the requesting window reloads. Block refresh for open dialogs, drafts in
     either list, active voice capture, unresolved shared-list choices, and in-flight
     sharing (tracked through the save promise, not just the status label). Recheck
     safety after async installation and controllerchange; never reload a form.
   - **Installation/offline**: check manifest fields and all icon dimensions;
     Settings must show installation instructions and offline readiness. After
     caching, stop the local HTTP server and cold-reload the app, then add/edit an
     item. The worker must bypass Firebase, authentication, cloud photos, and
     unknown routes. Verify cache update/cleanup separately from household data.
     Test the explicit Refresh button with a staged newer worker and saved data,
     no available update, offline/error cases, both-list drafts, and an edit begun
     during update installation. Other windows must not auto-reload.
   - **Phone keyboard/back**: test a 390px-wide viewport with only 350px of height;
     scroll to Notes and save with the footer still visible. Check actual phone
     keyboard behavior after release. Back must restore rooms/views, close forms,
     and cancel a delete prompt; left-edge back must not change item status.
2. Check the browser console for errors on load and after each action above.
3. If you touched `firestore.rules` or `storage.rules`, re-read them line by
   line — there is no rules emulator/test harness wired up here, so a mistake
   ships straight to prod rules on deploy.
4. If you touched `firebase.json` or deploy Hosting, inspect
   `.firebase/hosting..cache` after deployment. It must list exactly twelve public
   assets: `index.html`, `styles.css`, `app.js`, `firebase-client.js`,
   `firebase-config.js`, `pwa.js`, `sw.js`, `manifest.webmanifest`,
   `icons/app-icon.svg`, `icons/icon-192.png`, `icons/icon-512.png`, and
   `icons/apple-touch-icon.png`. Never deploy `.git`, `.firebase`, docs, rules, or preview
   files from the root-hosted project.

Never claim the work is complete without doing this manual pass, and state in
your report which of the flows above you actually exercised.

## Guardrails

- **Human owns the push by default.** The `origin` remote is
  `https://github.com/nlinc/whats-in-asheville.git`. This repository
  does not currently have a GitHub auto-deploy workflow; publishing requires a
  Firebase Hosting deploy. Do not commit,
  push, or deploy unless the user explicitly requests that exact action.
- **Surgical changes only.** No unrelated refactors, reformatting, or drive-by
  "cleanup."
- **Mobile first.** Verify the mobile layout after any UI change — this is a
  packing-list app used from a phone.
- **No plain `innerHTML` for user-entered data.** Use `textContent` or DOM nodes.
  The only HTML-string renderer is `roomArt`, using fixed SVG path constants.
  Never interpolate household data into it. Imported photo URLs are restricted
  to HTTPS URLs or supported raster data URLs.
- **Two-user access model.** `firestore.rules` and `storage.rules` are both
  hardcoded to two literal emails. Don't genericize this into an open or
  role-based model without being asked — the whole point is it's a private
  household tracker.
- **Firebase config is public, not secret.** The values in `firebase-config.js`
  are normal client-side Firebase config, fine to commit. Don't add a `.env` or
  secrets manager for it. If real API secrets are ever introduced, those go in
  Firebase/Google secret management, never in this repo.
- **Service worker scope.** Cache only the allowlisted public shell assets.
  Never cache Firebase API/authentication responses or cloud photo URLs. Retire
  only caches with the `whats-where-shell-` prefix. Household data stays in the
  original localStorage/Firestore paths. Offline changes remain local; reopening
  online preserves the explicit local-versus-shared choice.
- **Local-first, cloud-optional.** The app must keep working with `firebaseConfig`
  fields empty/missing (pure `localStorage` mode — see `hasConfig` in
  `firebase-client.js`). Don't make Firebase a hard dependency for basic
  add/edit/delete.
- **Simple shared-state model.** Firestore stores the complete home/item/room-photo/task state in
  one household document. A write must compare against the reviewed list in a
  Firestore transaction, including every retry. Offline or signed-out edits stay
  on the device until a fresh shared read and an explicit choice if lists differ.
  Test a fast edit on reconnect, an update during both choices and a concurrent
  write during commit. Use shared list must read the latest state. Use device
  list must stop and ask again if the reviewed shared version changed.
  Save choices selects one complete record per difference by collection and ID,
  including explicit absence. Never choose defaults, combine fields within
  an item, or stage over the device copy before success. Guard the reviewed
  device revision on transaction retry and before applying the result. Keep
  both whole-list options for home, room, photo and uncomparable changes.
  Do not silently overwrite either side or add complex merge machinery without
  an explicit product decision.
- **Photos**: item and standalone room photos are client-compressed by
  `compressImage`, stored inline locally, or uploaded to Storage under
  `households/{householdId}/items/{recordId}/...` when signed in. Local photos
  also upload before sharing on sign-in. Keep both paths working. Replacing,
  removing, or deleting a signed-in cloud photo removes the superseded Storage
  object only after the new shared state saves successfully.
- **Preserve memory.** Do not clear or recreate saved household state during UI
  changes. Current-location preferences are separate from inventory home IDs.
  Never claim an inventory item arrived just because it was checked while packing,
  or a photo was checked because an unrelated reminder or setting changed.
- **Destructive ops**: item deletion and backup import require explicit labeled
  confirmation in the app’s confirmation dialog; retain safe cancel behavior.
  Task deletion is intentionally immediate because tasks are low-stakes. Don't
  remove the item/import confirmations without an explicit request.

## Maintaining this file

Update this AGENTS.md in the same commit whenever you change the project's
shape, stack, the manual verification steps, or a guardrail (e.g. a git remote
gets added, Cloud Functions get introduced, the two-user rules model changes).
A stale AGENTS.md is worse than none — it makes agents confidently wrong.
