(() => {
  function dayKey(timestamp = Date.now()) {
    const date = new Date(timestamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function recordVisit(data, domain, timestamp = Date.now()) {
    if (!domain) return data;
    const statistics = data.statistics;
    statistics.visits[domain] = (statistics.visits[domain] || 0) + 1;
    statistics.lastVisited[domain] = timestamp;
    return data;
  }

  function addBrowsingTime(data, domain, from, to) {
    if (!domain || !Number.isFinite(from) || !Number.isFinite(to) || to <= from) return data;
    let cursor = from;
    while (cursor < to) {
      const next = new Date(cursor);
      next.setHours(24, 0, 0, 0);
      const boundary = Math.min(next.getTime(), to);
      const seconds = Math.max(0, Math.round((boundary - cursor) / 1000));
      const key = dayKey(cursor);
      data.statistics.secondsByDay[key] ||= {};
      data.statistics.secondsByDay[key][domain] = (data.statistics.secondsByDay[key][domain] || 0) + seconds;
      cursor = boundary;
    }
    return data;
  }

  function clear(data) {
    data.statistics = { visits: {}, secondsByDay: {}, lastVisited: {} };
    return data;
  }

  function summarize(data, days = 7) {
    const daily = [];
    for (let offset = days - 1; offset >= 0; offset--) {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - offset);
      const key = dayKey(date.getTime());
      const sites = data.statistics.secondsByDay[key] || {};
      daily.push({ date: key, label: date.toLocaleDateString(undefined, { weekday: "short" }), seconds: Object.values(sites).reduce((sum, value) => sum + value, 0), sites });
    }
    const topSites = Object.entries(data.statistics.visits)
      .map(([domain, visits]) => ({
        domain, visits,
        seconds: Object.values(data.statistics.secondsByDay).reduce((sum, day) => sum + (day[domain] || 0), 0),
        lastVisited: data.statistics.lastVisited[domain] || 0
      }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 8);
    const totalSeconds = Object.values(data.statistics.secondsByDay)
      .reduce((sum, day) => sum + Object.values(day).reduce((daily, seconds) => daily + seconds, 0), 0);
    const weeklySeconds = daily.reduce((sum, day) => sum + day.seconds, 0);
    return { daily, topSites, totalSeconds, weeklySeconds, totalVisits: Object.values(data.statistics.visits).reduce((sum, count) => sum + count, 0) };
  }

  globalThis.SitePilotStatistics = { dayKey, recordVisit, addBrowsingTime, clear, summarize };
})();
