# What’s where

A small shared memory for Nick and Christina: what is already in Asheville,
and what needs to go in the car next time.

- Choose **I’m in Morganton** to pack, or **I’m in Asheville** to save thoughts for
  next time. The app remembers this choice on the device. Both show the same list.
- Capture a reminder with one text field and Add. Optional **Speak** fills that
  field for review; speech availability depends on the browser and may need an
  online browser speech service. No audio is stored by this app. Phone keyboard
  dictation is also available as a fallback.
- Check things off as you pack. **Packed & done** keeps completed reminders.
  **Confirm arrival** keeps packed inventory separate until you decide. It opens
  in Asheville. Tap **Here now** to confirm stock or **Pack again** to return
  an item to the list. Back home, expand the same section to confirm an item
  is **At Asheville** or pack it again. Both actions offer Undo. Checking a
  box or changing location alone never marks anything in stock.
- **To Morganton** keeps a separate checklist for things returning to Morganton.
  Add with the same quick field or Speak; check off as they go in the car. It
  preserves existing Morganton reminders and never moves inventory on its own.
  Drafts stay separate between the two directions.
- **To Asheville**, **To Morganton**, and **In Asheville** name each destination explicitly.
- **In Asheville** shows a saved-entry count and opens searchable items first,
  followed by closet/room photos. Add an item with just its name; room, shelf, quantity, notes, and category are optional.
  The room picker can move a saved item to an existing room or add a new one.
  Existing inventory for both homes remains under **Other homes & filters**.
- Tap an item’s status to update it immediately: **Running low**, **Used up**,
  **Have it / Restocked**, or **Not sure**, with Undo. In Asheville the same picker
  also offers **Took home**. Used up and Took home both mark it to bring next time.
  Low/missing/uncertain items also appear on the packing list.
- **Leaving Asheville?** offers a short checkpoint: save a reminder, record what
  came home, or update a changed room photo. Only update what changed. A room’s
  **Still looks right** action checks that particular photo. Dates never imply
  that an unrelated save checked the whole inventory.
- **↻ Refresh app** checks for and applies a new app version, or reloads the
  current version. It keeps saved data and asks you to finish forms, drafts in
  either list, or in-flight sharing first. Other windows are not reloaded.
- **Settings & sharing** holds Google sign-in, home names, backup import/export,
  and Home Screen installation instructions.
- On iPhone: Safari → Share → Add to Home Screen, leaving Open as Web App enabled
  if offered. On Android use Install app in the browser menu or Settings button.
- Browser Back returns to the previous view/room and closes forms. In the Home
  Screen app, swipe right from the left edge. Middle-of-item swipes change status
  with Undo. Forms scroll above the phone keyboard and keep Save visible.

Vanilla HTML, CSS, and browser ES modules. No build, npm dependencies, or framework.
Run `python3 -m http.server` from this folder and open the HTTP URL. See AGENTS.md
for the manual verification loop and deployment guardrails.

Existing local data uses the original storage key. Items and tasks from old
backups belong to Asheville. New backups include home names and room photos.
Both homes sync through one private household document with the same two-user
access rules. After editing offline or while signed out, reconnect and choose
what to keep if the two copies differ. For items and reminders, compare
the two versions of each changed entry and pick one per row. **Save choices**
applies those versions together. Choosing the side marked **Omit** removes
that entry from both copies. No choices are preselected. Changes involving
homes, rooms, photos or details that cannot be compared require a whole list.

You can also replace one whole copy. **Use shared list** retrieves the
latest shared copy. **Use device list** replaces the shared copy only if it
has stayed unchanged since the prompt opened. If it changed again, review
the new choice. Photos are compressed locally and uploaded before sharing.

## Firebase setup

Project: `lincoln-second-home`. Household: `asheville-condo`.

1. Enable Cloud Firestore in Native mode.
2. Enable Firebase Storage.
3. Enable Authentication → Google sign-in.
4. Deploy rules and hosting only when explicitly authorized:

```sh
firebase deploy --only firestore:rules,storage,hosting
```

Firebase is optional for local use. Shared inventory and cloud photo access need
sign-in. After one online visit, the service worker caches the app shell for offline
startup. Inventory saved on that device remains available. Sharing and cloud
photos need a connection. Reconnect to review and share offline changes.
During sharing, edits keep saving on this device. **Shared & saved** appears
when the server confirms the current list. If another tab saved a newer list,
reopen this tab to review it before making more changes.
The worker caches only public app assets, never Firebase or authentication
responses. Updates activate after old windows close, or when you explicitly tap ↻ Refresh
app. Only that window reloads, after checking that no work is unfinished.

The manifest, service worker, and icons are static files; there are still no
build dependencies. The twelve-file Hosting allowlist is documented in AGENTS.md.
When changing app code, bump the release query strings in index.html/app.js and
the matching cache release and ASSETS list in sw.js.
# Use reminders in Smart Packer

**Copy list** copies unfinished entries for the current destination. If the
browser blocks clipboard access, the app shows the same list as selectable text.

On either destination list, **Use in Smart Packer** reviews the unfinished
reminders and packing needs for that direction. Choose what to share and download
the reminder file, then import it through **Bring reminders from Asheville** in
Smart Packer’s active packing list. The file includes only selected reminder
text, stable source IDs, destination and export date. It excludes inventory,
photos, account identity and completed entries. Downloading never changes the
source list or inventory. Cancel or an empty selection writes nothing.
