// Provision & synchronize the OAuth 2.0 Client for the MCP AI Server,
// enable MCP in Website settings, and ensure default Gemini AI config exists.
// Run inside web-service container or locally:
//   bun scripts/setup-oauth.ts
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ALL_MCP_SCOPES, encryptSecret } from "../src/lib/mcp-oauth";

const db = new PrismaClient();

async function main() {
  const clientId = (process.env.MCP_OAUTH_CLIENT_ID || "hr-mcp-production").trim();
  const clientSecret = (process.env.MCP_OAUTH_CLIENT_SECRET || "").trim();
  const geminiApiKey = (process.env.GEMINI_API_KEY || "").trim();

  if (!clientSecret) {
    console.error("❌ MCP_OAUTH_CLIENT_SECRET is required to provision OAuth client.");
    process.exit(1);
  }

  // 1. Upsert OAuth 2.0 Client Credentials record
  const secretHash = await bcrypt.hash(clientSecret, 12);
  const scopes = ALL_MCP_SCOPES.join(" ");

  await db.oAuthClient.upsert({
    where: { clientId },
    update: {
      name: "HRMS MCP AI Server",
      description: "Automated OAuth 2.0 client for MCP AI Assistant",
      secretHash,
      scopes,
      isActive: true,
    },
    create: {
      clientId,
      name: "HRMS MCP AI Server",
      description: "Automated OAuth 2.0 client for MCP AI Assistant",
      secretHash,
      scopes,
      isActive: true,
    },
  });
  console.log(`✔ Provisioned OAuth 2.0 client: ${clientId} (${ALL_MCP_SCOPES.length} scopes, active)`);

  // 2. Enable MCP AI integration in Website settings
  await db.setting.upsert({
    where: { key: "mcpEnabled" },
    update: { value: "true" },
    create: { key: "mcpEnabled", value: "true" },
  });
  console.log("✔ Enabled Website MCP AI integration (mcpEnabled=true)");

  // 3. Ensure default AI Provider Config (Gemini default) exists; seed encrypted key if provided
  const existingAi = await db.aiProviderConfig.findUnique({ where: { id: "default" } });
  if (!existingAi) {
    await db.aiProviderConfig.create({
      data: {
        id: "default",
        mode: "online",
        provider: "gemini",
        llmModel: "gemini-3.5-flash-lite",
        embeddingModel: "gemini-embedding-2",
        encryptedApiKey: geminiApiKey ? encryptSecret(geminiApiKey) : null,
        webSearchEnabled: true,
        webSearchMode: "provider_native",
        maxSearchesPerTurn: 4,
        defaultWeatherCity: "Yangon, Myanmar",
        assistantName: "HRMS Assistant",
        themePreset: "claude-warm",
      },
    });
    console.log("✔ Created default Gemini AI provider config (gemini-3.5-flash-lite)");
  } else if (geminiApiKey && !existingAi.encryptedApiKey && existingAi.provider === "gemini") {
    await db.aiProviderConfig.update({
      where: { id: "default" },
      data: { encryptedApiKey: encryptSecret(geminiApiKey) },
    });
    console.log("✔ Synced GEMINI_API_KEY into AiProviderConfig");
  }
}

main()
  .catch((err) => {
    console.error("❌ OAuth setup failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await db.$disconnect();
  });
