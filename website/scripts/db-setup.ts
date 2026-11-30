// Database setup & helper runner:
//   bun run db:setup   (or: bun run db setup) -> generate + db push + seed
//   bun run db ensure  -> validate .env vs schema provider & regenerate client if stale
//   bun run db push    -> prisma db push
//   bun run db seed    -> bun prisma/seed.ts
//   bun run db generate -> prisma generate
//   bun run db reset   -> force-reset tables + re-seed demo data
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const rawCmd = args[0] && !args[0].startsWith("-") ? args[0].toLowerCase() : "setup";
const allowLockFlag = args.includes("--allow-lock");
const flags = args.filter((a) => a.startsWith("-") && a !== "--allow-lock");

function run(cmd: string[], opts: { allowWindowsEngineLock?: boolean } = {}) {
  const [exe, ...cmdArgs] = cmd;
  const proc = spawnSync(exe, cmdArgs, {
    encoding: "utf8",
    env: process.env,
  });

  const out = proc.stdout ?? "";
  const err = proc.stderr ?? "";
  if (out) process.stdout.write(out);
  if (err) process.stderr.write(err);

  if (proc.status === 0) return { ok: true, locked: false };

  const combined = `${out}\n${err}`;
  const isWindowsLock =
    process.platform === "win32" &&
    combined.includes("EPERM") &&
    combined.includes("query_engine-windows.dll.node");

  if (opts.allowWindowsEngineLock && isWindowsLock && hasMatchingGeneratedClient()) {
    console.warn(
      "\n⚠️  Could not overwrite Prisma query engine (another Node/Bun process like `next dev` is using it)."
    );
    console.warn(
      "   Continuing with the existing generated Prisma Client. Run `bun run db:generate` after stopping `next dev` if you edited prisma/schema.prisma.\n"
    );
    return { ok: true, locked: true };
  }

  if (isWindowsLock) {
    console.error(
      "\n❌ Prisma query engine DLL is locked by a running dev server (`next dev`). Stop the dev server (Ctrl+C) and re-run this command."
    );
  }
  process.exit(proc.status ?? 1);
}

function stripSchemaComments(content: string): string {
  return content.replace(/("[^"]*")|\/\/.*$/gm, (_, str: string | undefined) => str ?? "");
}

function getSchemaProvider(schemaPath: string): string | null {
  if (!existsSync(schemaPath)) return null;
  const content = stripSchemaComments(readFileSync(schemaPath, "utf8"));
  const match = content.match(/datasource\s+\w+\s*\{[\s\S]*?provider\s*=\s*"([^"]+)"/);
  return match ? match[1] : null;
}

function hasMatchingGeneratedClient(): boolean {
  const root = process.cwd();
  const desiredProvider = getSchemaProvider(join(root, "prisma", "schema.prisma"));
  const generatedProvider = getSchemaProvider(
    join(root, "node_modules", ".prisma", "client", "schema.prisma")
  );
  return Boolean(desiredProvider && generatedProvider && desiredProvider === generatedProvider);
}

function normalizeSchema(content: string): string {
  return stripSchemaComments(content).replace(/\s+/g, "");
}

function isGeneratedClientCurrent(): boolean {
  const root = process.cwd();
  const desiredPath = join(root, "prisma", "schema.prisma");
  const generatedPath = join(root, "node_modules", ".prisma", "client", "schema.prisma");
  if (!existsSync(desiredPath) || !existsSync(generatedPath)) return false;
  return (
    normalizeSchema(readFileSync(desiredPath, "utf8")) ===
    normalizeSchema(readFileSync(generatedPath, "utf8"))
  );
}

function detectUrlProvider(url: string): string | null {
  if (url.startsWith("postgresql://") || url.startsWith("postgres://")) return "postgresql";
  if (url.startsWith("mysql://")) return "mysql";
  if (url.startsWith("file:")) return "sqlite";
  return null;
}

function ensureDatabaseUrl() {
  if (!process.env.DATABASE_URL) {
    console.error("❌ DATABASE_URL is not set.");
    console.error("   Copy .env.example to .env and configure your database connection string.");
    process.exit(1);
  }
  const desiredProvider = getSchemaProvider(join(process.cwd(), "prisma", "schema.prisma"));
  const urlProvider = detectUrlProvider(process.env.DATABASE_URL);
  if (desiredProvider && urlProvider && desiredProvider !== urlProvider) {
    console.error(
      `❌ Database mismatch: .env DATABASE_URL uses "${urlProvider}", but prisma/schema.prisma has provider = "${desiredProvider}".`
    );
    console.error("   Update .env or prisma/schema.prisma so both use the same database provider.");
    process.exit(1);
  }
}

function prismaCmd(...prismaArgs: string[]) {
  return [process.execPath, "x", "prisma", ...prismaArgs];
}

function main() {
  switch (rawCmd) {
    case "setup": {
      ensureDatabaseUrl();
      console.log("1/3 Generating Prisma Client...");
      run(prismaCmd("generate"), { allowWindowsEngineLock: true });

      console.log("\n2/3 Pushing Prisma schema to database...");
      run(prismaCmd("db", "push", "--skip-generate", ...flags));

      console.log("\n3/3 Seeding demo data...");
      run([process.execPath, "prisma/seed.ts"]);
      break;
    }
    case "ensure": {
      ensureDatabaseUrl();
      if (!isGeneratedClientCurrent()) {
        console.log("🔄 prisma/schema.prisma changed — regenerating Prisma Client...");
        run(prismaCmd("generate"), { allowWindowsEngineLock: allowLockFlag });
      }
      break;
    }
    case "generate": {
      run(prismaCmd("generate", ...flags), { allowWindowsEngineLock: allowLockFlag });
      break;
    }
    case "push": {
      ensureDatabaseUrl();
      run(prismaCmd("db", "push", ...flags));
      break;
    }
    case "seed": {
      ensureDatabaseUrl();
      run([process.execPath, "prisma/seed.ts"]);
      break;
    }
    case "reset": {
      ensureDatabaseUrl();
      console.log("1/3 Resetting database schema...");
      run(prismaCmd("db", "push", "--force-reset", "--skip-generate", ...flags));

      console.log("\n2/3 Ensuring Prisma Client...");
      run(prismaCmd("generate"), { allowWindowsEngineLock: true });

      console.log("\n3/3 Seeding demo data...");
      run([process.execPath, "prisma/seed.ts"]);
      break;
    }
    default: {
      console.error(`Unknown db command "${rawCmd}".`);
      console.error("Available commands: setup, ensure, push, seed, generate, reset");
      process.exit(1);
    }
  }
}

main();
