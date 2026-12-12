(() => {
  const ALARM_PREFIX = "sitepilot-reminder:";

  async function create(reminder) {
    const title = String(reminder.title || "").trim();
    const dueAt = new Date(reminder.dueAt).getTime();
    if (!title || !Number.isFinite(dueAt)) throw new Error("Enter a reminder title and a valid date and time.");
    const item = {
      id: SitePilotStorage.createId(), title,
      details: String(reminder.details || "").trim(),
      domain: String(reminder.domain || "").trim().toLowerCase(),
      url: SitePilotStorage.normalizeUrl(reminder.url || "") || "",
      dueAt, done: false, notifiedAt: null, createdAt: Date.now()
    };
    await SitePilotStorage.updateData(data => {
      data.reminders.unshift(item);
      return data;
    });
    await schedule(item);
    return item;
  }

  async function schedule(reminder) {
    const when = Math.max(Date.now() + 1000, reminder.dueAt);
    await chrome.alarms.create(`${ALARM_PREFIX}${reminder.id}`, { when });
  }

  async function setDone(id, done) {
    const data = await SitePilotStorage.updateData(current => {
      const item = current.reminders.find(reminder => reminder.id === id);
      if (item) item.done = Boolean(done);
      return current;
    });
    const reminder = data.reminders.find(item => item.id === id);
    if (reminder?.done) await chrome.alarms.clear(`${ALARM_PREFIX}${id}`);
    else if (reminder) await schedule(reminder);
  }

  async function remove(id) {
    await SitePilotStorage.updateData(data => {
      data.reminders = data.reminders.filter(reminder => reminder.id !== id);
      return data;
    });
    await chrome.alarms.clear(`${ALARM_PREFIX}${id}`);
  }

  async function rescheduleAll() {
    const data = await SitePilotStorage.getData();
    const active = data.reminders.filter(reminder => !reminder.done && !reminder.notifiedAt);
    for (const reminder of active) await schedule(reminder);
  }

  async function notifyDue(id) {
    const data = await SitePilotStorage.getData();
    const reminder = data.reminders.find(item => item.id === id && !item.done && !item.notifiedAt);
    if (!reminder) return;
    if (data.settings.notifications) {
      await chrome.notifications.create(`sitepilot-${id}`, {
        type: "basic",
        iconUrl: chrome.runtime.getURL("assets/icons/icon128.png"),
        title: `SitePilot reminder: ${reminder.title}`,
        message: reminder.domain ? `For ${reminder.domain}${reminder.details ? ` — ${reminder.details}` : ""}` : (reminder.details || "Your reminder is due."),
        priority: 1
      });
    }
    await SitePilotStorage.updateData(current => {
      const item = current.reminders.find(entry => entry.id === id);
      if (item) item.notifiedAt = Date.now();
      return current;
    });
  }

  globalThis.SitePilotReminders = { ALARM_PREFIX, create, schedule, setDone, remove, rescheduleAll, notifyDue };
})();
