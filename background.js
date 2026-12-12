importScripts(
  "storage.js",
  "statistics.js",
  "reminders.js"
);

let activeSession = null;
const TICK_ALARM = "sitepilot-tracking-tick";

async function getFocusedSite() {
  const windows = await chrome.windows.getLastFocused({ populate: true });
  if (!windows || windows.id === chrome.windows.WINDOW_ID_NONE || windows.focused === false) return null;
  const tab = windows.tabs?.find(item => item.active);
  const domain = tab?.url ? SitePilotStorage.domainForUrl(tab.url) : "";
  return tab && domain ? { tabId: tab.id, windowId: windows.id, domain } : null;
}

async function settleSession(now = Date.now()) {
  if (activeSession?.domain && activeSession.startedAt < now) {
    await SitePilotStorage.updateData(data => SitePilotStatistics.addBrowsingTime(data, activeSession.domain, activeSession.startedAt, now));
  }
  activeSession = null;
}

async function refreshSession() {
  await settleSession();
  const data = await SitePilotStorage.getData();
  if (!data.settings.trackStats) return;
  const site = await getFocusedSite();
  if (site) activeSession = { ...site, startedAt: Date.now() };
}

async function handleAlarm(alarm) {
  if (alarm.name === TICK_ALARM) {
    await refreshSession();
    return;
  }
  if (alarm.name.startsWith(SitePilotReminders.ALARM_PREFIX)) {
    await SitePilotReminders.notifyDue(alarm.name.slice(SitePilotReminders.ALARM_PREFIX.length));
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await SitePilotStorage.getData();
  await SitePilotReminders.rescheduleAll();
  await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1 });
  await refreshSession();
});

chrome.runtime.onStartup.addListener(async () => {
  await SitePilotReminders.rescheduleAll();
  await chrome.alarms.create(TICK_ALARM, { periodInMinutes: 1 });
  await refreshSession();
});

chrome.alarms.onAlarm.addListener(alarm => {
  handleAlarm(alarm).catch(error => console.error("SitePilot alarm failed:", error));
});

chrome.tabs.onActivated.addListener(() => {
  refreshSession().catch(error => console.error("SitePilot tab tracking failed:", error));
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.active && tab.url) {
    const domain = SitePilotStorage.domainForUrl(tab.url);
    if (domain) {
      SitePilotStorage.getData()
        .then(data => data.settings.trackStats
          ? SitePilotStorage.updateData(current => SitePilotStatistics.recordVisit(current, domain))
          : null)
        .catch(error => console.error("SitePilot visit tracking failed:", error));
    }
  }
  if (changeInfo.url && tab.active) refreshSession().catch(error => console.error("SitePilot tab tracking failed:", error));
});

chrome.windows.onFocusChanged.addListener(() => {
  refreshSession().catch(error => console.error("SitePilot focus tracking failed:", error));
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[SitePilotStorage.KEY]) {
    const before = SitePilotStorage.normalize(changes[SitePilotStorage.KEY].oldValue);
    const after = SitePilotStorage.normalize(changes[SitePilotStorage.KEY].newValue);
    if (before.settings.trackStats !== after.settings.trackStats) {
      if (!after.settings.trackStats) settleSession().catch(error => console.error("SitePilot tracking update failed:", error));
      else refreshSession().catch(error => console.error("SitePilot tracking update failed:", error));
    }
  }
});

chrome.notifications.onClicked.addListener(async notificationId => {
  const id = notificationId.startsWith("sitepilot-") ? notificationId.slice("sitepilot-".length) : "";
  const data = await SitePilotStorage.getData();
  const reminder = data.reminders.find(item => item.id === id);
  if (reminder?.url) await chrome.tabs.create({ url: reminder.url });
  else await chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html#reminders") });
  await chrome.notifications.clear(notificationId);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "sitepilot:open-dashboard") {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") })
      .then(() => sendResponse({ ok: true }))
      .catch(error => sendResponse({ ok: false, error: error.message }));
    return true;
  }
  return false;
});
