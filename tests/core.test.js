const assert = require("node:assert/strict");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");

const root = path.resolve(__dirname, "..");

async function createEnvironment(modules = ["storage.js", "statistics.js", "quick-actions.js", "reminders.js", "settings.js"]) {
  const saved = {};
  const alarms = new Map();
  const openedTabs = [];
  const notifications = [];
  const copied = [];
  const chrome = {
    storage: {
      local: {
        async get(key) {
          if (typeof key === "string") return { [key]: saved[key] };
          return { ...saved };
        },
        async set(items) { Object.assign(saved, items); }
      }
    },
    alarms: {
      async create(name, info) { alarms.set(name, info); },
      async clear(name) { return alarms.delete(name); }
    },
    tabs: { async create(info) { openedTabs.push(info); } },
    notifications: { async create(id, info) { notifications.push({ id, info }); } },
    runtime: { getURL: value => `chrome-extension://sitepilot/${value}` }
  };
  const context = vm.createContext({
    chrome, crypto: webcrypto, URL, Date, Math, Object, Array, String, Number,
    JSON, Promise, console,
    navigator: { clipboard: { async writeText(value) { copied.push(value); } } }
  });
  for (const moduleName of modules) {
    const source = await readFile(path.join(root, moduleName), "utf8");
    vm.runInContext(source, context, { filename: moduleName });
  }
  return { context, saved, alarms, openedTabs, notifications, copied };
}

test("website notes stay isolated by hostname and persist in local storage", async () => {
  const { context, saved } = await createEnvironment();
  const { SitePilotStorage } = context;
  await SitePilotStorage.addNote("example.com", "Read the project brief");
  await SitePilotStorage.addNote("docs.example.com", "Check API limits");

  const reloaded = await SitePilotStorage.getData();
  assert.equal(reloaded.profiles["example.com"].notes[0].text, "Read the project brief");
  assert.equal(reloaded.profiles["docs.example.com"].notes[0].text, "Check API limits");
  assert.equal(Object.keys(saved).includes("sitepilotData"), true);
});

test("saved websites and quick actions reject unsafe destinations", async () => {
  const { context } = await createEnvironment();
  const { SitePilotStorage, SitePilotQuickActions } = context;
  await assert.rejects(SitePilotStorage.addBookmark({ title: "Bad link", url: "javascript:alert(1)" }), /valid http or https/);
  await assert.rejects(SitePilotQuickActions.create({ title: "Bad action", type: "open", url: "data:text/html,hi" }), /valid http or https/);

  await SitePilotStorage.addBookmark({ title: "Project", url: "https://example.com", folder: "Work" });
  const data = await SitePilotStorage.getData();
  assert.equal(data.bookmarks[0].folder, "Work");
  assert.equal(data.bookmarks[0].url, "https://example.com/");
});

test("quick actions open links and copy text on request", async () => {
  const { context, openedTabs, copied } = await createEnvironment();
  const { SitePilotQuickActions, SitePilotStorage } = context;
  await SitePilotQuickActions.create({ title: "Open docs", type: "open", url: "https://docs.example.com" });
  await SitePilotQuickActions.create({ title: "Copy snippet", type: "copy", text: "hello" });
  const actions = (await SitePilotStorage.getData()).actions;
  await SitePilotQuickActions.run(actions.find(item => item.type === "open"));
  await SitePilotQuickActions.run(actions.find(item => item.type === "copy"));
  assert.equal(openedTabs[0].url, "https://docs.example.com/");
  assert.deepEqual(copied, ["hello"]);
});

test("reminders schedule an alarm and clear it when completed", async () => {
  const { context, alarms } = await createEnvironment();
  const { SitePilotReminders } = context;
  const reminder = await SitePilotReminders.create({
    title: "Review this page",
    dueAt: new Date(Date.now() + 60_000).toISOString(),
    domain: "example.com",
    url: "https://example.com"
  });
  assert.equal(alarms.has(`sitepilot-reminder:${reminder.id}`), true);
  await SitePilotReminders.setDone(reminder.id, true);
  assert.equal(alarms.has(`sitepilot-reminder:${reminder.id}`), false);
});

test("browsing time is split across local calendar days", async () => {
  const { context } = await createEnvironment();
  const { SitePilotStatistics, SitePilotStorage } = context;
  const start = new Date(2026, 0, 1, 23, 59, 30).getTime();
  const data = SitePilotStorage.defaults();
  SitePilotStatistics.addBrowsingTime(data, "example.com", start, start + 90_000);
  const firstDay = SitePilotStatistics.dayKey(start);
  const secondDay = SitePilotStatistics.dayKey(start + 90_000);
  assert.equal(data.statistics.secondsByDay[firstDay]["example.com"], 30);
  assert.equal(data.statistics.secondsByDay[secondDay]["example.com"], 60);
});

test("backup import rejects malformed input and restores valid local data", async () => {
  const { context } = await createEnvironment();
  const { SitePilotSettings, SitePilotStorage } = context;
  await assert.rejects(SitePilotSettings.importData('{"not":"a backup"}'), /incomplete/);
  const backup = await SitePilotSettings.exportData();
  await SitePilotStorage.addNote("example.com", "Before import");
  await SitePilotSettings.importData(backup);
  const data = await SitePilotStorage.getData();
  assert.equal(data.profiles["example.com"], undefined);
});
