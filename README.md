# SitePilot

**Your internet. Your control center.**

SitePilot is a local-first Chrome extension for keeping website notes, useful links, reminders, saved websites, quick actions, and optional browsing statistics together. It uses Manifest V3 and does not send data to a server.

## Features

- **Popup:** recognizes the active website, shows its notes and available quick actions, and lets you add a note or reminder.
- **Dashboard:** seven working sections for Dashboard, My Websites, Website Memory, Quick Actions, Reminders, Statistics, and Settings.
- **Website memory:** notes and links are kept in separate profiles by website hostname.
- **Saved websites:** searchable bookmarks with editable descriptions and folder names.
- **Quick actions:** create, edit, delete, and run actions to open a URL or copy saved text; optionally limit an action to one website.
- **Reminders:** create dated reminders, optionally associate them with a website, mark them done, and delete them. Due reminders use Chrome alarms and notifications.
- **Statistics:** optional visit counts and estimated active-tab time, shown as a seven-day chart and most-visited list. Tracking is off by default.
- **Settings:** dark/light appearance, notification and statistics controls, JSON export/import, and statistics reset.
- **Local data:** extension data is saved with `chrome.storage.local` and remains available after Chrome restarts.

## Install in Chrome

1. Download the repository ZIP and extract it, or clone the repository.
2. Open the extracted folder and confirm that `manifest.json` is directly inside it.
   - A GitHub repository ZIP contains a folder such as `sitepilot-main`; select that folder, not the ZIP file.
   - Chrome cannot load a `.zip` archive directly.
3. Open `chrome://extensions` in Chrome.
4. Turn on **Developer mode**.
5. Choose **Load unpacked** and select the `SitePilot` project folder containing `manifest.json`.
6. Pin SitePilot from the Extensions menu for convenient popup access.

After changing files, use the **Reload** button on the extension card. No build step or external package is required.

## Permissions

| Permission | Purpose |
| --- | --- |
| `storage` | Save user-created content and preferences locally. |
| `tabs` | Identify the active website. Tab activity is counted only when the user enables Website statistics. |
| `alarms` | Wake the service worker to deliver scheduled reminders and periodically save active-tab time. |
| `notifications` | Display due reminders when notifications are enabled. |
| `favicon` | Display the active and saved websites' icons using Chrome's favicon service. |
| `clipboardWrite` | Copy text when a user explicitly runs a copy-text quick action. |

SitePilot has no host permissions, content scripts, or remote services. It does not read page contents, use Chrome History, or collect passwords or payment details.

## Statistics and privacy

Statistics start **off**. When enabled in Settings, SitePilot records the hostname and visit count for completed active-tab navigations and estimates time spent on the selected tab while a regular browser window is focused. Data is stored locally. Restricted Chrome pages and pages without an `http` or `https` URL are skipped. The estimate is periodically saved, so the latest partial minute may not be reflected immediately.

Turning tracking off pauses new statistics; it does not erase existing ones. Use **Clear browsing statistics** to remove them. Export files contain all SitePilot data, including any tracked statistics, so keep backups private.

## Chrome API behavior

- Chrome may delay alarms while the device is asleep or the browser is not running. Due reminders are delivered when Chrome can run the extension again; exact-to-the-second delivery is not guaranteed.
- Chrome restricts extensions from accessing internal pages such as `chrome://` pages and some browser-owned tabs. SitePilot displays an unavailable-page state instead of attempting to bypass those restrictions.
- Website profiles use hostnames, so pages on the same hostname share notes and saved links.
- Browsing-time tracking is an estimate based on tab activation and window focus. It is not a full browser-history report and does not inspect page content.

## Project structure

```text
manifest.json
popup.html / popup.css / popup.js
dashboard.html / dashboard.css / dashboard.js
background.js
storage.js
website-detection.js
statistics.js
reminders.js
quick-actions.js
settings.js
assets/
  logo.svg
  icons/
tests/
```

## Development checks

With Node.js installed, run:

```sh
node --test
```

The tests cover local persistence, website-profile separation, URL validation, quick actions, reminders, and time aggregation. JavaScript syntax can be checked with:

```sh
for file in *.js; do node --check "$file"; done
```
