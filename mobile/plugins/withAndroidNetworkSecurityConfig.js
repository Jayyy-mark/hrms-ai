const fs = require("fs");
const path = require("path");
const {
  withAndroidManifest,
  withDangerousMod,
} = require("expo/config-plugins");

const CA_SOURCE_REL = path.join("certs", "mkcert-root-ca.pem");
const CA_RAW_NAME = "mkcert_root_ca";

/**
 * Expo Config Plugin:
 * Configures Android Network Security Config so native Android builds (APK/AAB/Dev Client)
 * trust:
 *  - System root CAs
 *  - User-installed CAs
 *  - The bundled local mkcert development root CA (certs/mkcert-root-ca.pem)
 *  - Cleartext HTTP traffic for local LAN development servers
 */
function withAndroidNetworkSecurityConfig(config) {
  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    if (app) {
      app.$["android:networkSecurityConfig"] = "@xml/network_security_config";
      app.$["android:usesCleartextTraffic"] = "true";
    }
    return cfg;
  });

  config = withDangerousMod(config, [
    "android",
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const resDir = path.join(
        cfg.modRequest.platformProjectRoot,
        "app",
        "src",
        "main",
        "res"
      );
      const xmlDir = path.join(resDir, "xml");
      const rawDir = path.join(resDir, "raw");

      fs.mkdirSync(xmlDir, { recursive: true });

      const caSourcePath = path.join(projectRoot, CA_SOURCE_REL);
      const hasBundledCa = fs.existsSync(caSourcePath);

      if (hasBundledCa) {
        fs.mkdirSync(rawDir, { recursive: true });
        fs.copyFileSync(
          caSourcePath,
          path.join(rawDir, `${CA_RAW_NAME}.pem`)
        );
      }

      const rawAnchorLine = hasBundledCa
        ? `      <certificates src="@raw/${CA_RAW_NAME}" />\n`
        : "";

      const networkSecurityConfigXml = `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true">
    <trust-anchors>
      <certificates src="system" />
      <certificates src="user" />
${rawAnchorLine}    </trust-anchors>
  </base-config>
</network-security-config>
`;

      fs.writeFileSync(
        path.join(xmlDir, "network_security_config.xml"),
        networkSecurityConfigXml,
        "utf8"
      );

      return cfg;
    },
  ]);

  return config;
}

module.exports = withAndroidNetworkSecurityConfig;
