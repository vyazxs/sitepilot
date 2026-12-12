(() => {
  async function update(changes) {
    return SitePilotStorage.updateData(data => {
      data.settings = { ...data.settings, ...changes };
      return data;
    });
  }

  async function exportData() {
    return JSON.stringify(await SitePilotStorage.getData(), null, 2);
  }

  async function importData(json) {
    let parsed;
    try {
      parsed = JSON.parse(json);
    } catch {
      throw new Error("That file isn't valid JSON.");
    }
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("The selected file isn't a SitePilot backup.");
    const requiredKeys = ["settings", "profiles", "bookmarks", "actions", "reminders", "statistics"];
    if (requiredKeys.some(key => !Object.hasOwn(parsed, key))) throw new Error("The backup data is incomplete.");
    if (!parsed.settings || typeof parsed.settings !== "object" ||
        !["dark", "light"].includes(parsed.settings.theme) ||
        typeof parsed.settings.notifications !== "boolean" ||
        typeof parsed.settings.trackStats !== "boolean") {
      throw new Error("The backup has invalid settings.");
    }
    if (!parsed.profiles || typeof parsed.profiles !== "object" || Array.isArray(parsed.profiles) ||
        !Array.isArray(parsed.bookmarks) || !Array.isArray(parsed.actions) || !Array.isArray(parsed.reminders) ||
        !parsed.statistics || typeof parsed.statistics !== "object") {
      throw new Error("The backup data is incomplete.");
    }
    const data = SitePilotStorage.normalize(parsed);
    for (const [domain, profile] of Object.entries(data.profiles)) {
      if (!domain || !profile || typeof profile !== "object" ||
          !Array.isArray(profile.notes) || !Array.isArray(profile.links) ||
          profile.notes.some(note => !note || typeof note.text !== "string" || typeof note.createdAt !== "number") ||
          profile.links.some(link => !link || typeof link.title !== "string" || !SitePilotStorage.normalizeUrl(link.url))) {
        throw new Error("The backup contains an invalid website profile.");
      }
    }
    if (data.bookmarks.some(item => !item || typeof item.title !== "string" || !SitePilotStorage.normalizeUrl(item.url)) ||
        data.actions.some(item => !item || typeof item.title !== "string" ||
          !((item.type === "open" && SitePilotStorage.normalizeUrl(item.url)) ||
            (item.type === "copy" && typeof item.text === "string" && item.text.trim()))) ||
        data.reminders.some(item => !item || typeof item.title !== "string" ||
          !Number.isFinite(Number(item.dueAt)) || (item.url && !SitePilotStorage.normalizeUrl(item.url)))) {
      throw new Error("The backup contains an invalid saved item.");
    }
    const stats = data.statistics;
    if (!stats.visits || typeof stats.visits !== "object" || Array.isArray(stats.visits) ||
        !stats.secondsByDay || typeof stats.secondsByDay !== "object" || Array.isArray(stats.secondsByDay) ||
        !stats.lastVisited || typeof stats.lastVisited !== "object" || Array.isArray(stats.lastVisited) ||
        Object.values(stats.visits).some(value => !Number.isFinite(value) || value < 0) ||
        Object.values(stats.secondsByDay).some(day => !day || typeof day !== "object" || Array.isArray(day) ||
          Object.values(day).some(value => !Number.isFinite(value) || value < 0))) {
      throw new Error("The backup contains invalid statistics.");
    }
    await SitePilotStorage.saveData(data);
    await SitePilotReminders.rescheduleAll();
    return data;
  }

  async function clearStatistics() {
    return SitePilotStorage.updateData(data => {
      SitePilotStatistics.clear(data);
      return data;
    });
  }

  globalThis.SitePilotSettings = { update, exportData, importData, clearStatistics };
})();
