# SitePilot Discord Bot Studio

SitePilot is a Chrome Manifest V3 control panel and a Render-hosted Discord bot runtime. Build slash commands from visual action blocks, configure community systems, deploy bots, and inspect live runtime logs. The backend persists configuration in PostgreSQL and encrypts bot tokens with AES-256-GCM.

## What works

- **Bot management:** Create, update, deploy, stop, invite, and delete Discord bots. Tokens are encrypted before storage and are never returned by the API.
- **Visual command builder:** Create slash commands with reply, embed, role, moderation, and runtime-log blocks. Drag blocks into a command or click to add them; previews update while editing.
- **Moderation:** `/mod` supports permission-checked timeout, kick, and ban actions. Custom moderation blocks require Manage Server; role blocks require Manage Roles.
- **Welcome system:** Send a configured message when a member joins.
- **Tickets:** `/ticket` creates a private channel for the requester, bot, and optional support role; `/close` locks it for the requester, support team, or a channel manager while preserving history.
- **Giveaways:** `/giveaway` posts a timed entry, tracks reactions in PostgreSQL, and selects a random non-bot winner.
- **Reaction roles:** Add or remove a configured role when someone adds or removes a matching reaction.
- **Logging:** Send message-deletion and member-departure events to a configured channel.
- **Leveling and economy:** Award message XP, show `/level`, claim 100 daily points with `/daily`, check `/balance`, and transfer points with `/pay`.
- **Automations:** Respond to member joins or matched message text with a channel message; join rules can also assign a role.
- **Runtime controls:** Start and stop Discord clients, restore enabled bots after service restarts, and view persisted deployment and runtime logs.

Discord and Chrome permissions are deliberately scoped. No bot tokens are stored in the extension. The extension's backend session is held in Chrome session storage.

## Deploy the backend to Render

Render hosts the API and Discord clients in one always-on Node service and stores bot configuration, sessions, counters, giveaways, and logs in PostgreSQL. The Blueprint uses a paid Standard web service and Basic PostgreSQL; check Render's current pricing before deploying. Free web instances sleep and are not suitable for 24/7 bot hosting.

1. Push this repository to GitHub and create a **Blueprint** in Render from it. Render reads [`render.yaml`](./render.yaml) to create the service and database.
2. Before or during Blueprint setup, generate the two required values locally:

   ```sh
   npm install
   npm run secret:password-hash
   npm run secret:encryption
   ```

   `secret:password-hash` prompts for a workspace password (at least 14 characters) without echoing it and prints `ADMIN_PASSWORD_HASH=...`. Paste only the value after `=` into Render. `secret:encryption` prints a base64-encoded 32-byte key for `TOKEN_ENCRYPTION_KEY`.
3. Set `ADMIN_USERNAME`, `ADMIN_PASSWORD_HASH`, and `TOKEN_ENCRYPTION_KEY` in Render. Keep the encryption key in a secure backup: changing or losing it makes saved bot tokens undecryptable. Never commit these values.
4. Deploy the service and note its HTTPS URL, for example `https://sitepilot-discord-studio.onrender.com`.
5. To restrict API browser origins, set `CORS_EXTENSION_IDS` to the comma-separated Chrome extension IDs shown at `chrome://extensions`. When unset, the API accepts Chrome extension origins but still requires authenticated sessions.

The service requires Node.js 22 and PostgreSQL. For local API development, create a database, copy [`.env.example`](./.env.example) to `.env`, set the local values there, and run `npm start`. Node loads `.env` on startup; `.env` is ignored by Git. The extension accepts `http://localhost` only for local development.

## Set up the Chrome extension and Discord bot

1. Download and extract the repository ZIP, or clone the repo. For a smaller extension-only ZIP, run `npm run package:extension`; the result is `dist/sitepilot.zip`.
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the extracted folder containing `manifest.json` (for the extension ZIP, extract it first). Chrome cannot load a ZIP file directly.
3. Click the SitePilot toolbar icon. Enter the Render HTTPS URL, the workspace username, and the password you set in Render. Approve the requested connection permission for that backend.
4. In the [Discord Developer Portal](https://discord.com/developers/applications), create an application, add a bot, and copy its Application ID and bot token into SitePilot's **Create bot** form. The token is sent to your backend over HTTPS, encrypted there, and not displayed again.
5. Add the bot to your server with SitePilot's **Invite bot** link. It requests only the permissions inferred from the configured features; review Discord's authorization page before approving.
6. Configure commands and systems, save them, then choose **Deploy changes**. Use **Runtime logs** to confirm the Discord login and slash-command registration.

Enable the **Server Members Intent** in the Discord Developer Portal for welcome messages, member departure logging, or member-join automations. Enable **Message Content Intent** for message-match automations. SitePilot requests these privileged gateway intents only when the corresponding features need them. Leveling observes message events but does not inspect message text.

When using test-server IDs, slash commands are registered to that server for quick updates. Without a test-server ID, commands are registered globally and Discord may take time to propagate changes.

## Security and operations

- Set a unique, long workspace password. Sign-in is rate-limited; sessions expire after seven days and are stored as hashes in PostgreSQL.
- Bot tokens are encrypted at rest using AES-256-GCM and the `TOKEN_ENCRYPTION_KEY` environment secret. Do not rotate that key without a token migration plan.
- API requests use bearer sessions, strict input validation, bounded JSON payloads, and owner-scoped bot records. CORS is not used as authentication.
- Do not enable horizontal scaling for the single-process bot runtime: each service instance would start another connection for every enabled bot.
- Render restarts interrupt live Discord sessions briefly; enabled bots reconnect on startup. Keep the service on an always-on plan for continuous runtime.
- The runtime uses Discord's APIs and rate limits. Configure appropriate Discord permissions and intents; server owners remain responsible for their bots' behavior.

## Development

```sh
npm ci
npm test
for file in *.js scripts/*.js; do node --check "$file"; done
python3 package-extension.py
```

The extension-only package includes the Manifest V3 files and assets. The repository root also contains the backend and Render deployment files.
