const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const test = require("node:test");

process.env.TOKEN_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.DATABASE_URL ||= "postgres://localhost/sitepilot_test";

const { decryptSecret, encryptSecret } = require("../crypto-utils");
const { commandDefinitions } = require("../runtime");
const { validateBotInput, validateConfig } = require("../validation");

const channelId = "123456789012345678";

test("bot input validates Discord IDs and requires a token for new bots", () => {
  const valid = validateBotInput({
    name: "Community bot",
    applicationId: "123456789012345678",
    guildId: channelId,
    token: "discord-token-value",
  });
  assert.equal(valid.applicationId, channelId);
  assert.equal(valid.token, "discord-token-value");
  assert.throws(() => validateBotInput({ name: "Bad", applicationId: "not-an-id", token: "x" }), /snowflake/);
  assert.throws(() => validateBotInput({ name: "Missing token", applicationId: channelId }), /Bot token/);
});

test("command and module configuration accepts supported workflows and rejects unsafe shapes", () => {
  const config = {
    commands: [{
      id: "command-1",
      name: "hello",
      description: "Greet the member",
      blocks: [{ type: "reply", text: "Hello {user}!" }],
    }],
    modules: {
      welcome: { enabled: true, channelId, message: "Welcome {user}!" },
      reactionRoles: { enabled: true, items: [{ messageId: channelId, roleId: channelId, emoji: "🎮" }] },
    },
    automations: [{
      trigger: "member_join",
      action: "send_message",
      channelId,
      message: "Welcome {user}!",
    }],
  };
  assert.equal(validateConfig(config), config);

  assert.throws(() => validateConfig({
    commands: [{ name: "UpperCase", description: "Invalid name", blocks: [] }],
    modules: {},
    automations: [],
  }), /lowercase/);
  assert.throws(() => validateConfig({
    commands: [],
    modules: {},
    automations: [{ trigger: "message_contains", match: "hello", action: "add_role", roleId: channelId }],
  }), /only run when a member joins/);
  assert.throws(() => validateConfig({
    commands: [],
    modules: { logging: { enabled: true } },
    automations: [],
  }), /Logging channel ID is required/);
  assert.throws(() => validateConfig({
    commands: [],
    modules: { reactionRoles: { enabled: true, items: [] } },
    automations: [],
  }), /at least one reaction role mapping/);
  assert.throws(() => validateConfig({
    commands: [{ name: "broken", description: "Invalid block", blocks: [{ type: "execute_shell" }] }],
    modules: {},
    automations: [],
  }), /unsupported action block/);
});

test("bot tokens are encrypted with authenticated encryption and never stored as plaintext", () => {
  const token = "discord-super-secret-token";
  const encrypted = encryptSecret(token);
  assert.equal(encrypted.includes(token), false);
  assert.equal(decryptSecret(encrypted), token);
  assert.notEqual(encryptSecret(token), encrypted);
  const tampered = `${encrypted.slice(0, -1)}${encrypted.endsWith("a") ? "b" : "a"}`;
  assert.throws(() => decryptSecret(tampered));
});

test("runtime registers configured built-in and custom slash commands", () => {
  const commands = commandDefinitions({
    commands: [{ name: "hello", description: "Say hello", blocks: [{ type: "reply", text: "Hello" }] }],
    modules: {
      tickets: { enabled: true },
      moderation: { enabled: true },
      giveaways: { enabled: true },
      leveling: { enabled: true },
      economy: { enabled: true },
    },
  });
  const names = commands.map(command => command.name);
  for (const name of ["ping", "hello", "mod", "ticket", "close", "giveaway", "level", "balance", "daily", "pay"]) {
    assert.ok(names.includes(name), `expected /${name} to be registered`);
  }
  assert.throws(() => commandDefinitions({
    commands: [{ name: "ping", description: "Shadow built-in", blocks: [] }],
    modules: {},
  }), /reserved/);
});
