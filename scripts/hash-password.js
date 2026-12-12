const { promisify } = require("node:util");
const { scrypt: scryptCallback, randomBytes } = require("node:crypto");
const { StringDecoder } = require("node:string_decoder");

const scrypt = promisify(scryptCallback);

async function main() {
  if (!process.stdin.isTTY) {
    throw new Error("Run this command in an interactive terminal to enter the admin password securely.");
  }

  const password = await new Promise((resolve) => {
    process.stdout.write("Admin password: ");
    process.stdin.setRawMode(true);
    process.stdin.resume();
    const decoder = new StringDecoder("utf8");
    let value = "";
    process.stdin.on("data", function onData(chunk) {
      for (const char of decoder.write(chunk)) {
        if (char === "\u0003") {
          process.stdin.setRawMode(false);
          process.exit(130);
        }
        if (char === "\r" || char === "\n") {
          process.stdin.off("data", onData);
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdout.write("\n");
          resolve(value);
          break;
        } else if (char === "\u007f" || char === "\b") {
          value = Array.from(value).slice(0, -1).join("");
        } else if (char >= " ") {
          value += char;
        } else {
          continue;
        }
      }
    });
  });

  if (password.length < 14 || password.length > 1024) {
    throw new Error("Use an admin password between 14 and 1024 characters.");
  }
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  process.stdout.write(`ADMIN_PASSWORD_HASH=scrypt$${salt.toString("hex")}$${hash.toString("hex")}\n`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
