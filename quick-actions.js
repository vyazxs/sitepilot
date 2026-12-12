(() => {
  async function create(action) {
    const title = String(action.title || "").trim();
    const type = action.type === "copy" ? "copy" : "open";
    if (!title) throw new Error("Give your action a name.");
    if (type === "copy" && !String(action.text || "").trim()) throw new Error("Enter text to copy.");
    if (type === "open" && !SitePilotStorage.normalizeUrl(action.url)) throw new Error("Enter a valid http or https URL.");
    return SitePilotStorage.updateData(data => {
      data.actions.unshift({
        id: SitePilotStorage.createId(), title, type,
        url: type === "open" ? SitePilotStorage.normalizeUrl(action.url) : "",
        text: type === "copy" ? String(action.text).trim() : "",
        domain: String(action.domain || "").trim().toLowerCase(),
        createdAt: Date.now()
      });
      return data;
    });
  }

  async function update(id, changes) {
    return SitePilotStorage.updateData(data => {
      const action = data.actions.find(item => item.id === id);
      if (!action) return data;
      const type = changes.type || action.type;
      const title = String(changes.title ?? action.title).trim();
      const url = type === "open" ? SitePilotStorage.normalizeUrl(changes.url ?? action.url) : "";
      const text = type === "copy" ? String(changes.text ?? action.text).trim() : "";
      if (!title || (type === "open" && !url) || (type === "copy" && !text)) throw new Error("Check the action name and its destination or text.");
      Object.assign(action, {
        title, type, url, text,
        domain: String(changes.domain ?? action.domain ?? "").trim().toLowerCase()
      });
      return data;
    });
  }

  async function remove(id) {
    return SitePilotStorage.updateData(data => {
      data.actions = data.actions.filter(item => item.id !== id);
      return data;
    });
  }

  function applicable(actions, domain) {
    return actions.filter(action => !action.domain || action.domain === domain);
  }

  async function run(action) {
    if (action.type === "copy") {
      await navigator.clipboard.writeText(action.text);
      return "Copied to clipboard.";
    }
    const url = SitePilotStorage.normalizeUrl(action.url);
    if (!url) throw new Error("This action has an invalid URL.");
    await chrome.tabs.create({ url });
    return "Opened in a new tab.";
  }

  globalThis.SitePilotQuickActions = { create, update, remove, applicable, run };
})();
