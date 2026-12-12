(() => {
  const PAGE_TITLES = {
    dashboard: "Dashboard", websites: "My Websites", memory: "Website Memory",
    actions: "Quick Actions", reminders: "Reminders", statistics: "Statistics", settings: "Settings"
  };
  const $ = selector => document.querySelector(selector);
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);
  const prettyDate = value => new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  let state = { route: "dashboard", search: "", data: null, website: null, memoryDomain: "" };
  let toastTimer;

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
  }

  function emptyState(symbol, title, copy, button = "") {
    return `<div class="empty-state"><div><span class="empty-symbol">${symbol}</span><h3>${escapeHtml(title)}</h3><p>${escapeHtml(copy)}</p>${button}</div></div>`;
  }

  function pageHeading(eyebrow, title, description, button = "") {
    return `<div class="page-heading"><div><p class="eyebrow">${escapeHtml(eyebrow)}</p><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></div>${button}</div>`;
  }

  function iconForDomain(domain, url = "") {
    const initial = String(domain || "?").replace(/^www\./, "").charAt(0).toUpperCase();
    const source = url || (domain ? `https://${domain}/` : "");
    const fallback = `<span class="site-placeholder">${escapeHtml(initial || "◎")}</span>`;
    return source
      ? `<span class="site-icon-wrap">${fallback}<img class="site-favicon" src="${escapeHtml(chrome.runtime.getURL(`_favicon/?pageUrl=${encodeURIComponent(source)}&size=32`))}" alt="" loading="lazy"></span>`
      : fallback;
  }

  function domainLabel(domain) {
    return String(domain || "").replace(/^www\./, "");
  }

  function routeDomains() {
    const domains = new Set([
      state.website?.domain,
      ...Object.keys(state.data.profiles),
      ...Object.keys(state.data.statistics.visits),
      ...state.data.bookmarks.map(bookmark => SitePilotStorage.domainForUrl(bookmark.url)),
      ...state.data.reminders.map(reminder => reminder.domain),
      ...state.data.actions.map(action => action.domain)
    ].filter(Boolean));
    return [...domains].sort((a, b) => a.localeCompare(b));
  }

  function reminderTime(reminder) {
    return new Date(reminder.dueAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  }

  function renderDashboard() {
    const data = state.data;
    const stats = SitePilotStatistics.summarize(data);
    const upcoming = data.reminders.filter(item => !item.done).sort((a, b) => a.dueAt - b.dueAt).slice(0, 3);
    const recent = Object.entries(data.statistics.lastVisited)
      .sort((a, b) => b[1] - a[1]).slice(0, 5);
    const currentProfile = state.website?.domain ? SitePilotStorage.getProfile(data, state.website.domain) : { notes: [], links: [] };
    const currentActions = state.website?.domain ? SitePilotQuickActions.applicable(data.actions, state.website.domain).slice(0, 4) : [];
    const sitePanel = state.website?.domain
      ? `<div class="current-site-panel"><div class="current-site-top">${iconForDomain(state.website.domain, state.website.url)}<div class="current-site-name"><strong>${escapeHtml(domainLabel(state.website.domain))}</strong><small>${escapeHtml(state.website.title || state.website.url)}</small></div></div><div class="current-site-actions"><button class="button small" data-route="memory">◈ Memory</button><button class="button small" data-route="websites">＋ Save site</button></div></div>`
      : `<div class="current-site-panel"><div class="current-site-top">${iconForDomain("")}<div class="current-site-name"><strong>No website selected</strong><small>Open a regular website and return to SitePilot.</small></div></div></div>`;
    const recentRows = recent.length
      ? recent.map(([domain, timestamp]) => `<div class="site-row">${iconForDomain(domain, `https://${domain}/`)}<div class="site-row-copy"><strong>${escapeHtml(domainLabel(domain))}</strong><small>Last visited ${escapeHtml(prettyDate(timestamp))}</small></div><div class="site-row-trailing"><strong>${data.statistics.visits[domain] || 0}</strong> visits</div></div>`).join("")
      : `<div class="empty-compact">${data.settings.trackStats ? "Your recent websites will appear here as you browse." : "Turn on website statistics in Settings to see recently visited websites."}</div>`;
    const noteList = currentProfile.notes.length
      ? currentProfile.notes.slice(0, 3).map(note => `<div class="memory-note"><p>${escapeHtml(note.text)}</p><small>${escapeHtml(prettyDate(note.createdAt))}</small></div>`).join("")
      : `<div class="empty-compact">${state.website?.domain ? "Save a note to build useful memory for this website." : "Open a website to see its saved notes here."}</div>`;
    const actions = currentActions.length
      ? currentActions.map(action => `<button class="quick-tile" data-run-action="${escapeHtml(action.id)}"><strong>${action.type === "copy" ? "▣ " : "↗ "}${escapeHtml(action.title)}</strong><small>${action.type === "copy" ? "Copy text" : "Open link"}</small></button>`).join("")
      : `<div class="empty-compact" style="grid-column:1/-1">Create quick actions to launch the things you use most.</div>`;
    const reminders = upcoming.length
      ? upcoming.map(item => `<div class="reminder-row"><input class="reminder-check" type="checkbox" data-reminder-done="${escapeHtml(item.id)}" aria-label="Mark ${escapeHtml(item.title)} complete"><div class="reminder-body"><strong>${escapeHtml(item.title)}</strong><small><span class="due-label">${escapeHtml(reminderTime(item))}</span>${item.domain ? `<span>· ${escapeHtml(domainLabel(item.domain))}</span>` : ""}</small></div></div>`).join("")
      : `<div class="empty-compact">You're all caught up. Add a reminder so you don't forget a thing.</div>`;

    return `${pageHeading("YOUR CONTROL CENTER", "Good to see you.", "A calmer, more personal way to keep track of the places you visit online.", '<button class="button primary" data-open-modal="bookmark">＋ Save a website</button>')}
      <section class="welcome-card"><div class="welcome-copy"><p class="eyebrow">YOUR INTERNET. YOUR CONTROL CENTER.</p><h1>Make the web work for you.</h1><p>Keep useful notes, favorite links, and the next thing to do — right alongside every website you visit.</p><button class="button primary" data-route="memory">Explore website memory <span>↗</span></button></div><div class="welcome-art" aria-hidden="true"><span class="art-orbit">⌁</span><i class="orbit-dot one"></i><i class="orbit-dot two"></i></div></section>
      <section class="metric-grid">
        <article class="card metric-card"><div class="metric-top"><span>Saved websites</span><span class="metric-icon">▤</span></div><strong class="metric-value">${data.bookmarks.length}<span class="metric-note">in your library</span></strong></article>
        <article class="card metric-card"><div class="metric-top"><span>Website notes</span><span class="metric-icon">◈</span></div><strong class="metric-value">${Object.values(data.profiles).reduce((sum, item) => sum + (item.notes?.length || 0), 0)}<span class="metric-note">across your sites</span></strong></article>
        <article class="card metric-card"><div class="metric-top"><span>Upcoming reminders</span><span class="metric-icon">◷</span></div><strong class="metric-value">${data.reminders.filter(item => !item.done).length}<span class="metric-note">to keep in mind</span></strong></article>
        <article class="card metric-card"><div class="metric-top"><span>Browsing this week</span><span class="metric-icon">▥</span></div><strong class="metric-value">${data.settings.trackStats ? formatDuration(stats.weeklySeconds) : "Off"}<span class="metric-note">${data.settings.trackStats ? `${stats.totalVisits} visits` : "enable in settings"}</span></strong></article>
      </section>
      <section class="content-grid">
        <div class="card card-section"><div class="card-title-row"><div><h2>Recently visited</h2><p>Your browsing activity, kept on this device.</p></div><button class="link-button" data-route="statistics">View stats ↗</button></div><div class="site-list">${recentRows}</div></div>
        <div class="card card-section"><div class="card-title-row"><h2>Current website</h2><button class="link-button" data-route="memory">Website memory ↗</button></div>${sitePanel}</div>
        <div class="card card-section"><div class="card-title-row"><h2>Website memory</h2>${state.website?.domain ? `<button class="link-button" data-route="memory">View all ↗</button>` : ""}</div>${noteList}</div>
        <div class="card card-section"><div class="card-title-row"><h2>Coming up</h2><button class="link-button" data-route="reminders">All reminders ↗</button></div><div class="reminder-list">${reminders}</div><button class="button small subtle" data-open-modal="reminder">＋ New reminder</button></div>
        <div class="card card-section"><div class="card-title-row"><h2>Quick actions</h2><button class="link-button" data-route="actions">Manage ↗</button></div><div class="quick-grid">${actions}</div></div>
        <div class="card card-section"><div class="card-title-row"><h2>A good place to start</h2></div><div class="quick-grid">
          <button class="quick-tile" data-open-modal="note"><strong>◈ Capture a thought</strong><small>Save a note for this website</small></button>
          <button class="quick-tile" data-route="websites"><strong>▤ Organize your web</strong><small>Browse your saved sites</small></button>
        </div></div>
      </section>`;
  }

  function renderWebsites() {
    const search = state.search.toLowerCase();
    const bookmarks = state.data.bookmarks.filter(item =>
      `${item.title} ${item.url} ${item.description} ${item.folder}`.toLowerCase().includes(search)
    );
    const cards = bookmarks.map(item => `<article class="card bookmark-card">
      <div class="bookmark-top"><div class="bookmark-heading">${iconForDomain(SitePilotStorage.domainForUrl(item.url), item.url)}<h3>${escapeHtml(item.title)}</h3></div><div class="item-buttons"><button class="icon-button" data-edit-bookmark="${escapeHtml(item.id)}" aria-label="Edit ${escapeHtml(item.title)}" title="Edit">✎</button><button class="icon-button" data-delete-bookmark="${escapeHtml(item.id)}" aria-label="Delete ${escapeHtml(item.title)}" title="Delete">×</button></div></div>
      <a class="bookmark-url" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(item.url)}</a>
      <p class="bookmark-description">${escapeHtml(item.description || "No description yet.")}</p>
      <div class="bookmark-footer"><span class="folder-pill">${escapeHtml(item.folder || "Unsorted")}</span><a class="link-button" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a></div>
    </article>`).join("");
    const heading = pageHeading("YOUR PERSONAL LIBRARY", "My websites", "Save the sites you want to find again. Add a description and keep everything organized in folders.", `<div class="toolbar"><input class="search-inline" id="page-search" type="search" placeholder="Search saved sites…" value="${escapeHtml(state.search)}"><button class="button primary" data-open-modal="bookmark">＋ Add website</button></div>`);
    return `${heading}${bookmarks.length ? `<div class="bookmark-grid">${cards}</div>` : `<div class="card">${emptyState("▤", search ? "No websites match that search" : "Your library starts here", search ? "Try another name, URL, description, or folder." : "Save the websites you love and give them a little context.", `<button class="button primary" data-open-modal="bookmark">＋ Save a website</button>`)}</div>`}`;
  }

  function renderMemory() {
    const domains = routeDomains();
    const current = state.memoryDomain || state.website?.domain || domains[0] || "";
    if (current !== state.memoryDomain) state.memoryDomain = current;
    const profile = SitePilotStorage.getProfile(state.data, current);
    const selected = domains.includes(current) ? current : "";
    const options = domains.map(domain => `<option value="${escapeHtml(domain)}" ${domain === selected ? "selected" : ""}>${escapeHtml(domainLabel(domain))}${domain === state.website?.domain ? " · current" : ""}</option>`).join("");
    const notes = profile.notes.length
      ? profile.notes.map(note => `<div class="memory-entry"><div class="memory-entry-body"><p>${escapeHtml(note.text)}</p><small>Saved ${escapeHtml(prettyDate(note.createdAt))}</small></div><button class="icon-button" data-delete-note="${escapeHtml(note.id)}" aria-label="Delete note" title="Delete">×</button></div>`).join("")
      : `<div class="empty-compact">No notes saved for ${escapeHtml(domainLabel(current) || "this website")} yet.</div>`;
    const links = profile.links.length
      ? profile.links.map(link => `<div class="memory-entry"><div class="memory-entry-body"><a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.title)} ↗</a><small>${escapeHtml(link.url)}</small></div><button class="icon-button" data-delete-link="${escapeHtml(link.id)}" aria-label="Delete link" title="Delete">×</button></div>`).join("")
      : `<div class="empty-compact">Keep useful pages and resources close at hand.</div>`;
    const heading = pageHeading("A LITTLE CONTEXT, RIGHT WHERE YOU NEED IT", "Website memory", "Every website gets its own private space for notes and helpful links.", "");
    return `${heading}
      <form class="card profile-select-row" id="profile-domain-form"><label for="profile-domain-input">Open a website profile</label><input id="profile-domain-input" class="field-input" type="url" placeholder="https://example.com"><button class="button" type="submit">Open profile</button></form>
      ${domains.length ? `<div class="card profile-select-row"><label for="profile-select">Your profiles</label><select class="field-select" id="profile-select">${options}</select>${state.website?.domain ? `<button class="button small" data-use-current>Current site</button>` : ""}</div>` : ""}
      ${current ? `<div class="memory-columns">
        <section class="card section-card"><div class="profile-section-title"><div><p class="eyebrow">${escapeHtml(domainLabel(current))}</p><h2>Notes</h2></div><span class="folder-pill">${profile.notes.length} saved</span></div>
          <div class="memory-list">${notes}</div>
          <form class="memory-form" id="add-note-form"><label class="field-label">Add a note<textarea class="field-textarea" name="text" maxlength="3000" placeholder="A detail you'll want to remember…" required></textarea></label><button class="button primary" type="submit">Save note</button></form>
        </section>
        <section class="card section-card"><div class="profile-section-title"><div><p class="eyebrow">USEFUL RESOURCES</p><h2>Saved links</h2></div><span class="folder-pill">${profile.links.length} saved</span></div>
          <div class="memory-list">${links}</div>
          <form class="memory-form" id="add-link-form"><label class="field-label">Link name<input class="field-input" name="title" maxlength="120" placeholder="e.g. Team dashboard" required></label><label class="field-label">URL<input class="field-input" name="url" type="url" placeholder="https://…" required></label><button class="button primary" type="submit">Save link</button></form>
        </section>
      </div>` : `<div class="card">${emptyState("◈", "Choose a website to get started", "Open a profile above or visit a website and use its current profile.")}</div>`}`;
  }

  function renderActions() {
    const search = state.search.toLowerCase();
    const actions = state.data.actions.filter(action => `${action.title} ${action.domain} ${action.url} ${action.text}`.toLowerCase().includes(search));
    const list = actions.length ? actions.map(action => `<div class="action-row"><span class="action-symbol">${action.type === "copy" ? "▣" : "↗"}</span><div class="action-row-copy"><strong>${escapeHtml(action.title)}</strong><small>${action.domain ? `${escapeHtml(domainLabel(action.domain))} · ` : "Any website · "}${action.type === "copy" ? `Copy: ${escapeHtml(action.text)}` : escapeHtml(action.url)}</small></div><button class="button small" data-run-action="${escapeHtml(action.id)}">Run</button><button class="icon-button" data-edit-action="${escapeHtml(action.id)}" aria-label="Edit action">✎</button><button class="icon-button" data-delete-action="${escapeHtml(action.id)}" aria-label="Delete action">×</button></div>`).join("") : `<div class="empty-compact">${search ? "No actions match your search." : "Your quick actions make repetitive browsing a little quicker."}</div>`;
    return `${pageHeading("ONE CLICK, LESS FRICTION", "Quick actions", "Create shortcuts to open a favorite page or copy text you use often. Actions can be available everywhere or just on one website.", `<div class="toolbar"><input class="search-inline" id="page-search" type="search" placeholder="Search actions…" value="${escapeHtml(state.search)}"><button class="button primary" data-open-modal="action">＋ Create action</button></div>`)}
      <section class="card section-card"><div class="card-title-row"><div><h2>Your actions</h2><p>${actions.length} ${actions.length === 1 ? "shortcut" : "shortcuts"}</p></div></div><div class="actions-table">${list}</div></section>`;
  }

  function renderReminders() {
    const active = state.data.reminders.filter(item => !item.done).sort((a, b) => a.dueAt - b.dueAt);
    const complete = state.data.reminders.filter(item => item.done).sort((a, b) => b.dueAt - a.dueAt);
    const renderRows = items => items.length ? items.map(item => {
      const overdue = !item.done && item.dueAt < Date.now();
      return `<div class="reminder-row ${item.done ? "done" : ""} ${overdue ? "overdue" : ""}">
        <input class="reminder-check" type="checkbox" data-reminder-done="${escapeHtml(item.id)}" ${item.done ? "checked" : ""} aria-label="Mark ${escapeHtml(item.title)} ${item.done ? "incomplete" : "complete"}">
        <div class="reminder-body"><strong>${escapeHtml(item.title)}</strong>${item.details ? `<p>${escapeHtml(item.details)}</p>` : ""}<small><span class="due-label">${overdue ? "Overdue · " : ""}${escapeHtml(reminderTime(item))}</span>${item.domain ? `<span>· ${escapeHtml(domainLabel(item.domain))}</span>` : ""}</small></div>
        ${item.url ? `<a class="button small subtle" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a>` : ""}<button class="icon-button" data-delete-reminder="${escapeHtml(item.id)}" aria-label="Delete reminder">×</button>
      </div>`;
    }).join("") : `<div class="empty-compact">Nothing here yet.</div>`;
    return `${pageHeading("DON'T LET IT SLIP", "Reminders", "A nudge at the right moment. Reminders stay on this device and can be linked to a website.", `<button class="button primary" data-open-modal="reminder">＋ New reminder</button>`)}
      <section class="card section-card"><div class="card-title-row"><div><h2>Up next</h2><p>Notifications are controlled in Settings.</p></div><span class="folder-pill">${active.length} active</span></div><div class="reminder-list">${renderRows(active)}</div></section>
      <section class="card section-card"><div class="card-title-row"><div><h2>Completed</h2><p>Your finished reminders.</p></div></div><div class="reminder-list">${renderRows(complete)}</div></section>`;
  }

  function formatDuration(seconds) {
    if (seconds < 60) return `${seconds}s`;
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    const remainder = minutes % 60;
    return remainder ? `${hours}h ${remainder}m` : `${hours}h`;
  }

  function renderStatistics() {
    const summary = SitePilotStatistics.summarize(state.data);
    const max = Math.max(1, ...summary.daily.map(day => day.seconds));
    const chart = summary.daily.map(day => `<div class="chart-day"><div class="chart-bar-wrap"><span class="chart-bar" style="height:${Math.max(3, Math.round(day.seconds / max * 100))}%" title="${escapeHtml(formatDuration(day.seconds))}"></span></div><small>${escapeHtml(day.label)}</small></div>`).join("");
    const rows = summary.topSites.map(site => `<div class="stats-site-row"><div class="stat-site-name">${iconForDomain(site.domain, `https://${site.domain}/`)}<strong>${escapeHtml(domainLabel(site.domain))}</strong></div><span>${site.visits} visits</span><span>${formatDuration(site.seconds)}</span></div>`).join("");
    return `${pageHeading("YOUR BROWSING, AT A GLANCE", "Statistics", "A private, on-device summary of your browsing. Tracking is off until you choose to turn it on.", `<button class="button" data-action="clear-statistics">Clear stats</button>`)}
      ${!state.data.settings.trackStats ? `<div class="card section-card" style="margin-bottom:14px"><div class="card-title-row"><div><h2>Statistics are paused</h2><p>Enable website statistics in Settings to count visits and estimate time spent on active websites. No history is uploaded or sent anywhere.</p></div><button class="button primary" data-route="settings">Review settings</button></div></div>` : ""}
      <div class="chart-two-col">
        <section class="card chart-card"><div class="card-title-row"><div><h2>Browsing activity</h2><p>Time spent across your active tabs · last 7 days</p></div><span class="folder-pill">LOCAL</span></div><div class="chart-summary"><div><strong>${state.data.settings.trackStats ? formatDuration(summary.totalSeconds) : "—"}</strong><span>tracked time</span></div><div><strong>${state.data.settings.trackStats ? summary.totalVisits : "—"}</strong><span>tracked visits</span></div></div><div class="bar-chart">${chart}</div></section>
        <section class="card chart-card"><div class="card-title-row"><div><h2>Top websites</h2><p>By tracked visits</p></div></div><div class="stats-table">${rows || `<div class="empty-compact">No tracked websites yet. ${state.data.settings.trackStats ? "Browse a little and check back." : "Enable statistics in Settings to start."}</div>`}</div></section>
      </div>
      <p class="form-hint" style="margin-top:13px">Time is estimated from the selected tab while the browser window is focused. Private windows and restricted Chrome pages aren't tracked. Statistics are stored locally.</p>`;
  }

  function renderSettings() {
    const settings = state.data.settings;
    const toggle = (name, checked, title, description) => `<div class="setting-row"><div class="setting-copy"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(description)}</small></div><button class="toggle" role="switch" aria-checked="${checked}" data-setting="${name}" aria-label="${escapeHtml(title)}"></button></div>`;
    return `${pageHeading("MAKE IT YOURS", "Settings", "Tune your experience and take control of your local SitePilot data.", "")}
      <div class="settings-grid">
        <section class="card section-card"><div class="card-title-row"><div><h2>Preferences</h2><p>Your appearance and privacy choices.</p></div></div>
          ${toggle("theme", settings.theme === "light", "Light appearance", "Switch between the dark and light interface.")}
          ${toggle("notifications", settings.notifications, "Reminder notifications", "Show Chrome notifications when a reminder is due.")}
          ${toggle("trackStats", settings.trackStats, "Website statistics", "Count completed visits and estimate time in the active tab. Stored locally; no browsing history is sent anywhere.")}
        </section>
        <section class="card section-card"><div class="card-title-row"><div><h2>Your data</h2><p>Everything is saved in Chrome on this device.</p></div></div>
          <div class="setting-row"><div class="setting-copy"><strong>Export backup</strong><small>Download your notes, saved websites, actions, reminders, preferences, and statistics as JSON.</small></div><button class="button small" data-action="export">Export</button></div>
          <div class="setting-row"><div class="setting-copy"><strong>Import backup</strong><small>Restore a SitePilot JSON backup. This replaces the data currently stored on this device.</small></div><button class="button small" data-action="import">Choose file</button></div>
          <div class="setting-row"><div class="setting-copy"><strong>Clear browsing statistics</strong><small>Remove recorded visit counts and browsing time. Your other SitePilot data stays untouched.</small></div><button class="button small danger" data-action="clear-statistics">Clear</button></div>
          <input id="import-file" class="sr-only" type="file" accept="application/json,.json">
        </section>
        <section class="card section-card"><div class="card-title-row"><h2>Privacy & permissions</h2></div><p class="about-copy">SitePilot stores your notes, links, saved websites, reminders, and preferences in Chrome's local extension storage. It never sends your data to an external server. The <strong>tabs</strong> permission identifies the active website and, only when you enable statistics, tracks tab visits and focused browsing time. <strong>storage</strong> keeps data on this device; <strong>alarms</strong> and <strong>notifications</strong> schedule and display reminders. <strong>favicon</strong> displays website icons, and <strong>clipboardWrite</strong> is used only when you run a copy-text action. SitePilot does not read page contents, passwords, or payment information.</p></section>
        <section class="card section-card"><div class="about-logo"><span class="brand-mark"><i></i><b></b></span><div><strong>SitePilot</strong><small>Your internet. Your control center.</small></div></div><p class="about-copy">A personal control center for the websites you visit. Built to make your web feel a little more like your own.</p><p class="form-hint">Version 1.0.0 · Manifest V3 · Data stays on this device</p></section>
      </div>`;
  }

  function render() {
    const renderers = {
      dashboard: renderDashboard, websites: renderWebsites, memory: renderMemory,
      actions: renderActions, reminders: renderReminders, statistics: renderStatistics, settings: renderSettings
    };
    const renderer = renderers[state.route] || renderDashboard;
    $("#page-title").textContent = PAGE_TITLES[state.route] || "Dashboard";
    document.title = `SitePilot — ${PAGE_TITLES[state.route] || "Dashboard"}`;
    document.querySelectorAll("[data-route]").forEach(link => link.classList.toggle("active", link.dataset.route === state.route));
    $("#bookmark-count").textContent = state.data.bookmarks.length || "";
    $("#reminder-count").textContent = state.data.reminders.filter(item => !item.done).length || "";
    $("#active-site-label").textContent = state.website?.domain ? domainLabel(state.website.domain) : "No active website";
    $("#view-root").innerHTML = renderer();
    document.body.dataset.theme = state.data.settings.theme === "light" ? "light" : "dark";
    $("#loading-screen").classList.add("hide");
  }

  function setRoute(route) {
    if (!PAGE_TITLES[route]) return;
    state.route = route;
    state.search = "";
    if (location.hash !== `#${route}`) history.pushState(null, "", `#${route}`);
    render();
  }

  function formField(label, name, value = "", options = {}) {
    const valueAttr = `value="${escapeHtml(value)}"`;
    const required = options.required === false ? "" : "required";
    if (options.type === "textarea") return `<label class="field-label">${escapeHtml(label)}<textarea class="field-textarea" name="${name}" ${required} maxlength="${options.maxlength || 2000}" placeholder="${escapeHtml(options.placeholder || "")}">${escapeHtml(value)}</textarea></label>`;
    return `<label class="field-label">${escapeHtml(label)}<input class="field-input" name="${name}" type="${options.type || "text"}" ${valueAttr} ${required} maxlength="${options.maxlength || 240}" placeholder="${escapeHtml(options.placeholder || "")}"></label>`;
  }

  function showModal(type, id = "") {
    const editingBookmark = type === "bookmark" && id ? state.data.bookmarks.find(item => item.id === id) : null;
    const editingAction = type === "action" && id ? state.data.actions.find(item => item.id === id) : null;
    const reminder = type === "reminder";
    const bookmark = type === "bookmark";
    const action = type === "action";
    const note = type === "note";
    let title = reminder ? "Create a reminder" : bookmark ? (editingBookmark ? "Edit saved website" : "Save a website") : action ? (editingAction ? "Edit quick action" : "Create a quick action") : "Add a website note";
    let description = reminder ? "Choose when you want SitePilot to give you a nudge." : bookmark ? "Add a place to your personal website library." : action ? "Make a useful shortcut available wherever you need it." : `Save a note for ${domainLabel(state.website?.domain) || "this website"}.`;
    let fields = "";
    if (bookmark) {
      fields = `<div class="form-grid">${formField("Website name", "title", editingBookmark?.title || "")}${formField("Website URL", "url", editingBookmark?.url || state.website?.url || "", { type: "url" })}${formField("Folder", "folder", editingBookmark?.folder || "Unsorted")}${formField("Description", "description", editingBookmark?.description || "", { type: "textarea", required: false, maxlength: 500, placeholder: "What do you use this website for?" })}</div>`;
    } else if (action) {
      fields = `<div class="form-grid"><label class="field-label">Action name<input class="field-input" name="title" required maxlength="80" value="${escapeHtml(editingAction?.title || "")}" placeholder="e.g. Open project board"></label><label class="field-label">Action type<select class="field-select" name="type"><option value="open" ${editingAction?.type !== "copy" ? "selected" : ""}>Open a website</option><option value="copy" ${editingAction?.type === "copy" ? "selected" : ""}>Copy saved text</option></select></label><label class="field-label action-url-field ${editingAction?.type === "copy" ? "hidden" : ""}">Website URL<input class="field-input" name="url" type="url" value="${escapeHtml(editingAction?.url || "")}" placeholder="https://…"></label><label class="field-label action-text-field ${editingAction?.type === "copy" ? "" : "hidden"}">Text to copy<textarea class="field-textarea" name="text" maxlength="5000" placeholder="The text to put on your clipboard">${escapeHtml(editingAction?.text || "")}</textarea></label><label class="field-label span-2">Only show on website (optional)<input class="field-input" name="domain" value="${escapeHtml(editingAction?.domain || state.website?.domain || "")}" placeholder="example.com"></label></div>`;
    } else if (reminder) {
      const suggestedDate = new Date(Date.now() + 60 * 60 * 1000);
      suggestedDate.setMinutes(suggestedDate.getMinutes() - suggestedDate.getTimezoneOffset());
      const date = suggestedDate.toISOString().slice(0, 16);
      fields = `<div class="form-grid">${formField("What should you remember?", "title", "", { maxlength: 120, placeholder: "e.g. Follow up on this article" })}${formField("Date and time", "dueAt", date, { type: "datetime-local" })}${formField("Attach to website (optional)", "url", state.website?.url || "", { type: "url", required: false, placeholder: "https://…" })}<label class="field-label span-2">Extra details<textarea class="field-textarea" name="details" maxlength="500" placeholder="Add a little context (optional)"></textarea></label></div>`;
    } else if (note) {
      fields = formField("Your note", "text", "", { type: "textarea", maxlength: 3000, placeholder: "A detail you'll want to remember…" });
    }
    $("#modal-root").innerHTML = `<div class="modal-backdrop" data-close-modal><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div class="modal-header"><div><h2 id="modal-title">${escapeHtml(title)}</h2><p>${escapeHtml(description)}</p></div><button class="icon-button" type="button" data-close-modal aria-label="Close dialog">×</button></div><form id="modal-form" data-form-type="${type}" data-item-id="${escapeHtml(id)}">${fields}<div class="modal-actions"><button class="button" type="button" data-close-modal>Cancel</button><button class="button primary" type="submit">${editingBookmark || editingAction ? "Save changes" : "Save"}</button></div></form></section></div>`;
    const first = $("#modal-form input, #modal-form textarea, #modal-form select");
    first?.focus();
    const actionType = $("#modal-form")?.elements.type;
    if (actionType) {
    const updateActionFields = () => {
      const isCopy = actionType.value === "copy";
      $(".action-url-field").classList.toggle("hidden", isCopy);
      $(".action-text-field").classList.toggle("hidden", !isCopy);
      $("#modal-form").elements.url.required = !isCopy;
      $("#modal-form").elements.text.required = isCopy;
    };
    actionType.addEventListener("change", updateActionFields);
    updateActionFields();
    }
  }

  function closeModal() {
    $("#modal-root").innerHTML = "";
  }

  async function handleForm(form) {
    const type = form.dataset.formType;
    const itemId = form.dataset.itemId;
    const values = Object.fromEntries(new FormData(form).entries());
    if (type === "bookmark") {
      if (itemId) await SitePilotStorage.updateBookmark(itemId, values);
      else await SitePilotStorage.addBookmark(values);
      showToast(itemId ? "Website updated." : "Website saved.");
    } else if (type === "action") {
      if (itemId) await SitePilotQuickActions.update(itemId, values);
      else await SitePilotQuickActions.create(values);
      showToast(itemId ? "Action updated." : "Quick action created.");
    } else if (type === "reminder") {
      const domain = SitePilotStorage.domainForUrl(values.url);
      await SitePilotReminders.create({ ...values, domain });
      showToast("Reminder created.");
    } else if (type === "note") {
      if (!state.website?.domain) throw new Error("Open a regular website first to save a note to its profile.");
      await SitePilotStorage.addNote(state.website.domain, values.text);
      state.memoryDomain = state.website.domain;
      showToast("Note saved to this website.");
    }
    closeModal();
    await refreshData();
  }

  async function refreshData() {
    state.data = await SitePilotStorage.getData();
    render();
  }

  async function runAction(id) {
    const action = state.data.actions.find(item => item.id === id);
    if (!action) return;
    showToast(await SitePilotQuickActions.run(action));
  }

  function downloadBackup(json) {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sitepilot-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast("Your SitePilot backup has been downloaded.");
  }

  async function clickHandler(event) {
    const routeLink = event.target.closest("[data-route]");
    if (routeLink) {
      event.preventDefault();
      setRoute(routeLink.dataset.route);
      return;
    }
    const modalTrigger = event.target.closest("[data-open-modal]");
    if (modalTrigger) {
      showModal(modalTrigger.dataset.openModal);
      return;
    }
    if (event.target.matches("[data-close-modal]") || event.target.closest("button[data-close-modal]")) {
      closeModal();
      return;
    }
    const editBookmark = event.target.closest("[data-edit-bookmark]");
    if (editBookmark) return showModal("bookmark", editBookmark.dataset.editBookmark);
    const deleteBookmark = event.target.closest("[data-delete-bookmark]");
    if (deleteBookmark) {
      if (confirm("Remove this website from your saved library?")) {
        await SitePilotStorage.deleteBookmark(deleteBookmark.dataset.deleteBookmark);
        showToast("Website removed.");
        await refreshData();
      }
      return;
    }
    const editAction = event.target.closest("[data-edit-action]");
    if (editAction) return showModal("action", editAction.dataset.editAction);
    const deleteAction = event.target.closest("[data-delete-action]");
    if (deleteAction) {
      if (confirm("Delete this quick action?")) {
        await SitePilotQuickActions.remove(deleteAction.dataset.deleteAction);
        showToast("Action deleted.");
        await refreshData();
      }
      return;
    }
    const deleteReminder = event.target.closest("[data-delete-reminder]");
    if (deleteReminder) {
      if (confirm("Delete this reminder?")) {
        await SitePilotReminders.remove(deleteReminder.dataset.deleteReminder);
        showToast("Reminder deleted.");
        await refreshData();
      }
      return;
    }
    if (event.target.closest("[data-action='clear-statistics']")) {
      if (confirm("Clear all tracked visit counts and browsing-time statistics? This won't delete your other SitePilot data.")) {
        await SitePilotSettings.clearStatistics();
        showToast("Browsing statistics cleared.");
        await refreshData();
      }
      return;
    }
    if (event.target.closest("[data-action='export']")) {
      downloadBackup(await SitePilotSettings.exportData());
      return;
    }
    if (event.target.closest("[data-action='import']")) {
      $("#import-file")?.click();
      return;
    }
    if (event.target.closest("[data-use-current]")) {
      if (state.website?.domain) {
        state.memoryDomain = state.website.domain;
        render();
      }
      return;
    }
    const actionButton = event.target.closest("[data-run-action]");
    if (actionButton) {
      try { await runAction(actionButton.dataset.runAction); }
      catch (error) { showToast(error.message || "That action couldn't be completed."); }
    }
    const activeSiteButton = event.target.closest("#active-site-button");
    if (activeSiteButton && state.website?.url) await chrome.tabs.create({ url: state.website.url });
  }

  async function changeHandler(event) {
    const setting = event.target.closest("[data-setting]");
    if (setting) {
      const key = setting.dataset.setting;
      const value = key === "theme" ? (setting.getAttribute("aria-checked") !== "true" ? "light" : "dark") : setting.getAttribute("aria-checked") !== "true";
      await SitePilotSettings.update({ [key]: value });
      showToast(key === "trackStats" ? (value ? "Website statistics enabled. Tracking starts now." : "Website statistics paused.") : "Preference updated.");
      await refreshData();
      return;
    }
    const done = event.target.closest("[data-reminder-done]");
    if (done) {
      await SitePilotReminders.setDone(done.dataset.reminderDone, done.checked);
      showToast(done.checked ? "Reminder completed." : "Reminder restored.");
      await refreshData();
    }
    if (event.target.id === "profile-select") {
      state.memoryDomain = event.target.value;
      render();
    }
    if (event.target.id === "import-file" && event.target.files?.[0]) {
      const file = event.target.files[0];
      try {
        if (!confirm("Importing a backup replaces the SitePilot data on this device. Continue?")) {
          event.target.value = "";
          return;
        }
        await SitePilotSettings.importData(await file.text());
        showToast("Backup imported.");
        await refreshData();
      } catch (error) {
        showToast(error.message || "Backup couldn't be imported.");
      } finally {
        event.target.value = "";
      }
    }
  }

  async function submitHandler(event) {
    const form = event.target;
    if (form.id === "modal-form") {
      event.preventDefault();
      try { await handleForm(form); }
      catch (error) { showToast(error.message || "Couldn't save that item."); }
      return;
    }
    if (form.id === "profile-domain-form") {
      event.preventDefault();
      const url = SitePilotStorage.normalizeUrl(form.elements["profile-domain-input"].value);
      if (!url) return showToast("Enter a valid http or https website address.");
      state.memoryDomain = SitePilotStorage.domainForUrl(url);
      if (!state.data.profiles[state.memoryDomain]) {
        await SitePilotStorage.updateData(data => {
          data.profiles[state.memoryDomain] ||= { notes: [], links: [] };
          return data;
        });
        state.data = await SitePilotStorage.getData();
      }
      render();
      return;
    }
    if (form.id === "add-note-form") {
      event.preventDefault();
      try {
        await SitePilotStorage.addNote(state.memoryDomain, form.elements.text.value);
        showToast("Note saved.");
        await refreshData();
      } catch (error) { showToast(error.message); }
      return;
    }
    if (form.id === "add-link-form") {
      event.preventDefault();
      try {
        await SitePilotStorage.addProfileLink(state.memoryDomain, form.elements.title.value, form.elements.url.value);
        showToast("Link saved.");
        await refreshData();
      } catch (error) { showToast(error.message); }
    }
  }

  async function delegatedDelete(event) {
    const noteButton = event.target.closest("[data-delete-note]");
    if (noteButton) {
      if (confirm("Delete this note?")) {
        await SitePilotStorage.deleteNote(state.memoryDomain, noteButton.dataset.deleteNote);
        showToast("Note deleted.");
        await refreshData();
      }
      return;
    }
    const linkButton = event.target.closest("[data-delete-link]");
    if (linkButton && confirm("Delete this saved link?")) {
      await SitePilotStorage.deleteProfileLink(state.memoryDomain, linkButton.dataset.deleteLink);
      showToast("Link deleted.");
      await refreshData();
    }
  }

  function searchHandler(event) {
    if (event.target.id !== "global-search" && event.target.id !== "page-search") return;
    state.search = event.target.value;
    if (event.target.id === "global-search" && state.search.trim() && state.route !== "websites") {
      state.route = "websites";
      if (location.hash !== "#websites") history.replaceState(null, "", "#websites");
      render();
      $("#page-search")?.focus();
      return;
    }
    if (event.target.id === "global-search" && !state.search.trim() && state.route === "websites") {
      state.search = "";
      render();
      return;
    }
    if (state.route !== "websites" && state.route !== "actions") {
      return;
    } else {
      render();
      const target = $("#page-search");
      target?.focus();
      target?.setSelectionRange(state.search.length, state.search.length);
    }
  }

  async function initialize() {
    try {
      const route = location.hash.slice(1);
      if (PAGE_TITLES[route]) state.route = route;
      [state.website, state.data] = await Promise.all([
        SitePilotDetection.getActiveWebsite(),
        SitePilotStorage.getData()
      ]);
      state.memoryDomain = state.website.domain || Object.keys(state.data.profiles)[0] || "";
      render();
      document.addEventListener("click", event => {
        clickHandler(event).catch(error => showToast(error.message || "That action couldn't be completed."));
        delegatedDelete(event).catch(error => showToast(error.message || "Couldn't remove that item."));
      });
      document.addEventListener("change", event => {
        changeHandler(event).catch(error => showToast(error.message || "Couldn't update that setting."));
      });
      document.addEventListener("submit", event => submitHandler(event).catch(error => showToast(error.message || "Couldn't save that item.")));
      document.addEventListener("input", searchHandler);
      document.addEventListener("error", event => {
        if (event.target instanceof HTMLImageElement && event.target.classList.contains("site-favicon")) {
          event.target.hidden = true;
        }
      }, true);
      document.addEventListener("keydown", event => {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
          event.preventDefault();
          $("#global-search").focus();
        }
        if (event.key === "Escape") closeModal();
      });
      window.addEventListener("hashchange", () => {
        const next = location.hash.slice(1);
        if (PAGE_TITLES[next] && next !== state.route) {
          state.route = next;
          state.search = "";
          render();
        }
      });
    } catch (error) {
      $("#loading-screen").classList.add("hide");
      $("#view-root").innerHTML = `<section class="card">${emptyState("!", "SitePilot couldn't load", error.message || "Please reload the dashboard.")}</section>`;
    }
  }

  initialize();
})();
