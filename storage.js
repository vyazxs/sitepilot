(() => {
  const KEY = "sitepilotData";

  function defaults() {
    return {
      settings: { theme: "dark", notifications: true, trackStats: false },
      profiles: {},
      bookmarks: [],
      actions: [],
      reminders: [],
      statistics: { visits: {}, secondsByDay: {}, lastVisited: {} }
    };
  }

  function normalize(data) {
    const base = defaults();
    return {
      ...base,
      ...(data && typeof data === "object" ? data : {}),
      settings: { ...base.settings, ...(data?.settings || {}) },
      profiles: data?.profiles && typeof data.profiles === "object" ? data.profiles : {},
      bookmarks: Array.isArray(data?.bookmarks) ? data.bookmarks : [],
      actions: Array.isArray(data?.actions) ? data.actions : [],
      reminders: Array.isArray(data?.reminders) ? data.reminders : [],
      statistics: {
        ...base.statistics,
        ...(data?.statistics || {}),
        visits: data?.statistics?.visits || {},
        secondsByDay: data?.statistics?.secondsByDay || {},
        lastVisited: data?.statistics?.lastVisited || {}
      }
    };
  }

  async function getData() {
    const result = await chrome.storage.local.get(KEY);
    return normalize(result[KEY]);
  }

  async function saveData(data) {
    const normalized = normalize(data);
    await chrome.storage.local.set({ [KEY]: normalized });
    return normalized;
  }

  async function updateData(updater) {
    const current = await getData();
    const result = await updater(current);
    return saveData(result || current);
  }

  function createId() {
    return crypto.randomUUID();
  }

  function normalizeUrl(value) {
    try {
      const url = new URL(value);
      if (!["http:", "https:"].includes(url.protocol)) return null;
      return url.href;
    } catch {
      return null;
    }
  }

  function domainForUrl(value) {
    try {
      const url = new URL(value);
      return ["http:", "https:"].includes(url.protocol) ? url.hostname.toLowerCase() : "";
    } catch {
      return "";
    }
  }

  function getProfile(data, domain) {
    return data.profiles[domain] || { notes: [], links: [] };
  }

  async function addNote(domain, text) {
    const content = String(text || "").trim();
    if (!domain || !content) throw new Error("A website and note are required.");
    return updateData(data => {
      const profile = getProfile(data, domain);
      data.profiles[domain] = {
        ...profile,
        notes: [{ id: createId(), text: content, createdAt: Date.now() }, ...(profile.notes || [])]
      };
      return data;
    });
  }

  async function deleteNote(domain, noteId) {
    return updateData(data => {
      const profile = getProfile(data, domain);
      data.profiles[domain] = { ...profile, notes: profile.notes.filter(note => note.id !== noteId) };
      return data;
    });
  }

  async function addProfileLink(domain, title, url) {
    const safeUrl = normalizeUrl(url);
    if (!domain || !safeUrl || !String(title || "").trim()) {
      throw new Error("Enter a title and a valid http or https link.");
    }
    return updateData(data => {
      const profile = getProfile(data, domain);
      data.profiles[domain] = {
        ...profile,
        links: [{ id: createId(), title: String(title).trim(), url: safeUrl, createdAt: Date.now() }, ...(profile.links || [])]
      };
      return data;
    });
  }

  async function deleteProfileLink(domain, linkId) {
    return updateData(data => {
      const profile = getProfile(data, domain);
      data.profiles[domain] = { ...profile, links: profile.links.filter(link => link.id !== linkId) };
      return data;
    });
  }

  async function addBookmark(bookmark) {
    const url = normalizeUrl(bookmark.url);
    if (!url || !String(bookmark.title || "").trim()) throw new Error("Enter a title and a valid http or https URL.");
    return updateData(data => {
      data.bookmarks.unshift({
        id: createId(), title: String(bookmark.title).trim(), url,
        description: String(bookmark.description || "").trim(),
        folder: String(bookmark.folder || "Unsorted").trim() || "Unsorted",
        createdAt: Date.now()
      });
      return data;
    });
  }

  async function updateBookmark(id, changes) {
    return updateData(data => {
      const bookmark = data.bookmarks.find(item => item.id === id);
      if (!bookmark) return data;
      const url = changes.url === undefined ? bookmark.url : normalizeUrl(changes.url);
      if (!url || !String(changes.title ?? bookmark.title).trim()) throw new Error("Enter a title and a valid http or https URL.");
      Object.assign(bookmark, {
        title: String(changes.title ?? bookmark.title).trim(),
        url,
        description: String(changes.description ?? bookmark.description).trim(),
        folder: String(changes.folder ?? bookmark.folder).trim() || "Unsorted"
      });
      return data;
    });
  }

  async function deleteBookmark(id) {
    return updateData(data => {
      data.bookmarks = data.bookmarks.filter(bookmark => bookmark.id !== id);
      return data;
    });
  }

  globalThis.SitePilotStorage = {
    KEY, defaults, normalize, getData, saveData, updateData, createId, normalizeUrl,
    domainForUrl, getProfile, addNote, deleteNote, addProfileLink, deleteProfileLink,
    addBookmark, updateBookmark, deleteBookmark
  };
})();
