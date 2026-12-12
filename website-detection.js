(() => {
  async function getActiveWebsite() {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (tab?.url && tab.url.startsWith(chrome.runtime.getURL(""))) {
      const { sitepilotLastWebsite } = await chrome.storage.local.get("sitepilotLastWebsite");
      if (sitepilotLastWebsite?.domain) return { ...sitepilotLastWebsite, tabId: null };
    }
    if (!tab?.url) return { tabId: tab?.id ?? null, title: "No active website", url: "", domain: "", favicon: "" };
    const domain = SitePilotStorage.domainForUrl(tab.url);
    if (!domain) {
      return { tabId: tab.id, title: "This page isn't available", url: tab.url, domain: "", favicon: tab.favIconUrl || "" };
    }
    let title = domain;
    try {
      title = new URL(tab.url).hostname.replace(/^www\./, "");
    } catch {}
    const favicon = chrome.runtime.getURL(`_favicon/?pageUrl=${encodeURIComponent(tab.url)}&size=32`);
    return { tabId: tab.id, title: tab.title || title, url: tab.url, domain, favicon };
  }

  async function rememberWebsite(website) {
    if (website?.domain) {
      await chrome.storage.local.set({
        sitepilotLastWebsite: {
          title: website.title, url: website.url, domain: website.domain, favicon: website.favicon || ""
        }
      });
    }
  }

  globalThis.SitePilotDetection = { getActiveWebsite, rememberWebsite };
})();
