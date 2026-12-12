const BLOCK_TYPES = new Set([
  "reply",
  "embed",
  "add_role",
  "remove_role",
  "timeout_member",
  "kick_member",
  "ban_member",
  "log",
]);

const MODULE_NAMES = new Set([
  "welcome",
  "moderation",
  "tickets",
  "giveaways",
  "reactionRoles",
  "logging",
  "leveling",
  "economy",
]);
const RESERVED_COMMANDS = new Set(["ping", "ticket", "close", "giveaway", "level", "balance", "daily", "pay", "mod"]);
const SNOWFLAKE = /^\d{17,20}$/;

function requireString(value, name, maximum, { optional = false } = {}) {
  if (optional && (value === undefined || value === null || value === "")) return null;
  if (typeof value !== "string" || value.trim().length === 0 || value.length > maximum) {
    throw new Error(`${name} must be a non-empty string of at most ${maximum} characters.`);
  }
  return value.trim();
}

function validateBotInput(input, { allowToken = true } = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Bot configuration must be an object.");
  }
  const name = requireString(input.name, "Name", 60);
  const applicationId = requireString(input.applicationId, "Application ID", 24);
  if (!/^\d{17,20}$/.test(applicationId)) throw new Error("Application ID must be a Discord snowflake.");
  const guildId = requireString(input.guildId, "Test server ID", 24, { optional: true });
  if (guildId && !/^\d{17,20}$/.test(guildId)) throw new Error("Test server ID must be a Discord snowflake.");
  const token = allowToken && input.token !== undefined
    ? requireString(input.token, "Bot token", 256)
    : undefined;
  if (allowToken && !token) throw new Error("Bot token is required.");

  return { name, applicationId, guildId, token };
}

function validateConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("Bot configuration must be an object.");
  }
  if (!Array.isArray(config.commands) || config.commands.length > 100) {
    throw new Error("Commands must be a list of at most 100 slash commands.");
  }
  if (!config.modules || typeof config.modules !== "object" || Array.isArray(config.modules)) {
    throw new Error("Modules must be an object.");
  }
  for (const name of Object.keys(config.modules)) {
    if (!MODULE_NAMES.has(name)) throw new Error(`Unknown module: ${name}`);
    const module = config.modules[name];
    if (!module || typeof module !== "object" || Array.isArray(module)) {
      throw new Error(`Module ${name} must be an object.`);
    }
  }
  if (!Array.isArray(config.automations) || config.automations.length > 100) {
    throw new Error("Automations must be a list of at most 100 rules.");
  }

  const commandNames = new Set();
  for (const command of config.commands) {
    if (!command || typeof command !== "object" || Array.isArray(command)) {
      throw new Error("Each command must be an object.");
    }
    const name = requireString(command.name, "Command name", 32);
    if (!/^[\w-]{1,32}$/.test(name)) throw new Error(`Invalid slash command name: ${name}`);
    if (name !== name.toLowerCase()) throw new Error(`Slash command names must be lowercase: ${name}`);
    if (RESERVED_COMMANDS.has(name)) throw new Error(`/${name} is reserved by a built-in module.`);
    if (commandNames.has(name)) throw new Error(`Duplicate slash command: /${name}`);
    commandNames.add(name);
    requireString(command.description, `Description for /${name}`, 100);
    if (!Array.isArray(command.blocks) || command.blocks.length < 1 || command.blocks.length > 30) {
      throw new Error(`Command /${name} must contain between 1 and 30 action blocks.`);
    }
    for (const block of command.blocks) {
      if (!block || typeof block !== "object" || !BLOCK_TYPES.has(block.type)) {
        throw new Error(`Command /${name} contains an unsupported action block.`);
      }
      if (["reply", "log"].includes(block.type)) requireString(block.text, "Block text", 2000);
      if (block.type === "embed") {
        requireString(block.title, "Embed title", 256);
        requireString(block.description, "Embed description", 4000);
      }
      if (["add_role", "remove_role"].includes(block.type)) {
        const roleId = requireString(block.roleId, "Role ID", 24);
        if (!SNOWFLAKE.test(roleId)) throw new Error("Role ID must be a Discord snowflake.");
      }
    }
  }

  for (const [name, module] of Object.entries(config.modules)) {
    if (module.enabled !== undefined && typeof module.enabled !== "boolean") {
      throw new Error(`${name}.enabled must be a boolean.`);
    }
    for (const field of ["channelId", "categoryId"]) {
      if (module[field] && !SNOWFLAKE.test(module[field])) {
        throw new Error(`${name}.${field} must be a Discord snowflake.`);
      }
    }
    if (module.supportRoleId && !SNOWFLAKE.test(module.supportRoleId)) {
      throw new Error(`${name}.supportRoleId must be a Discord snowflake.`);
    }
    if (name === "welcome" && module.message !== undefined) requireString(module.message, "Welcome message", 1000);
    if (module.enabled && name === "welcome") {
      if (!SNOWFLAKE.test(module.channelId || "")) throw new Error("Welcome channel ID is required and must be a Discord snowflake.");
      requireString(module.message, "Welcome message", 1000);
    }
    if (module.enabled && name === "logging" && !SNOWFLAKE.test(module.channelId || "")) {
      throw new Error("Logging channel ID is required and must be a Discord snowflake.");
    }
    if (name === "reactionRoles") {
      if (!Array.isArray(module.items) || module.items.length > 50) {
        throw new Error("Reaction role items must be a list of at most 50 entries.");
      }
      for (const item of module.items) {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw new Error("Each reaction role must be an object.");
        }
        if (!SNOWFLAKE.test(item.messageId || "") || !SNOWFLAKE.test(item.roleId || "")) {
          throw new Error("Reaction role message and role IDs must be Discord snowflakes.");
        }
        requireString(item.emoji, "Reaction role emoji", 100);
      }
      if (module.enabled && module.items.length === 0) {
        throw new Error("Add at least one reaction role mapping before enabling the system.");
      }
    }
  }

  const builtInCount = 1
    + (config.modules.tickets?.enabled ? 2 : 0)
    + ["moderation", "giveaways", "leveling"].filter(name => config.modules[name]?.enabled).length
    + (config.modules.economy?.enabled ? 3 : 0);
  if (config.commands.length + builtInCount > 100) {
    throw new Error("Discord allows at most 100 total slash commands for this bot.");
  }

  for (const rule of config.automations) {
    if (!rule || !["member_join", "message_contains"].includes(rule.trigger)) {
      throw new Error("Automation trigger must be member_join or message_contains.");
    }
    if (rule.trigger === "message_contains") requireString(rule.match, "Automation match", 100);
    if (!["send_message", "add_role"].includes(rule.action)) {
      throw new Error("Automation action must be send_message or add_role.");
    }
    if (rule.action === "add_role" && rule.trigger !== "member_join") {
      throw new Error("Role assignment automations can only run when a member joins.");
    }
    const target = requireString(rule.channelId || rule.roleId, "Automation target", 24);
    if (!SNOWFLAKE.test(target)) throw new Error("Automation target must be a Discord snowflake.");
    if (rule.action === "send_message") requireString(rule.message, "Automation message", 1000);
    if (rule.action === "add_role" && !SNOWFLAKE.test(rule.roleId || "")) {
      throw new Error("Automation role ID must be a Discord snowflake.");
    }
  }
  return config;
}

module.exports = { validateBotInput, validateConfig };
