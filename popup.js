(() => {
  let website = null;
  let data = null;
  let toastTimer;

  const $ = selector => document.querySelector(selector);
  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  function showToast(message) {
    const toast = $("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 2300);
  }

  function setSite() {
    $("#site-title").textContent = website.domain ? website.title : website.title;
    $("#site-url").textContent = website.domain || "Open a regular website to use SitePilot";
    if (website.favicon) {
      $("#site-favicon").src = website.favicon;
      $("#site-favicon").hidden = false;
      $("#site-fallback").hidden = true;
      $("#site-favicon").onerror = () => {
        $("#site-favicon").hidden = true;
        $("#site-fallback").hidden = false;
      };
    }
    const visits = data.statistics.visits[website.domain] || 0;
    const profile = SitePilotStorage.getProfile(data, website.domain);
    const reminders = data.reminders.filter(item => item.domain === website.domain && !item.done);
    $("#site-visits").textContent = visits;
    $("#site-notes").textContent = profile.notes.length;
    $("#site-reminders").textContent = reminders.length;
    $("#toggle-note").disabled = !website.domain;
    $("#toggle-reminder").disabled = !website.domain;
  }

  function render() {
    setSite();
    const profile = SitePilotStorage.getProfile(data, website.domain);
    $("#notes-list").innerHTML = profile.notes.length
      ? profile.notes.slice(0, 2).map(note => `<article class="note-card">${escapeHtml(note.text)}<span class="note-time">${new Date(note.createdAt).toLocaleDateString()}</span></article>`).join("")
      : '<p class="empty-copy">Your notes about this website will live here.</p>';
    const actions = SitePilotQuickActions.applicable(data.actions, website.domain).slice(0, 4);
    $("#actions-list").innerHTML = actions.length
      ? actions.map(action => `<button class="action-chip" data-run-action="${escapeHtml(action.id)}" title="${escapeHtml(action.title)}"><span class="action-glyph">${action.type === "copy" ? "▣" : "↗"}</span><span>${escapeHtml(action.title)}</span></button>`).join("")
      : '<p class="empty-copy">Add your favorite one-click actions from the dashboard.</p>';
    const defaultDate = new Date(Date.now() + 60 * 60 * 1000);
    defaultDate.setMinutes(defaultDate.getMinutes() - defaultDate.getTimezoneOffset());
    $("#reminder-form").elements.dueAt.value = defaultDate.toISOString().slice(0, 16);
  }

  async function refresh() {
    [website, data] = await Promise.all([SitePilotDetection.getActiveWebsite(), SitePilotStorage.getData()]);
    await SitePilotDetection.rememberWebsite(website);
    render();
  }

  function openDashboard(route = "") {
    const url = chrome.runtime.getURL(`dashboard.html${route ? `#${route}` : ""}`);
    chrome.tabs.create({ url });
  }

  $("#toggle-note").addEventListener("click", () => {
    $("#note-form").hidden = !$("#note-form").hidden;
    if (!$("#note-form").hidden) $("#note-input").focus();
  });

  $("#note-form").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      await SitePilotStorage.addNote(website.domain, $("#note-input").value);
      $("#note-input").value = "";
      $("#note-form").hidden = true;
      await refresh();
      showToast("Note saved to this website.");
    } catch (error) {
      showToast(error.message);
    }
  });

  $("#toggle-reminder").addEventListener("click", () => {
    $("#reminder-form").hidden = !$("#reminder-form").hidden;
    if (!$("#reminder-form").hidden) $("#reminder-form").elements.title.focus();
  });
  $("#close-reminder").addEventListener("click", () => { $("#reminder-form").hidden = true; });
  $("#reminder-form").addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      await SitePilotReminders.create({
        title: form.elements.title.value,
        dueAt: form.elements.dueAt.value,
        domain: website.domain,
        url: website.url
      });
      form.reset();
      form.hidden = true;
      await refresh();
      showToast("Reminder created.");
    } catch (error) {
      showToast(error.message);
    }
  });

  $("#actions-list").addEventListener("click", async event => {
    const button = event.target.closest("[data-run-action]");
    if (!button) return;
    const action = data.actions.find(item => item.id === button.dataset.runAction);
    if (!action) return;
    try {
      showToast(await SitePilotQuickActions.run(action));
    } catch (error) {
      showToast(error.message);
    }
  });
  $("#open-dashboard").addEventListener("click", () => openDashboard());
  $("#open-settings").addEventListener("click", () => openDashboard("settings"));
  $("#open-memory").addEventListener("click", () => openDashboard("memory"));
  $("#manage-actions").addEventListener("click", () => openDashboard("actions"));

  refresh().catch(error => {
    $("#site-title").textContent = "SitePilot couldn't load";
    showToast(error.message || "Try opening the popup again.");
  });
})();
