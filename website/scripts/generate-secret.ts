import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const envPath = ".env";
const secret = randomBytes(50).toString("base64url");

let env = existsSync(envPath)
    ? readFileSync(envPath, "utf8")
    : "";

if (/^AUTH_SECRET=/m.test(env)) {
    env = env.replace(/^AUTH_SECRET=.*$/m, `AUTH_SECRET=${secret}`);
} else {
    env += `${env.endsWith("\n") || env.length === 0 ? "" : "\n"}AUTH_SECRET=${secret}\n`;
}

writeFileSync(envPath, env);

console.log("AUTH_SECRET generated successfully.");