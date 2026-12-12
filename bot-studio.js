(() => {
  const MODULES = {
    welcome: { title: "Welcome messages", icon: "✦", note: "Greet new members when they join." },
    moderation: { title: "Moderation", icon: "⚑", note: "Enable server-scoped timeout, kick, and ban commands." },
    tickets: { title: "Support tickets", icon: "▣", note: "Let members open private support channels." },
    giveaways: { title: "Giveaways", icon: "🎉", note: "Run timed giveaways with random winners." },
    reactionRoles: { title: "Reaction roles", icon: "◎", note: "Assign roles when a member reacts to a message." },
    logging: { title: "Server logs", icon: "▤", note: "Log deleted messages and member departures." },
    leveling: { title: "Leveling", icon: "↗", note: "Award XP for messages and show member levels." },
    economy: { title: "Points economy", icon: "◉", note: "Daily points, balance checks, and member transfers." },
  };
  const BLOCKS = {
    reply: { label: "Send a message", fields: [{ key: "text", label: "Message", placeholder: "Hello {user}!", multiline: true }] },
    embed: { label: "Send an embed", fields: [{ key: "title", label: "Title", placeholder: "Embed title" }, { key: "description", label: "Description", placeholder: "Embed content", multiline: true }, { key: "color", label: "Accent color", placeholder: "#4A8DFF" }] },
    add_role: { label: "Add role", fields: [{ key: "roleId", label: "Role ID", placeholder: "Discord role snowflake" }] },
    remove_role: { label: "Remove role", fields: [{ key: "roleId", label: "Role ID", placeholder: "Discord role snowflake" }] },
    timeout_member: { label: "Timeout member", fields: [] },
    kick_member: { label: "Kick member", fields: [] },
    ban_member: { label: "Ban member", fields: [] },
    log: { label: "Write runtime log", fields: [{ key: "text", label: "Log message", placeholder: "Action completed", multiline: true }] },
  };
  const MODULE_DEFAULTS = {
    welcome: { enabled: false, channelId: "", message: "Welcome {user} to {server}!" },
    moderation: { enabled: false },
    tickets: { enabled: false, categoryId: "" },
    giveaways: { enabled: false },
    reactionRoles: { enabled: false, items: [] },
    logging: { enabled: false, channelId: "" },
    leveling: { enabled: false },
    economy: { enabled: false },
  };
  const state = {
    view: "overview",
    bots: [],
    activeBotId: null,
    botTab: "overview",
    draftCommand: null,
    moduleDraft: null,
    logs: [],
    logsTimer: null,
    toastTimer: null,
    backend: "",
    token: "",
    username: "",
  };
  const content = document.querySelector("#content");
  const modalRoot = document.querySelector("#modal-root");
  const toastNode = document.querySelector("#toast");

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[char]);
  }

  function attr(value) { return escapeHtml(value); }
  function getActiveBot() { return state.bots.find(bot => bot.id === state.activeBotId) || null; }
  function getActiveConfig() { return getActiveBot()?.config || { commands: [], modules: {}, automations: [] }; }

  function notify(message, isError = false) {
    toastNode.textContent = message;
    toastNode.classList.toggle("error", isError);
    toastNode.classList.add("visible");
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => toastNode.classList.remove("visible"), 3200);
  }

  async function loadCredentials() {
    const local = await chrome.storage.local.get(["sitepilotBackend"]);
    const session = await chrome.storage.session.get(["sitepilotSession"]);
    state.backend = local.sitepilotBackend || "";
    state.token = session.sitepilotSession?.token || "";
    state.username = session.sitepilotSession?.username || "";
  }

  async function api(path, options = {}) {
    const response = await fetch(`${state.backend}${path}`, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
        ...options.headers,
      },
    });
    if (response.status === 204) return null;
    let body;
    try {
      body = await response.json();
    } catch (error) {
      throw new Error(`Backend returned an invalid response: ${error.message}`);
    }
    if (!response.ok) {
      if (response.status === 401 && path !== "/api/auth/login") {
        state.token = "";
        await chrome.storage.session.remove("sitepilotSession");
        render();
      }
      throw new Error(body.error || `Request failed (${response.status}).`);
    }
    return body;
  }

  async function refreshBots() {
    const result = await api("/api/bots");
    state.bots = result.bots;
    if (!state.bots.some(bot => bot.id === state.activeBotId)) state.activeBotId = null;
    const active = getActiveBot();
    if (active && state.view !== "overview" && state.view !== "bots") {
      state.view = state.botTab === "overview" ? state.view : state.botTab;
    }
    render();
  }

  function setBackendIndicator(mode, label) {
    const node = document.querySelector(".backend-status");
    node.className = `backend-status ${mode}`;
    document.querySelector("#backend-label").textContent = label;
  }

  function renderLogin(error = "") {
    document.querySelector("#profile-name").innerHTML = "Workspace admin<small>Sign in required</small>";
    document.querySelector("#bot-count").textContent = "0";
    setBackendIndicator("offline", "Sign in required");
    content.innerHTML = `
      <div class="login-screen"><section class="login-card">
        <div class="login-brand"><span class="brand-icon">S<span>✦</span></span><span class="brand-text">sitepilot<small>DISCORD BOT STUDIO</small></span></div>
        <div class="eyebrow">SECURE WORKSPACE ACCESS</div>
        <h1>Build bots, visually.</h1>
        <p class="subtitle">Connect to your SitePilot backend to manage your Discord bots and server systems.</p>
        <form data-form="login">
          <div class="field"><label for="backend-url">Render service URL</label><input id="backend-url" class="input" type="url" name="backend" placeholder="https://your-service.onrender.com" value="${attr(state.backend)}" required><small>Use the HTTPS URL shown in your Render dashboard.</small></div>
          <div class="field"><label for="username">Workspace username</label><input id="username" class="input" name="username" autocomplete="username" required></div>
          <div class="field"><label for="password">Workspace password</label><input id="password" class="input" name="password" type="password" autocomplete="current-password" required></div>
          <div class="login-error">${escapeHtml(error)}</div>
          <button class="button button-primary" type="submit">Connect securely <span>→</span></button>
        </form>
        <p class="field-help" style="margin-top:16px">Your bot tokens stay on the backend and are encrypted at rest. The extension stores only a short-lived sign-in session.</p>
      </section></div>`;
  }

  function statusTag(bot) {
    const status = bot.status || (bot.enabled ? "connecting" : "offline");
    const label = status === "online" ? "Online" : status === "connecting" ? "Starting" : "Offline";
    return `<span class="tag ${attr(status)}"><i class="status-dot ${attr(status)}"></i>${label}</span>`;
  }

  function botRow(bot) {
    return `<div class="bot-row">
      <span class="bot-avatar">${escapeHtml(bot.name.slice(0, 1).toUpperCase())}</span>
      <div class="bot-row-main"><strong>${escapeHtml(bot.name)}</strong><small>Application ${escapeHtml(bot.applicationId)}</small></div>
      <div class="bot-row-actions">${statusTag(bot)}<button class="button button-small" data-action="select-bot" data-id="${attr(bot.id)}">Manage</button></div>
    </div>`;
  }

  function renderOverview() {
    const total = state.bots.length;
    const online = state.bots.filter(bot => bot.status === "online").length;
    const commands = state.bots.reduce((sum, bot) => sum + (bot.config?.commands?.length || 0), 0);
    const enabledSystems = state.bots.reduce((sum, bot) => sum + Object.values(bot.config?.modules || {}).filter(module => module.enabled).length, 0);
    const recent = state.bots.slice(0, 5);
    return `<div class="page-heading"><div><div class="eyebrow">YOUR CONTROL ROOM</div><h1>Bot command center</h1><p class="subtitle">Build, deploy, and monitor your Discord community tools.</p></div><button class="button button-primary" data-action="create-bot">＋ Create a bot</button></div>
      <div class="grid stats-grid">
        <div class="stat-card"><div class="stat-top"><span>Managed bots</span><span class="stat-icon">◉</span></div><div class="stat-number">${total}<small class="stat-note">in your workspace</small></div></div>
        <div class="stat-card"><div class="stat-top"><span>Live right now</span><span class="stat-icon">⌁</span></div><div class="stat-number">${online}<small class="stat-note">connected bots</small></div></div>
        <div class="stat-card"><div class="stat-top"><span>Visual commands</span><span class="stat-icon">⌘</span></div><div class="stat-number">${commands}<small class="stat-note">ready to use</small></div></div>
        <div class="stat-card"><div class="stat-top"><span>Active systems</span><span class="stat-icon">◈</span></div><div class="stat-number">${enabledSystems}<small class="stat-note">across your bots</small></div></div>
      </div>
      <div class="grid overview-grid">
        <section class="panel"><div class="section-title"><h2>Your bots</h2><button class="button-link" data-view="bots">View all →</button></div>
          ${recent.length ? `<div class="bot-list">${recent.map(botRow).join("")}</div>` : `<div class="empty-state"><div class="empty-orb">✦</div><h2>Your first bot starts here</h2><p>Create a workspace entry with your Discord application ID and bot token. Tokens are encrypted on your backend and never shown again.</p><button class="button button-primary" data-action="create-bot">＋ Create your first bot</button></div>`}
        </section>
        <section class="panel"><div class="section-title"><h2>Quick start</h2></div><div class="quick-grid">
          <button class="quick-action" data-action="create-bot"><span>＋</span><span><strong>Add a Discord bot</strong><small>Connect a Discord application</small></span></button>
          <button class="quick-action" data-view="commands"><span>⌘</span><span><strong>Build a slash command</strong><small>Drag actions into a workflow</small></span></button>
          <button class="quick-action" data-view="modules"><span>◈</span><span><strong>Enable server systems</strong><small>Welcome, tickets, levels and more</small></span></button>
          <button class="quick-action" data-view="logs"><span>▤</span><span><strong>Inspect runtime logs</strong><small>See deployment and bot events</small></span></button>
        </div></section>
      </div>`;
  }

  function renderBots() {
    const bots = state.bots;
    return `<div class="page-heading"><div><div class="eyebrow">WORKSPACE</div><h1>My bots</h1><p class="subtitle">Manage Discord applications connected to your SitePilot runtime.</p></div><button class="button button-primary" data-action="create-bot">＋ Add bot</button></div>
      ${bots.length ? `<div class="grid bots-grid">${bots.map(bot => `<article class="bot-card">
        <div class="bot-card-head"><span class="bot-avatar">${escapeHtml(bot.name.slice(0, 1).toUpperCase())}</span><div class="bot-row-main"><strong>${escapeHtml(bot.name)}</strong><small>Application ${escapeHtml(bot.applicationId)}</small></div>${statusTag(bot)}</div>
        <div class="bot-card-meta"><span>${(bot.config?.commands || []).length} commands</span><span>${Object.values(bot.config?.modules || {}).filter(module => module.enabled).length} systems</span><span>${bot.guildId ? "Test server set" : "Global commands"}</span></div>
        <div class="bot-card-actions"><button class="button button-small button-primary" data-action="select-bot" data-id="${attr(bot.id)}">Open studio</button><button class="button button-small" data-action="invite" data-id="${attr(bot.id)}">Invite link ↗</button>${bot.status === "online" ? `<button class="button button-small button-danger" data-action="stop" data-id="${attr(bot.id)}">Stop</button>` : ""}</div>
      </article>`).join("")}</div>` : `<div class="empty-state"><div class="empty-orb">◉</div><h2>No bots connected yet</h2><p>Add a Discord application to begin building commands and server systems.</p><button class="button button-primary" data-action="create-bot">＋ Create a bot</button></div>`}`;
  }

  function botHeader(bot) {
    return `<section class="bot-header"><span class="bot-avatar">${escapeHtml(bot.name.slice(0, 1).toUpperCase())}</span><div class="bot-header-info"><h1>${escapeHtml(bot.name)}</h1><div class="bot-id">APPLICATION ID · ${escapeHtml(bot.applicationId)}</div></div>${statusTag(bot)}    <div class="bot-header-actions">
      <button class="button button-primary button-small" data-action="deploy" data-id="${attr(bot.id)}">▶ ${bot.status === "online" ? "Redeploy changes" : "Deploy changes"}</button>
      ${bot.status !== "offline" ? `<button class="button button-danger button-small" data-action="stop" data-id="${attr(bot.id)}">■ Stop</button>` : ""}
      <button class="button button-small" data-action="invite" data-id="${attr(bot.id)}">Invite bot ↗</button>
    </div></section>
    <nav class="tabs" aria-label="Bot workspace">
      ${[["overview","Overview"],["commands","Command builder"],["modules","Server systems"],["automations","Automations"],["logs","Runtime logs"],["settings","Settings"]].map(([key,label]) => `<button class="tab ${state.botTab === key ? "active" : ""}" data-bot-tab="${key}">${label}</button>`).join("")}
    </nav>`;
  }

  function renderBotOverview(bot) {
    const modules = Object.entries(bot.config.modules || {}).filter(([, value]) => value.enabled);
    const logs = state.logs.slice(-4).reverse();
    return `<div class="grid content-grid"><section class="panel"><div class="section-title"><h2>Deployment status</h2>${statusTag(bot)}</div>
      <div class="callout"><strong>${bot.status === "online" ? "Your bot is connected." : bot.status === "connecting" ? "Your bot is connecting." : "Your bot is offline."}</strong><br>
      Deploy starts the Discord runtime on your Render service. Keep the service on an always-on plan for continuous hosting.</div>
      <div class="section-title" style="margin:22px 0 11px"><h2>Enabled systems</h2><button class="button-link" data-bot-tab="modules">Configure →</button></div>
      ${modules.length ? `<div class="bot-list">${modules.map(([key]) => `<div class="bot-row"><span class="module-icon">${MODULES[key]?.icon || "◈"}</span><div class="bot-row-main"><strong>${escapeHtml(MODULES[key]?.title || key)}</strong><small>Enabled and configured</small></div><span class="tag online">Active</span></div>`).join("")}</div>` : `<p class="subtitle">No server systems enabled yet.</p>`}
      </section><section class="panel"><div class="section-title"><h2>Recent runtime events</h2><button class="button-link" data-bot-tab="logs">All logs →</button></div>
      ${logs.length ? logs.map(logRow).join("") : `<p class="subtitle">Runtime logs appear here after the bot starts.</p>`}</section></div>
      <section class="panel" style="margin-top:15px"><div class="section-title"><h2>Next steps</h2></div><div class="quick-grid">
        <button class="quick-action" data-bot-tab="commands"><span>⌘</span><span><strong>Build slash commands</strong><small>Choose blocks, arrange actions, save</small></span></button>
        <button class="quick-action" data-bot-tab="modules"><span>◈</span><span><strong>Configure community systems</strong><small>Set channels, roles, and module behavior</small></span></button>
        <button class="quick-action" data-action="invite" data-id="${attr(bot.id)}"><span>↗</span><span><strong>Invite to your server</strong><small>Grant the permissions your bot needs</small></span></button>
      </div></section>`;
  }

  function commandItem(command, index) {
    return `<button class="command-item ${state.draftCommand?.id === command.id ? "active" : ""}" data-command-id="${attr(command.id)}">/${escapeHtml(command.name)}<small>${escapeHtml(command.description)}</small></button>`;
  }

  function newCommand() {
    return { id: crypto.randomUUID(), name: "", description: "", blocks: [{ type: "reply", text: "Hello {user}!" }] };
  }

  function blockMarkup(block, index) {
    const definition = BLOCKS[block.type];
    if (!definition) return "";
    return `<div class="action-block" data-block-index="${index}" draggable="true">
      <div class="action-block-head"><span>${escapeHtml(definition.label)}</span><button class="block-remove" data-action="remove-block" data-index="${index}" aria-label="Remove action">×</button></div>
      ${definition.fields.map(field => `<label class="field"><span>${escapeHtml(field.label)}</span>${field.multiline
        ? `<textarea data-block-field="${field.key}" data-index="${index}" placeholder="${attr(field.placeholder)}">${escapeHtml(block[field.key] || "")}</textarea>`
        : `<input data-block-field="${field.key}" data-index="${index}" value="${attr(block[field.key] || "")}" placeholder="${attr(field.placeholder)}">`}</label>`).join("")}
    </div>`;
  }

  function renderCommandPreview(command) {
    const first = command.blocks?.find(block => block.type === "reply" || block.type === "embed");
    if (!first) return `<div class="preview-card"><p>Your command response preview will appear here.</p></div>`;
    if (first.type === "embed") {
      return `<div class="preview-card"><strong>${escapeHtml(first.title || "Embed title")}</strong><p>${escapeHtml(first.description || "Embed description")}</p></div>`;
    }
    return `<div class="preview-card"><p>${escapeHtml((first.text || "Message preview").replaceAll("{user}", "@Member").replaceAll("{server}", "Server"))}</p></div>`;
  }

  function renderCommands() {
    const config = getActiveConfig();
    const commands = config.commands || [];
    if (!state.draftCommand) state.draftCommand = commands.length ? { ...commands[0], blocks: structuredClone(commands[0].blocks) } : newCommand();
    const command = state.draftCommand;
    return `<div class="section-title"><div><h2>Visual command builder</h2><p class="subtitle">Create slash commands by stacking actions. Drag a block or click to add.</p></div><button class="button button-primary button-small" data-action="save-command">Save command</button></div>
      <div class="command-layout">
        <aside class="command-sidebar"><div class="section-title"><h3>Commands</h3><button class="button button-small" data-action="new-command" title="New command">＋</button></div>
          <div class="command-list">${commands.map(commandItem).join("")}${commands.length ? "" : `<small class="field-help">No saved commands yet</small>`}</div>
          ${command.id && commands.some(item => item.id === command.id) ? `<button class="button button-small button-danger" style="margin-top:12px;width:100%" data-action="delete-command">Delete selected</button>` : ""}
        </aside>
        <section class="command-canvas">
          <div class="command-name-input"><input aria-label="Slash command name" data-draft-field="name" value="${attr(command.name)}" placeholder="command-name"><input aria-label="Command description" data-draft-field="description" value="${attr(command.description)}" placeholder="What does it do?"></div>
          <div class="section-title"><h3>Actions</h3><span class="tag">${command.blocks.length} blocks</span></div>
          <div class="block-dropzone" data-dropzone="blocks">${command.blocks.length ? command.blocks.map(blockMarkup).join("") : `<div class="block-empty">Drop action blocks here to build your command.</div>`}</div>
          <div class="block-palette">${Object.entries(BLOCKS).map(([type, definition]) => `<button class="block-chip" draggable="true" data-block-type="${type}">＋ ${escapeHtml(definition.label)}</button>`).join("")}</div>
        </section>
        <aside class="command-preview"><h3>Live preview</h3><div class="preview-user"><span class="preview-avatar">M</span> Member · today at 9:41 PM</div><span class="tag">/${escapeHtml(command.name || "your-command")}</span>${renderCommandPreview(command)}</aside>
      </div>`;
  }

  function moduleValue(key) {
    const saved = state.moduleDraft?.[key] || getActiveConfig().modules?.[key] || {};
    return { ...MODULE_DEFAULTS[key], ...saved, items: saved.items || [] };
  }

  function textField(label, name, value, placeholder = "", multiline = false) {
    return `<label class="field"><span>${escapeHtml(label)}</span>${multiline
      ? `<textarea name="${name}" placeholder="${attr(placeholder)}">${escapeHtml(value || "")}</textarea>`
      : `<input name="${name}" value="${attr(value || "")}" placeholder="${attr(placeholder)}">`}</label>`;
  }

  function moduleCard(key) {
    const definition = MODULES[key];
    const module = moduleValue(key);
    let fields = "";
    if (key === "welcome") fields = textField("Channel ID", "channelId", module.channelId, "123456789012345678") + textField("Welcome message", "message", module.message, "Welcome {user}!", true);
    if (key === "tickets") fields = textField("Ticket category ID (optional)", "categoryId", module.categoryId, "123456789012345678")
      + textField("Support team role ID (optional)", "supportRoleId", module.supportRoleId, "123456789012345678");
    if (key === "logging") fields = textField("Log channel ID", "channelId", module.channelId, "123456789012345678");
    if (key === "reactionRoles") {
      fields = `${module.items.map((item, index) => `<div class="reaction-role-row" data-reaction-role-index="${index}">
        ${textField("Message ID", "messageId", item.messageId, "Message ID").replace('name="messageId"', 'data-role-field="messageId"')}
        ${textField("Emoji", "emoji", item.emoji, "🎮 or custom emoji").replace('name="emoji"', 'data-role-field="emoji"')}
        ${textField("Role ID", "roleId", item.roleId, "Role ID").replace('name="roleId"', 'data-role-field="roleId"')}
        <button type="button" class="button button-small button-danger" data-action="remove-reaction-role" data-index="${index}">Remove mapping</button>
      </div>`).join("")}
      <button type="button" class="button button-small" data-action="add-reaction-role">＋ Add reaction role</button>`;
    }
    const action = key === "moderation" ? "Built-in /mod command" : key === "tickets" ? "Built-in /ticket command"
      : key === "giveaways" ? "Built-in /giveaway command" : key === "leveling" ? "Built-in /level command"
        : key === "economy" ? "Built-in /balance, /daily, and /pay commands" : key === "reactionRoles"
          ? "Adds or removes the selected role as reactions change" : key === "logging" ? "Logs deleted messages and member leaves" : "Runs on new members";
    return `<article class="module-card" data-module="${key}">
      <div class="module-head"><div class="module-title"><span class="module-icon">${definition.icon}</span><span><strong>${definition.title}</strong><small>${definition.note}</small></span></div>
        <button class="switch" type="button" role="switch" aria-checked="${module.enabled ? "true" : "false"}" aria-label="Enable ${definition.title}" data-module-toggle="${key}"></button>
      </div>
      ${module.enabled && fields ? `<div class="module-fields">${fields}</div>` : ""}
      <div class="module-status">${module.enabled ? `<span class="status-dot online"></span>${escapeHtml(action)}` : `<span class="status-dot offline"></span>Disabled`}</div>
    </article>`;
  }

  function renderModules() {
    if (!state.moduleDraft) {
      state.moduleDraft = Object.fromEntries(Object.keys(MODULES).map(key => [
        key,
        { ...MODULE_DEFAULTS[key], ...(getActiveConfig().modules?.[key] || {}) },
      ]));
    }
    return `<div class="section-title"><div><h2>Server systems</h2><p class="subtitle">Configure real Discord event handlers and built-in commands for this bot.</p></div><button class="button button-primary button-small" data-action="save-modules">Save systems</button></div>
      <div class="callout" style="margin-bottom:14px"><strong>Before deployment:</strong> Enable Server Members Intent and Message Content Intent in the Discord Developer Portal for welcome, leveling, and message automations. Invite the bot with the permissions required by enabled systems.</div>
      <div class="grid module-grid">${Object.keys(MODULES).map(moduleCard).join("")}</div>`;
  }

  function renderAutomations() {
    const rules = getActiveConfig().automations || [];
    return `<div class="section-title"><div><h2>Custom automations</h2><p class="subtitle">Connect a Discord event to a message or role action.</p></div><button class="button button-primary button-small" data-action="add-automation">＋ New rule</button></div>
      <div class="panel">
        ${rules.length ? rules.map((rule, index) => `<div class="automation-row"><span class="tag">${escapeHtml(rule.trigger === "member_join" ? "Member joins" : "Message contains")}</span><div class="bot-row-main"><strong>${escapeHtml(rule.action === "send_message" ? "Send a channel message" : "Add a role")}</strong><small>${escapeHtml(rule.trigger === "message_contains" ? `Matches “${rule.match}”` : rule.message || `Role ${rule.roleId}`)}</small></div><button class="button button-small button-danger" data-action="delete-automation" data-index="${index}">Remove</button></div>`).join("") : `<div class="empty-state"><div class="empty-orb">⤳</div><h2>No automations yet</h2><p>Create a real event rule. Member joins and message matching can send a channel message; join events can also assign a role.</p><button class="button button-primary button-small" data-action="add-automation">＋ Create a rule</button></div>`}
      </div>`;
  }

  function logRow(log) {
    return `<div class="log-row"><span class="log-level ${attr(log.level)}">${escapeHtml(log.level)}</span><span class="log-message">${escapeHtml(log.message)}</span><time class="log-date">${escapeHtml(new Date(log.created_at).toLocaleString())}</time></div>`;
  }

  async function loadLogs() {
    const bot = getActiveBot();
    if (!bot) return;
    const result = await api(`/api/bots/${encodeURIComponent(bot.id)}/logs?limit=80`);
    state.logs = result.logs;
    if (state.view === "logs" || state.botTab === "logs" || state.botTab === "overview") render();
  }

  function renderLogs() {
    return `<div class="section-title"><div><h2>Runtime logs</h2><p class="subtitle">Live events from your bot process and deployment history.</p></div><button class="button button-small" data-action="refresh-logs">↻ Refresh logs</button></div>
      <section class="panel">${state.logs.length ? state.logs.slice().reverse().map(logRow).join("") : `<div class="empty-state"><div class="empty-orb">▤</div><h2>No logs yet</h2><p>Deploy this bot to see connection status, command activity, and server events.</p></div>`}</section>`;
  }

  function renderSettings(bot) {
    return `<div class="section-title"><div><h2>Bot settings</h2><p class="subtitle">Update application details, test server, or rotate the encrypted bot token.</p></div></div>
      <section class="panel"><form data-form="bot-settings" data-id="${attr(bot.id)}" class="form-grid">
        <label class="field"><span>Bot display name</span><input name="name" value="${attr(bot.name)}" maxlength="60" required></label>
        <label class="field"><span>Discord application ID</span><input name="applicationId" value="${attr(bot.applicationId)}" inputmode="numeric" required></label>
        <label class="field full"><span>Test server ID (optional)</span><input name="guildId" value="${attr(bot.guildId || "")}" inputmode="numeric" placeholder="Guild ID for instant test commands"></label>
        <label class="field full"><span>Replace bot token</span><input name="token" type="password" autocomplete="new-password" placeholder="Leave blank to keep the current encrypted token"><small>The stored token is never returned by the API.</small></label>
        <div class="field full"><div class="callout">Keep your bot token private. Never paste it into command blocks or public Discord messages.</div></div>
        <div class="field full form-actions"><button type="submit" class="button button-primary">Save settings</button></div>
      </form></section>
      <section class="panel" style="margin-top:15px"><div class="section-title"><div><h2>Delete bot</h2><p class="subtitle">Stop its runtime and permanently remove its encrypted token, configuration, and logs.</p></div><button class="button button-danger" data-action="delete-bot" data-id="${attr(bot.id)}">Delete bot</button></div></section>`;
  }

  function renderBotView(bot) {
    let body;
    if (state.botTab === "commands") body = renderCommands();
    else if (state.botTab === "modules") body = renderModules();
    else if (state.botTab === "automations") body = renderAutomations();
    else if (state.botTab === "logs") body = renderLogs();
    else if (state.botTab === "settings") body = renderSettings(bot);
    else body = renderBotOverview(bot);
    return `${botHeader(bot)}${body}`;
  }

  function render() {
    if (!state.token || !state.backend) {
      renderLogin();
      return;
    }
    document.querySelector("#profile-name").innerHTML = `${escapeHtml(state.username || "Workspace admin")}<small>Secure workspace</small>`;
    document.querySelector("#bot-count").textContent = String(state.bots.length);
    const active = getActiveBot();
    const title = active ? active.name : ({ overview: "Overview", bots: "My bots", commands: "Command builder", modules: "Server systems", automations: "Automations", logs: "Runtime logs" }[state.view] || "Workspace");
    document.querySelector("#crumb-title").textContent = title;
    document.querySelectorAll(".nav-item").forEach(button => button.classList.toggle("active", button.dataset.view === state.view));
    content.innerHTML = active && (state.view === "bot" || !["overview", "bots"].includes(state.view))
      ? renderBotView(active)
      : state.view === "bots" ? renderBots() : renderOverview();
    if (state.logsTimer) clearInterval(state.logsTimer);
    if (active && ["logs", "overview"].includes(state.botTab)) {
      state.logsTimer = setInterval(() => loadLogs().catch(error => {
        console.error("Could not refresh bot logs:", error);
        setBackendIndicator("offline", "Log refresh failed");
      }), 8000);
    }
    setBackendIndicator("online", "Backend connected");
  }

  function requestPermission(backend) {
    const url = new URL(backend);
    const origin = `${url.origin}/*`;
    return chrome.permissions.request({ origins: [origin] });
  }

  async function handleLogin(form) {
    const values = new FormData(form);
    const rawBackend = String(values.get("backend") || "").trim();
    let base;
    try {
      const url = new URL(rawBackend);
      if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) {
        throw new Error("Enter only the backend origin, without a path or credentials.");
      }
      if (!["https:", "http:"].includes(url.protocol)) throw new Error("Use an HTTPS backend URL.");
      if (url.protocol === "http:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
        throw new Error("HTTP is allowed only for a local development backend.");
      }
      base = url.origin;
    } catch (error) {
      renderLogin(error.message || "Enter a valid backend URL.");
      return;
    }
    try {
      const permissionRequest = requestPermission(base);
      const granted = await permissionRequest;
      if (!granted) throw new Error("Allow SitePilot access to your backend URL to connect.");
      state.backend = base;
      const response = await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: values.get("username"), password: values.get("password") }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not sign in.");
      state.token = result.token;
      state.username = result.username;
      await chrome.storage.local.set({ sitepilotBackend: base });
      await chrome.storage.session.set({ sitepilotSession: { token: result.token, username: result.username, expiresAt: result.expiresAt } });
      await refreshBots();
    } catch (error) {
      renderLogin(error.message);
    }
  }

  function openCreateBot() {
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="create-title">
      <div class="modal-head"><div><h2 id="create-title">Connect a Discord bot</h2><p>Credentials are sent over HTTPS and encrypted immediately on the backend.</p></div><button class="modal-close" data-action="close-modal" aria-label="Close">×</button></div>
      <form data-form="create-bot" class="form-grid">
        <label class="field full"><span>Bot display name</span><input name="name" maxlength="60" placeholder="Community Assistant" required></label>
        <label class="field full"><span>Discord application ID</span><input name="applicationId" inputmode="numeric" placeholder="Found in Developer Portal → General Information" required></label>
        <label class="field full"><span>Bot token</span><input name="token" type="password" autocomplete="new-password" placeholder="Developer Portal → Bot → Reset Token" required></label>
        <label class="field full"><span>Test server ID (optional)</span><input name="guildId" inputmode="numeric" placeholder="Guild ID for instant command updates"></label>
        <div class="field full"><div class="callout"><strong>Never share the token.</strong> Enable the Server Members and Message Content intents in Discord Developer Portal when you need welcome, leveling, or message-match features.</div></div>
        <div class="field full form-actions"><button class="button" type="button" data-action="close-modal">Cancel</button><button class="button button-primary" type="submit">Encrypt and add bot</button></div>
      </form></section></div>`;
    modalRoot.querySelector("input").focus();
  }

  async function selectBot(id) {
    state.activeBotId = id;
    state.botTab = "overview";
    state.view = "bot";
    state.draftCommand = null;
    state.moduleDraft = null;
    state.logs = [];
    render();
    await loadLogs().catch(error => notify(error.message, true));
  }

  async function updateBotConfig(config) {
    const bot = getActiveBot();
    const result = await api(`/api/bots/${encodeURIComponent(bot.id)}`, {
      method: "PUT",
      body: JSON.stringify({
        name: bot.name,
        applicationId: bot.applicationId,
        guildId: bot.guildId || "",
        config,
      }),
    });
    Object.assign(bot, result.bot);
    state.moduleDraft = null;
    notify("Changes saved. Deploy to apply them to the live bot.");
    render();
  }

  async function deployBot(id) {
    const bot = state.bots.find(item => item.id === id);
    if (!bot) return;
    const result = await api(`/api/bots/${encodeURIComponent(id)}/deploy`, { method: "POST", body: "{}" });
    bot.enabled = true;
    bot.status = result.status;
    notify("Deployment started. Check runtime logs for Discord connection status.");
    render();
    setTimeout(() => refreshBots().catch(error => {
      console.error("Could not refresh bot status after deployment:", error);
      setBackendIndicator("offline", "Status refresh failed");
    }), 2500);
  }

  async function stopBot(id) {
    await api(`/api/bots/${encodeURIComponent(id)}/stop`, { method: "POST", body: "{}" });
    const bot = state.bots.find(item => item.id === id);
    if (bot) { bot.status = "offline"; bot.enabled = false; }
    notify("Bot stopped.");
    render();
  }

  async function openInvite(id) {
    const result = await api(`/api/bots/${encodeURIComponent(id)}/invite`);
    await chrome.tabs.create({ url: result.url });
  }

  async function logout() {
    let logoutError;
    try {
      await api("/api/auth/logout", { method: "POST", body: "{}" });
    } catch (error) {
      logoutError = error;
      console.error("Server sign-out failed; clearing the local session:", error);
    }
    state.token = "";
    state.username = "";
    state.bots = [];
    state.activeBotId = null;
    await chrome.storage.session.remove("sitepilotSession");
    render();
    if (logoutError) notify("Signed out locally; the backend session will expire automatically.", true);
  }

  function setView(view) {
    if (!["overview", "bots"].includes(view) && !getActiveBot()) {
      state.view = "bots";
      render();
      notify("Create or select a bot to use the studio.");
      return;
    }
    state.view = view;
    if (["commands", "modules", "automations", "logs"].includes(view)) {
      state.botTab = view;
      state.draftCommand = null;
    }
    render();
    if (view === "logs") loadLogs().catch(error => notify(error.message, true));
  }

  function saveDraftCommand() {
    const name = content.querySelector('[data-draft-field="name"]').value.trim().toLowerCase();
    const description = content.querySelector('[data-draft-field="description"]').value.trim();
    const command = { ...state.draftCommand, name, description };
    const commands = [...(getActiveConfig().commands || [])];
    const index = commands.findIndex(item => item.id === command.id);
    if (index >= 0) commands[index] = command;
    else commands.push(command);
    const config = { ...getActiveConfig(), commands };
    updateBotConfig(config).then(() => { state.draftCommand = { ...command, blocks: structuredClone(command.blocks) }; render(); })
      .catch(error => notify(error.message, true));
  }

  function collectModuleDraft() {
    const modules = structuredClone(state.moduleDraft || getActiveConfig().modules || {});
    for (const [key, base] of Object.entries(MODULE_DEFAULTS)) {
      const card = content.querySelector(`[data-module="${key}"]`);
      if (!card) continue;
      const enabled = card.querySelector(`[data-module-toggle="${key}"]`).getAttribute("aria-checked") === "true";
      const values = Object.fromEntries([...card.querySelectorAll("[name]")].map(input => [input.name, input.value.trim()]));
      let config = { ...base, ...(modules[key] || {}), enabled };
      if (key === "reactionRoles") {
        config.items = [...card.querySelectorAll(".reaction-role-row")].map(row => Object.fromEntries(
          [...row.querySelectorAll("[data-role-field]")].map(input => [input.dataset.roleField, input.value.trim()]),
        ));
      } else {
        config = { ...config, ...values };
      }
      modules[key] = config;
    }
    return { ...getActiveConfig(), modules };
  }

  function addBlock(type) {
    if (!BLOCKS[type] || !state.draftCommand) return;
    const block = { type };
    if (type === "reply") block.text = "Hello {user}!";
    if (type === "embed") { block.title = "An update"; block.description = "Add your embed details."; block.color = "#4A8DFF"; }
    if (type === "log") block.text = "Command completed.";
    if (type === "add_role" || type === "remove_role") block.roleId = "";
    state.draftCommand.blocks.push(block);
    render();
  }

  function handleClick(event) {
    const target = event.target.closest("[data-action], [data-view], [data-bot-tab], [data-command-id], [data-module-toggle]");
    if (!target) return;
    if (target.dataset.view) { setView(target.dataset.view); return; }
    if (target.dataset.botTab) {
      state.botTab = target.dataset.botTab;
      state.view = "bot";
      state.draftCommand = null;
      render();
      if (state.botTab === "logs" || state.botTab === "overview") loadLogs().catch(error => notify(error.message, true));
      return;
    }
    if (target.dataset.commandId) {
      const command = (getActiveConfig().commands || []).find(item => item.id === target.dataset.commandId);
      if (command) state.draftCommand = { ...command, blocks: structuredClone(command.blocks) };
      render();
      return;
    }
    if (target.dataset.moduleToggle) {
      const checked = target.getAttribute("aria-checked") === "true";
      target.setAttribute("aria-checked", String(!checked));
      const card = target.closest(".module-card");
      const key = target.dataset.moduleToggle;
      const modules = collectModuleDraft().modules;
      modules[key].enabled = !checked;
      state.moduleDraft = modules;
      render();
      return;
    }
    switch (target.dataset.action) {
      case "home": setView("overview"); break;
      case "create-bot": openCreateBot(); break;
      case "close-modal":
        if (event.target === target || target.matches("button")) modalRoot.innerHTML = "";
        break;
      case "refresh": refreshBots().catch(error => notify(error.message, true)); break;
      case "select-bot": selectBot(target.dataset.id).catch(error => notify(error.message, true)); break;
      case "deploy": deployBot(target.dataset.id).catch(error => notify(error.message, true)); break;
      case "stop": stopBot(target.dataset.id).catch(error => notify(error.message, true)); break;
      case "invite": openInvite(target.dataset.id).catch(error => notify(error.message, true)); break;
      case "logout": logout().catch(error => notify(error.message, true)); break;
      case "new-command": state.draftCommand = newCommand(); render(); break;
      case "save-command": saveDraftCommand(); break;
      case "remove-block":
        state.draftCommand.blocks.splice(Number(target.dataset.index), 1);
        render();
        break;
      case "delete-command": {
        const commands = getActiveConfig().commands.filter(item => item.id !== state.draftCommand.id);
        updateBotConfig({ ...getActiveConfig(), commands }).then(() => { state.draftCommand = commands.length ? { ...commands[0], blocks: structuredClone(commands[0].blocks) } : newCommand(); render(); }).catch(error => notify(error.message, true));
        break;
      }
      case "save-modules": updateBotConfig(collectModuleDraft()).catch(error => notify(error.message, true)); break;
      case "add-reaction-role": {
        const modules = collectModuleDraft().modules;
        modules.reactionRoles.items.push({ messageId: "", emoji: "", roleId: "" });
        state.moduleDraft = modules;
        render();
        break;
      }
      case "remove-reaction-role": {
        const modules = collectModuleDraft().modules;
        modules.reactionRoles.items.splice(Number(target.dataset.index), 1);
        state.moduleDraft = modules;
        render();
        break;
      }
      case "add-automation": openAutomationModal(); break;
      case "delete-automation": {
        const automations = [...getActiveConfig().automations];
        automations.splice(Number(target.dataset.index), 1);
        updateBotConfig({ ...getActiveConfig(), automations }).catch(error => notify(error.message, true));
        break;
      }
      case "refresh-logs": loadLogs().catch(error => notify(error.message, true)); break;
      case "delete-bot": deleteBot(target.dataset.id).catch(error => notify(error.message, true)); break;
    }
  }

  function openAutomationModal() {
    modalRoot.innerHTML = `<div class="modal-backdrop" data-action="close-modal"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="automation-title">
      <div class="modal-head"><div><h2 id="automation-title">Create automation</h2><p>Rules run on Discord events while the bot is online.</p></div><button class="modal-close" data-action="close-modal">×</button></div>
      <form data-form="automation" class="form-grid">
        <label class="field"><span>When</span><select name="trigger"><option value="member_join">A member joins</option><option value="message_contains">A message contains text</option></select></label>
        <label class="field"><span>Then</span><select name="action"><option value="send_message">Send a channel message</option><option value="add_role">Assign a role</option></select></label>
        <label class="field full" data-automation-field="match"><span>Match text</span><input name="match" placeholder="e.g. !help"></label>
        <label class="field full" data-automation-field="channel"><span>Channel ID</span><input name="channelId" placeholder="123456789012345678"></label>
        <label class="field full hidden" data-automation-field="role"><span>Role ID</span><input name="roleId" placeholder="123456789012345678"></label>
        <label class="field full" data-automation-field="message"><span>Message</span><textarea name="message" placeholder="Welcome {user}!" maxlength="1000"></textarea><small>Use {user} to mention the joining member.</small></label>
        <div class="field full form-actions"><button class="button" type="button" data-action="close-modal">Cancel</button><button class="button button-primary" type="submit">Save automation</button></div>
      </form></section></div>`;
    const form = modalRoot.querySelector('[data-form="automation"]');
    form.elements.trigger.addEventListener("change", updateAutomationFields);
    form.elements.action.addEventListener("change", updateAutomationFields);
    updateAutomationFields();
  }

  function updateAutomationFields() {
    const form = modalRoot.querySelector('[data-form="automation"]');
    if (!form) return;
    const trigger = form.elements.trigger.value;
    const action = form.elements.action.value;
    form.querySelector('[data-automation-field="match"]').classList.toggle("hidden", trigger !== "message_contains");
    form.querySelector('[data-automation-field="channel"]').classList.toggle("hidden", action !== "send_message");
    form.querySelector('[data-automation-field="message"]').classList.toggle("hidden", action !== "send_message");
    form.querySelector('[data-automation-field="role"]').classList.toggle("hidden", action !== "add_role");
    form.querySelector('[data-automation-field="role"] input').required = action === "add_role";
  }

  async function deleteBot(id) {
    if (!confirm("Delete this bot? Its token, settings, and runtime logs will be permanently removed.")) return;
    await api(`/api/bots/${encodeURIComponent(id)}`, { method: "DELETE" });
    state.activeBotId = null;
    state.view = "bots";
    state.botTab = "overview";
    await refreshBots();
    notify("Bot deleted.");
  }

  async function handleSubmit(event) {
    const form = event.target.closest("form[data-form]");
    if (!form) return;
    event.preventDefault();
    const formType = form.dataset.form;
    if (formType === "login") {
      await handleLogin(form);
      return;
    }
    if (formType === "create-bot") {
      const values = Object.fromEntries(new FormData(form));
      try {
        const result = await api("/api/bots", { method: "POST", body: JSON.stringify(values) });
        modalRoot.innerHTML = "";
        await refreshBots();
        await selectBot(result.bot.id);
        notify("Bot added. Configure systems and deploy when ready.");
      } catch (error) { notify(error.message, true); }
      return;
    }
    if (formType === "bot-settings") {
      const bot = getActiveBot();
      const values = Object.fromEntries(new FormData(form));
      const result = await api(`/api/bots/${encodeURIComponent(bot.id)}`, {
        method: "PUT",
        body: JSON.stringify({ ...values, config: bot.config }),
      });
      Object.assign(bot, result.bot);
      render();
      notify("Bot settings saved.");
      return;
    }
    if (formType === "automation") {
      const values = Object.fromEntries(new FormData(form));
      const rules = [...getActiveConfig().automations];
      rules.push(values);
      await updateBotConfig({ ...getActiveConfig(), automations: rules });
      modalRoot.innerHTML = "";
    }
  }

  function handleInput(event) {
    const target = event.target;
    if (target.dataset.draftField && state.draftCommand) {
      state.draftCommand[target.dataset.draftField] = target.value;
      const preview = content.querySelector(".command-preview");
      if (preview) {
        preview.querySelector(".tag").textContent = `/${state.draftCommand.name || "your-command"}`;
        preview.querySelector(".preview-card").outerHTML = renderCommandPreview(state.draftCommand);
      }
      return;
    }
    if (target.dataset.blockField && state.draftCommand) {
      const block = state.draftCommand.blocks[Number(target.dataset.index)];
      if (block) block[target.dataset.blockField] = target.value;
      const preview = content.querySelector(".command-preview .preview-card");
      if (preview) preview.outerHTML = renderCommandPreview(state.draftCommand);
      return;
    }
    if (target.closest(".module-card") && (target.name || target.dataset.roleField)) {
      state.moduleDraft = collectModuleDraft().modules;
    }
  }

  function handleDragStart(event) {
    const block = event.target.closest(".action-block");
    if (block) {
      event.dataTransfer.setData("text/sitepilot-reorder-index", block.dataset.blockIndex);
      event.dataTransfer.effectAllowed = "move";
      return;
    }
    const chip = event.target.closest("[data-block-type]");
    if (chip) {
      event.dataTransfer.setData("text/sitepilot-block", chip.dataset.blockType);
      event.dataTransfer.effectAllowed = "copy";
    }
  }

  function handleDragOver(event) {
    const zone = event.target.closest("[data-dropzone]");
    const block = event.target.closest(".action-block");
    if (zone || block) {
      event.preventDefault();
      zone?.classList.add("dragover");
    }
  }

  function handleDragLeave(event) {
    const zone = event.target.closest("[data-dropzone]");
    if (zone && !zone.contains(event.relatedTarget)) zone.classList.remove("dragover");
  }

  function handleDrop(event) {
    const zone = event.target.closest("[data-dropzone]");
    if (!zone) return;
    event.preventDefault();
    zone.classList.remove("dragover");
    const reorderFrom = event.dataTransfer.getData("text/sitepilot-reorder-index");
    const targetBlock = event.target.closest(".action-block");
    if (reorderFrom !== "" && targetBlock) {
      const from = Number(reorderFrom);
      const to = Number(targetBlock.dataset.blockIndex);
      const [moved] = state.draftCommand.blocks.splice(from, 1);
      state.draftCommand.blocks.splice(to, 0, moved);
      render();
      return;
    }
    const blockType = event.dataTransfer.getData("text/sitepilot-block");
    if (blockType) addBlock(blockType);
  }

  async function boot() {
    await loadCredentials();
    if (!state.token || !state.backend) {
      render();
      return;
    }
    try {
      const me = await api("/api/auth/me");
      state.username = me.username;
      await refreshBots();
      setBackendIndicator("online", "Backend connected");
    } catch (error) {
      if (state.token) {
        state.token = "";
        await chrome.storage.session.remove("sitepilotSession");
        renderLogin(error.message);
      }
    }
  }

  document.addEventListener("click", handleClick);
  document.addEventListener("submit", event => handleSubmit(event).catch(error => notify(error.message, true)));
  document.addEventListener("input", handleInput);
  document.addEventListener("dragstart", handleDragStart);
  document.addEventListener("dragover", handleDragOver);
  document.addEventListener("dragleave", handleDragLeave);
  document.addEventListener("drop", handleDrop);
  document.addEventListener("click", event => {
    const chip = event.target.closest("[data-block-type]");
    if (chip) addBlock(chip.dataset.blockType);
  });
  document.addEventListener("change", event => {
    if (event.target.name === "trigger" || event.target.name === "action") updateAutomationFields();
  });

  boot().catch(error => {
    renderLogin(error.message);
    setBackendIndicator("offline", "Backend unavailable");
  });
})();
