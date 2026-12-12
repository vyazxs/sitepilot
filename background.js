chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("bot-studio.html") })
    .catch(error => console.error("Could not open SitePilot:", error));
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "sitepilot:open-dashboard") {
    chrome.tabs.create({ url: chrome.runtime.getURL("bot-studio.html") })
      .then(() => sendResponse({ ok: true }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  return false;
});
