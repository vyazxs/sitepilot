const {
  ChannelType,
  Client,
  EmbedBuilder,
  GatewayIntentBits,
  Partials,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");
const { randomInt, randomUUID } = require("node:crypto");
const { pool } = require("./db");
const { decryptSecret } = require("./crypto-utils");

const activeClients = new Map();
const RESERVED_COMMANDS = new Set(["ping", "ticket", "close", "giveaway", "level", "balance", "daily", "pay", "mod"]);

function commandDefinitions(config) {
  const commands = [
    new SlashCommandBuilder().setName("ping").setDescription("Check whether the bot is online."),
  ];
  const modules = config.modules || {};
  if (modules.tickets?.enabled) {
    commands.push(new SlashCommandBuilder().setName("ticket").setDescription("Open a private support ticket."));
    commands.push(new SlashCommandBuilder().setName("close").setDescription("Close your current support ticket."));
  }
  if (modules.giveaways?.enabled) {
    commands.push(new SlashCommandBuilder()
      .setName("giveaway")
      .setDescription("Start a giveaway in this channel.")
      .addStringOption(option => option.setName("prize").setDescription("Giveaway prize").setRequired(true).setMaxLength(100))
      .addIntegerOption(option => option.setName("minutes").setDescription("Duration in minutes").setRequired(true).setMinValue(1).setMaxValue(10080)));
  }
  if (modules.leveling?.enabled) {
    commands.push(new SlashCommandBuilder().setName("level").setDescription("View your level and XP."));
  }
  if (modules.economy?.enabled) {
    commands.push(new SlashCommandBuilder().setName("balance").setDescription("View your points balance."));
    commands.push(new SlashCommandBuilder().setName("daily").setDescription("Claim your daily points."));
    commands.push(new SlashCommandBuilder()
      .setName("pay")
      .setDescription("Transfer points to another member.")
      .addUserOption(option => option.setName("member").setDescription("Member receiving points").setRequired(true))
      .addIntegerOption(option => option.setName("amount").setDescription("Points to send").setRequired(true).setMinValue(1).setMaxValue(1000000)));
  }
  if (modules.moderation?.enabled) {
    commands.push(new SlashCommandBuilder()
      .setName("mod")
      .setDescription("Timeout, kick, or ban a member.")
      .addStringOption(option => option.setName("action").setDescription("Moderation action").setRequired(true)
        .addChoices(
          { name: "Timeout", value: "timeout" },
          { name: "Kick", value: "kick" },
          { name: "Ban", value: "ban" },
        ))
      .addUserOption(option => option.setName("target").setDescription("Member to moderate").setRequired(true))
      .addStringOption(option => option.setName("reason").setDescription("Reason").setMaxLength(300))
      .addIntegerOption(option => option.setName("minutes").setDescription("Timeout duration (1-40320 minutes)").setMinValue(1).setMaxValue(40320)));
  }
  for (const command of config.commands || []) {
    if (RESERVED_COMMANDS.has(command.name)) throw new Error(`/${command.name} is reserved by a built-in module.`);
    const builder = new SlashCommandBuilder()
      .setName(command.name)
      .setDescription(command.description);
    if (command.blocks.some(block => ["timeout_member", "kick_member", "ban_member"].includes(block.type))) {
      builder.addUserOption(option => option.setName("target").setDescription("Member to moderate").setRequired(true));
    }
    commands.push(builder);
  }
  return commands.map(command => command.toJSON());
}

async function writeLog(botId, level, message) {
  const safeMessage = String(message).slice(0, 1000);
  console[level === "error" ? "error" : level === "warn" ? "warn" : "info"](`[bot:${botId}] ${safeMessage}`);
  await pool.query(
    "INSERT INTO bot_logs (bot_id, level, message) VALUES ($1, $2, $3)",
    [botId, level, safeMessage],
  );
}

function logSafely(botId, level, message) {
  writeLog(botId, level, message).catch(error => console.error("Could not persist bot log:", error.message));
}

function formatText(text, context) {
  return String(text)
    .replaceAll("{user}", `<@${context.userId}>`)
    .replaceAll("{server}", context.guildName || "server");
}

function memberHasPermission(interaction, permission) {
  return interaction.memberPermissions?.has(permission) === true;
}

async function executeBlocks(interaction, command, botId) {
  const target = interaction.options.getMember("target");
  const targetUser = interaction.options.getUser("target");
  const hasModerationBlock = command.blocks.some(block => ["timeout_member", "kick_member", "ban_member"].includes(block.type));
  if (hasModerationBlock && !memberHasPermission(interaction, PermissionFlagsBits.ManageGuild)) {
    throw new Error("You need the Manage Server permission to run moderation blocks.");
  }
  if (command.blocks.some(block => ["add_role", "remove_role"].includes(block.type))
    && !memberHasPermission(interaction, PermissionFlagsBits.ManageRoles)) {
    throw new Error("You need Manage Roles permission to run role blocks.");
  }
  await interaction.deferReply({ ephemeral: true });
  const context = {
    userId: targetUser?.id || interaction.user.id,
    guildName: interaction.guild?.name || "server",
  };
  let replied = false;
  for (const block of command.blocks) {
    if (block.type === "reply") {
      const content = formatText(block.text, context);
      if (!replied) {
        await interaction.editReply({ content, allowedMentions: { parse: [] } });
        replied = true;
      } else {
        await interaction.followUp({ content, allowedMentions: { parse: [] }, ephemeral: true });
      }
    } else if (block.type === "embed") {
      const embed = new EmbedBuilder().setTitle(block.title).setDescription(formatText(block.description, context));
      if (block.color && /^#[\da-f]{6}$/i.test(block.color)) embed.setColor(block.color);
      const payload = { embeds: [embed], allowedMentions: { parse: [] } };
      if (!replied) {
        await interaction.editReply(payload);
        replied = true;
      } else {
        await interaction.followUp({ ...payload, ephemeral: true });
      }
    } else if (block.type === "add_role" || block.type === "remove_role") {
      if (!interaction.guild) throw new Error("This action must be used in a server.");
      const member = target || await interaction.guild.members.fetch(interaction.user.id);
      if (block.type === "add_role") await member.roles.add(block.roleId);
      else await member.roles.remove(block.roleId);
    } else if (block.type === "timeout_member") {
      if (!target) throw new Error("Select a target member for this command.");
      await target.timeout(10 * 60 * 1000, "Applied by a SitePilot command.");
    } else if (block.type === "kick_member") {
      if (!target) throw new Error("Select a target member for this command.");
      await target.kick("Applied by a SitePilot command.");
    } else if (block.type === "ban_member") {
      if (!target) throw new Error("Select a target member for this command.");
      await target.ban({ reason: "Applied by a SitePilot command." });
    } else if (block.type === "log") {
      await writeLog(botId, "info", formatText(block.text, context));
    }
  }
  if (!replied) {
    await interaction.editReply({ content: "Done." });
  }
}

async function ensureCounter(botId, guildId, userId) {
  await pool.query(
    `INSERT INTO bot_counters (bot_id, guild_id, user_id) VALUES ($1, $2, $3)
     ON CONFLICT (bot_id, guild_id, user_id) DO NOTHING`,
    [botId, guildId, userId],
  );
}

async function handleInteraction(interaction, bot) {
  if (!interaction.isChatInputCommand()) return;
  const modules = bot.config.modules || {};
  const custom = (bot.config.commands || []).find(command => command.name === interaction.commandName);
  try {
    if (interaction.commandName === "ping") {
      await interaction.reply({ content: `Pong — ${interaction.client.ws.ping} ms`, ephemeral: true });
    } else if (custom) {
      await executeBlocks(interaction, custom, bot.id);
    } else if (interaction.commandName === "mod") {
      if (!memberHasPermission(interaction, PermissionFlagsBits.ModerateMembers)
        && !memberHasPermission(interaction, PermissionFlagsBits.KickMembers)
        && !memberHasPermission(interaction, PermissionFlagsBits.BanMembers)) {
        await interaction.reply({ content: "You need a moderation permission to use this command.", ephemeral: true });
        return;
      }
      const action = interaction.options.getString("action", true);
      const member = interaction.options.getMember("target");
      const reason = interaction.options.getString("reason") || "No reason provided.";
      if (!member) throw new Error("That member is not in this server.");
      await interaction.deferReply({ ephemeral: true });
      if (action === "timeout") {
        if (!memberHasPermission(interaction, PermissionFlagsBits.ModerateMembers)) throw new Error("You need Moderate Members permission.");
        const minutes = interaction.options.getInteger("minutes") || 10;
        await member.timeout(minutes * 60_000, reason);
      } else if (action === "kick") {
        if (!memberHasPermission(interaction, PermissionFlagsBits.KickMembers)) throw new Error("You need Kick Members permission.");
        await member.kick(reason);
      } else {
        if (!memberHasPermission(interaction, PermissionFlagsBits.BanMembers)) throw new Error("You need Ban Members permission.");
        await member.ban({ reason });
      }
      logSafely(bot.id, "warn", `${interaction.user.tag} used /mod ${action} on ${member.user.tag}: ${reason}`);
      await interaction.editReply({ content: `Moderation action completed: ${action} ${member.user.tag}.` });
    } else if (interaction.commandName === "ticket") {
      if (!modules.tickets?.enabled) throw new Error("Tickets are currently disabled.");
      const guild = interaction.guild;
      if (!guild) throw new Error("Tickets can only be opened in a server.");
      const existing = guild.channels.cache.find(channel => channel.topic === `sitepilot-ticket:${interaction.user.id}`);
      if (existing) {
        await interaction.reply({ content: `You already have an open ticket: ${existing}`, ephemeral: true });
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      const overwrites = [
        { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
      ];
      if (/^\d{17,20}$/.test(modules.tickets.supportRoleId || "")) {
        overwrites.push({
          id: modules.tickets.supportRoleId,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
        });
      }
      if (guild.members.me) {
        overwrites.push({
          id: guild.members.me.id,
          allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory],
        });
      }
      const channel = await guild.channels.create({
        name: `ticket-${interaction.user.username}`.toLowerCase().replace(/[^a-z0-9-]/g, "-").slice(0, 90),
        type: ChannelType.GuildText,
        topic: `sitepilot-ticket:${interaction.user.id}`,
        parent: modules.tickets.categoryId || undefined,
        permissionOverwrites: overwrites,
      });
      await channel.send({ content: `Support ticket opened by <@${interaction.user.id}>.`, allowedMentions: { users: [interaction.user.id] } });
      await interaction.editReply({ content: `Your private ticket is ready: ${channel}` });
    } else if (interaction.commandName === "close") {
      const channel = interaction.channel;
      const ownerId = channel?.topic?.startsWith("sitepilot-ticket:")
        ? channel.topic.slice("sitepilot-ticket:".length)
        : "";
      if (!ownerId) throw new Error("Use /close inside an open SitePilot ticket.");
      const supportRoleId = modules.tickets.supportRoleId;
      await interaction.deferReply({ ephemeral: true });
      const currentMember = await interaction.guild.members.fetch(interaction.user.id);
      const isSupport = /^\d{17,20}$/.test(supportRoleId || "")
        && currentMember.roles.cache.has(supportRoleId);
      if (interaction.user.id !== ownerId
        && !isSupport
        && !memberHasPermission(interaction, PermissionFlagsBits.ManageChannels)) {
        throw new Error("Only the ticket owner or a channel manager can close this ticket.");
      }
      await channel.permissionOverwrites.edit(ownerId, { SendMessages: false });
      await channel.setName(`closed-${channel.name}`.slice(0, 100));
      await channel.setTopic(`sitepilot-ticket-closed:${ownerId}`);
      await interaction.editReply({ content: "Ticket closed. The channel history is preserved." });
    } else if (interaction.commandName === "giveaway") {
      if (!modules.giveaways?.enabled) throw new Error("Giveaways are currently disabled.");
      const prize = interaction.options.getString("prize", true);
      const minutes = interaction.options.getInteger("minutes", true);
      const endsAt = new Date(Date.now() + minutes * 60_000);
      const giveawayId = randomUUID();
      await interaction.deferReply({ ephemeral: true });
      const embed = new EmbedBuilder()
        .setTitle(`🎉 ${prize}`)
        .setDescription(`React with 🎉 to enter.\nEnds <t:${Math.floor(endsAt.getTime() / 1000)}:R>.`)
        .setColor("#8b72ff");
      const message = await interaction.channel.send({ embeds: [embed] });
      await message.react("🎉");
      await pool.query(
        `INSERT INTO bot_giveaways (id, bot_id, guild_id, channel_id, message_id, prize, ends_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [giveawayId, bot.id, interaction.guildId, interaction.channelId, message.id, prize, endsAt],
      );
      await interaction.editReply({ content: `Giveaway posted. It ends <t:${Math.floor(endsAt.getTime() / 1000)}:R>.` });
    } else if (interaction.commandName === "level" || interaction.commandName === "balance" || interaction.commandName === "daily" || interaction.commandName === "pay") {
      if (!interaction.guildId) throw new Error("This command can only be used in a server.");
      if (interaction.commandName === "pay") {
        if (!modules.economy?.enabled) throw new Error("Economy is currently disabled.");
        const recipient = interaction.options.getUser("member", true);
        const amount = interaction.options.getInteger("amount", true);
        if (recipient.id === interaction.user.id) throw new Error("You cannot transfer points to yourself.");
        if (recipient.bot) throw new Error("Points cannot be transferred to bot accounts.");
        await interaction.deferReply({ ephemeral: true });
        await ensureCounter(bot.id, interaction.guildId, interaction.user.id);
        await ensureCounter(bot.id, interaction.guildId, recipient.id);
        const connection = await pool.connect();
        try {
          await connection.query("BEGIN");
          const debit = await connection.query(
            `UPDATE bot_counters SET points=points-$4
             WHERE bot_id=$1 AND guild_id=$2 AND user_id=$3 AND points >= $4
             RETURNING points`,
            [bot.id, interaction.guildId, interaction.user.id, amount],
          );
          if (!debit.rowCount) throw new Error("You do not have enough points for that transfer.");
          const credit = await connection.query(
            `UPDATE bot_counters SET points=points+$4
             WHERE bot_id=$1 AND guild_id=$2 AND user_id=$3
             RETURNING points`,
            [bot.id, interaction.guildId, recipient.id, amount],
          );
          await connection.query("COMMIT");
          await interaction.editReply({
            content: `Transferred **${amount}** points to <@${recipient.id}>. Your balance is **${debit.rows[0].points}**.`,
            allowedMentions: { users: [recipient.id] },
          });
          logSafely(bot.id, "info", `${interaction.user.tag} transferred ${amount} points to ${recipient.tag}.`);
        } catch (error) {
          await connection.query("ROLLBACK")
            .catch(rollbackError => console.error("Could not roll back points transfer:", rollbackError.message));
          throw error;
        } finally {
          connection.release();
        }
        return;
      }
      await interaction.deferReply({ ephemeral: true });
      await ensureCounter(bot.id, interaction.guildId, interaction.user.id);
      if (interaction.commandName === "daily") {
        if (!modules.economy?.enabled) throw new Error("Economy is currently disabled.");
        const result = await pool.query(
          `UPDATE bot_counters SET points = points + 100, last_daily_at = NOW()
           WHERE bot_id = $1 AND guild_id = $2 AND user_id = $3
             AND (last_daily_at IS NULL OR last_daily_at < NOW() - INTERVAL '24 hours')
           RETURNING points`,
          [bot.id, interaction.guildId, interaction.user.id],
        );
        if (!result.rowCount) throw new Error("You already claimed your daily points. Try again after 24 hours.");
        await interaction.editReply({ content: `Daily claimed! Your balance is **${result.rows[0].points}** points.` });
      } else {
        const result = await pool.query(
          "SELECT points, xp FROM bot_counters WHERE bot_id=$1 AND guild_id=$2 AND user_id=$3",
          [bot.id, interaction.guildId, interaction.user.id],
        );
        const row = result.rows[0];
        if (interaction.commandName === "balance") {
          if (!modules.economy?.enabled) throw new Error("Economy is currently disabled.");
          await interaction.editReply({ content: `Your balance is **${row.points}** points.` });
        } else {
          if (!modules.leveling?.enabled) throw new Error("Leveling is currently disabled.");
          const level = Math.floor(Math.sqrt(Number(row.xp) / 50));
          await interaction.editReply({ content: `You are level **${level}** with **${row.xp} XP**.` });
        }
      }
    }
  } catch (error) {
    logSafely(bot.id, "error", `/${interaction.commandName}: ${error.message}`);
    const response = { content: error.message.slice(0, 1800), ephemeral: true };
    if (interaction.deferred || interaction.replied) await interaction.followUp(response);
    else await interaction.reply(response);
  }
}

async function executeAutomations(member, message, bot, trigger) {
  for (const rule of bot.config.automations || []) {
    if (rule.trigger !== trigger) continue;
    if (trigger === "message_contains" && !message.content.toLowerCase().includes(rule.match.toLowerCase())) continue;
    try {
      if (rule.action === "send_message") {
        const channel = member?.guild.channels.cache.get(rule.channelId) || message?.channel;
        if (!channel) continue;
        await channel.send({
          content: String(rule.message).replaceAll("{user}", `<@${member?.id || message.author.id}>`),
          allowedMentions: { users: [member?.id || message.author.id] },
        });
      } else if (rule.action === "add_role" && member) {
        await member.roles.add(rule.roleId);
      }
    } catch (error) {
      logSafely(bot.id, "error", `Automation failed: ${error.message}`);
    }
  }
}

async function applyReactionRole(reaction, user, bot, operation) {
  try {
    if (user.bot) return;
    if (reaction.partial) await reaction.fetch();
    const roles = bot.config.modules?.reactionRoles?.items || [];
    const match = roles.find(item => item.messageId === reaction.message.id
      && item.emoji === (reaction.emoji.id || reaction.emoji.name));
    if (!match || !reaction.message.guild) return;
    const member = await reaction.message.guild.members.fetch(user.id);
    if (operation === "add") await member.roles.add(match.roleId);
    else await member.roles.remove(match.roleId);
  } catch (error) {
    logSafely(bot.id, "error", `Reaction role ${operation} failed: ${error.message}`);
  }
}

async function finishGiveaway(row) {
  const client = activeClients.get(row.bot_id);
  if (!client) return;
  try {
    const channel = await client.channels.fetch(row.channel_id);
    const message = await channel.messages.fetch(row.message_id);
    const reaction = message.reactions.cache.get("🎉")
      || message.reactions.cache.find(item => item.emoji.name === "🎉");
    const users = reaction ? await reaction.users.fetch() : null;
    const entrants = users ? [...users.values()].filter(user => !user.bot) : [];
    const winner = entrants.length ? entrants[randomInt(entrants.length)] : null;
    await channel.send(winner
      ? `🎉 Congratulations <@${winner.id}>! You won **${row.prize}**.`
      : `The giveaway for **${row.prize}** ended with no eligible entries.`);
    await pool.query("UPDATE bot_giveaways SET completed_at=NOW() WHERE id=$1", [row.id]);
    logSafely(row.bot_id, "info", `Giveaway ended: ${row.prize}${winner ? `; winner ${winner.tag}` : "; no entries"}`);
  } catch (error) {
    logSafely(row.bot_id, "error", `Could not finish giveaway: ${error.message}`);
  }
}

async function pollGiveaways() {
  const result = await pool.query(
    "SELECT * FROM bot_giveaways WHERE completed_at IS NULL AND ends_at <= NOW() ORDER BY ends_at LIMIT 50",
  );
  await Promise.all(result.rows.map(finishGiveaway));
}

async function startBot(bot) {
  await stopBot(bot.id);
  const token = decryptSecret(bot.token_ciphertext);
  const modules = bot.config.modules || {};
  const intents = [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages];
  if (modules.welcome?.enabled || modules.logging?.enabled
    || (bot.config.automations || []).some(rule => rule.trigger === "member_join")) {
    intents.push(GatewayIntentBits.GuildMembers);
  }
  if (modules.reactionRoles?.enabled) intents.push(GatewayIntentBits.GuildMessageReactions);
  if ((bot.config.automations || []).some(rule => rule.trigger === "message_contains")) {
    intents.push(GatewayIntentBits.MessageContent);
  }
  if (modules.giveaways?.enabled) intents.push(GatewayIntentBits.GuildMessageReactions);
  const client = new Client({
    intents,
    partials: [Partials.Channel, Partials.Message, Partials.Reaction, Partials.User],
  });
  activeClients.set(bot.id, client);
  client.once("ready", async () => {
    try {
      const actualId = client.application?.id || client.user.id;
      if (actualId !== bot.application_id) {
        client.destroy();
        activeClients.delete(bot.id);
        await pool.query("UPDATE bots SET enabled=FALSE WHERE id=$1", [bot.id])
          .catch(error => console.error("Could not disable bot after application mismatch:", error.message));
        logSafely(bot.id, "error", "The token belongs to a different Discord application ID.");
        return;
      }
      const commands = commandDefinitions(bot.config);
      if (bot.guild_id) {
        const guild = await client.guilds.fetch(bot.guild_id);
        await guild.commands.set(commands);
      } else {
        await client.application.commands.set(commands);
      }
      logSafely(bot.id, "info", `Online as ${client.user.tag}; registered ${commands.length} slash commands.`);
    } catch (error) {
      logSafely(bot.id, "error", `Startup setup failed: ${error.message}`);
    }
  });
  client.on("interactionCreate", interaction => handleInteraction(interaction, bot).catch(error => {
    logSafely(bot.id, "error", `Interaction failed: ${error.message}`);
  }));
  client.on("guildMemberAdd", async member => {
    try {
      const welcome = bot.config.modules?.welcome;
      if (welcome?.enabled && /^\d{17,20}$/.test(welcome.channelId || "")) {
        try {
          const channel = await member.guild.channels.fetch(welcome.channelId);
          await channel.send({
            content: String(welcome.message || "Welcome {user}!")
              .replaceAll("{user}", `<@${member.id}>`)
              .replaceAll("{server}", member.guild.name),
            allowedMentions: { users: [member.id] },
          });
        } catch (error) {
          logSafely(bot.id, "error", `Welcome message failed: ${error.message}`);
        }
      }
      await executeAutomations(member, null, bot, "member_join");
    } catch (error) {
      logSafely(bot.id, "error", `Member-join handler failed: ${error.message}`);
    }
  });
  client.on("messageDelete", message => {
    if (!bot.config.modules?.logging?.enabled) return;
    const channelId = bot.config.modules.logging.channelId;
    if (!/^\d{17,20}$/.test(channelId || "")) return;
    client.channels.fetch(channelId).then(channel => channel.send({
      content: `Message deleted in <#${message.channelId}> by ${message.author?.tag || "an unknown user"}.`,
      allowedMentions: { parse: [] },
    })).catch(error => logSafely(bot.id, "error", `Delete log failed: ${error.message}`));
  });
  client.on("guildMemberRemove", member => {
    if (!bot.config.modules?.logging?.enabled) return;
    const channelId = bot.config.modules.logging.channelId;
    if (!/^\d{17,20}$/.test(channelId || "")) return;
    client.channels.fetch(channelId).then(channel => channel.send({
      content: `${member.user.tag} left ${member.guild.name}.`,
      allowedMentions: { parse: [] },
    })).catch(error => logSafely(bot.id, "error", `Member leave log failed: ${error.message}`));
  });
  client.on("messageCreate", async message => {
    try {
      if (message.author.bot || !message.guildId) return;
      const modules = bot.config.modules || {};
      if (modules.leveling?.enabled) {
        await ensureCounter(bot.id, message.guildId, message.author.id);
        const result = await pool.query(
          `UPDATE bot_counters SET xp=xp+$4, last_xp_at=NOW()
           WHERE bot_id=$1 AND guild_id=$2 AND user_id=$3
             AND (last_xp_at IS NULL OR last_xp_at < NOW() - INTERVAL '60 seconds')
           RETURNING xp, xp-$4 AS previous_xp`,
          [bot.id, message.guildId, message.author.id, randomInt(15, 26)],
        );
        if (result.rowCount) {
          const newLevel = Math.floor(Math.sqrt(Number(result.rows[0].xp) / 50));
          const oldLevel = Math.floor(Math.sqrt(Number(result.rows[0].previous_xp) / 50));
          if (newLevel > oldLevel) {
            await message.channel.send(`✨ <@${message.author.id}> reached level ${newLevel}!`);
          }
        }
      }
      await executeAutomations(null, message, bot, "message_contains");
    } catch (error) {
      logSafely(bot.id, "error", `Message handler failed: ${error.message}`);
    }
  });
  client.on("messageReactionAdd", (reaction, user) => applyReactionRole(reaction, user, bot, "add"));
  client.on("messageReactionRemove", (reaction, user) => applyReactionRole(reaction, user, bot, "remove"));
  client.on("error", error => logSafely(bot.id, "error", `Discord client: ${error.message}`));
  await client.login(token);
  return client;
}

async function stopBot(botId) {
  const client = activeClients.get(botId);
  if (client) {
    client.destroy();
    activeClients.delete(botId);
  }
  return Boolean(client);
}

function getBotStatus(botId) {
  const client = activeClients.get(botId);
  return client?.isReady() ? "online" : client ? "connecting" : "offline";
}

setInterval(() => {
  pollGiveaways().catch(error => console.error("Giveaway poll failed:", error.message));
}, 30_000).unref();

module.exports = {
  commandDefinitions,
  getBotStatus,
  pollGiveaways,
  startBot,
  stopBot,
  writeLog,
};
