// Automated Security, RBAC, Scoping, Upload & Payroll Verification Suite
// Run with: bun test tests/security-rbac.test.ts
import { describe, expect, test } from "bun:test";
import { createSessionToken, verifySessionToken } from "../src/lib/jwt";
import {
  createMcpAccessToken,
  verifyMcpAccessToken,
  createDelegatedUserAssertion,
  verifyDelegatedUserAssertion,
  encryptSecret,
  decryptSecret,
} from "../src/lib/mcp-oauth";
import { detectSafeFileSignature } from "../src/lib/storage";
import {
  canCreateModule,
  canViewModule,
  emptyMatrix,
  fullModulePermissions,
  viewOnlyModulePermissions,
} from "../src/lib/permissions";
import { employeeScopeWhere, companyEntityScopeWhere, type CompanyScope } from "../src/lib/guard";
import { overtimePayFor, taxFor, netPayFor } from "../src/app/api/payroll/calc";

describe("OWASP JWT & Session Boundary Hardening", () => {
  test("creates and verifies valid user session JWT with jti and sessionVersion", async () => {
    const token = await createSessionToken({
      userId: "user_1",
      email: "admin@hrms.local",
      name: "Admin",
      role: "ADMIN",
      sessionVersion: 3,
    });
    const verified = await verifySessionToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.userId).toBe("user_1");
    expect(verified?.role).toBe("ADMIN");
    expect(verified?.sessionVersion).toBe(3);
    expect(typeof verified?.jti).toBe("string");
  });

  test("strictly rejects MCP OAuth token when passed as browser user session JWT", async () => {
    const { accessToken } = await createMcpAccessToken({
      clientId: "hr-mcp-production",
      scopes: ["employees:read"],
    });
    expect(await verifySessionToken(accessToken)).toBeNull();
    const mcpVerified = await verifyMcpAccessToken(accessToken);
    expect(mcpVerified?.clientId).toBe("hr-mcp-production");
    expect(mcpVerified?.scopes).toContain("employees:read");
  });

  test("delegated user assertion allows only SUPER_ADMIN and ADMIN", async () => {
    const okToken = await createDelegatedUserAssertion({
      userId: "u_admin",
      email: "admin@hrms.local",
      name: "Admin",
      role: "ADMIN",
      companyId: "comp_a",
      selectedCompanyId: "comp_a",
    });
    const verified = await verifyDelegatedUserAssertion(okToken);
    expect(verified?.role).toBe("ADMIN");

    await expect(
      createDelegatedUserAssertion({
        userId: "u_emp",
        email: "emp@hrms.local",
        name: "Staff",
        role: "EMPLOYEE",
        companyId: "comp_a",
        selectedCompanyId: "comp_a",
      })
    ).rejects.toThrow();
  });

  test("AES-256-GCM secret encryption round-trips cleanly", () => {
    const plain = "sk-test-secret-api-key-123456";
    const cipher = encryptSecret(plain);
    expect(cipher).not.toContain(plain);
    expect(decryptSecret(cipher)).toBe(plain);
  });
});

describe("OWASP File Upload Magic-Byte Validation", () => {
  test("rejects SVG/HTML payloads disguised as text or images (Stored XSS defense)", () => {
    const svgBuf = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>');
    expect(detectSafeFileSignature(svgBuf, "png").valid).toBe(false);
    expect(detectSafeFileSignature(svgBuf, "txt").valid).toBe(false);
    expect(detectSafeFileSignature(Buffer.from("<html><script>alert(1)</script></html>"), "csv").valid).toBe(false);
  });

  test("accepts genuine PNG and PDF magic bytes", () => {
    const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(detectSafeFileSignature(pngHeader, "png")).toEqual({ valid: true, detectedMime: "image/png" });

    const pdfHeader = Buffer.from("%PDF-1.7\n1 0 obj");
    expect(detectSafeFileSignature(pdfHeader, "pdf")).toEqual({ valid: true, detectedMime: "application/pdf" });
  });
});

describe("Dynamic RBAC & 3-Tier Hierarchical Scoping", () => {
  test("supports custom role permissions and per-user overrides", () => {
    const customRoleMatrix = { ...emptyMatrix(), payroll: fullModulePermissions() };
    expect(canViewModule("PAYROLL_OFFICER", "payroll", null, customRoleMatrix)).toBe(true);
    expect(canCreateModule("PAYROLL_OFFICER", "payroll", null, customRoleMatrix)).toBe(true);
    expect(canViewModule("PAYROLL_OFFICER", "employees", null, customRoleMatrix)).toBe(false);

    // Per-user override revoking payroll create
    const userOverride = { payroll: viewOnlyModulePermissions() };
    expect(canViewModule("PAYROLL_OFFICER", "payroll", userOverride, customRoleMatrix)).toBe(true);
    expect(canCreateModule("PAYROLL_OFFICER", "payroll", userOverride, customRoleMatrix)).toBe(false);
  });

  test("enforces fail-closed scope for unlinked non-superadmins", () => {
    const deniedScope: CompanyScope = {
      companyId: null,
      companyIds: [],
      departmentId: null,
      employeeId: null,
      tier: "COMPANY",
      isSuperAdmin: false,
      isGroupWide: false,
      denied: true,
    };
    expect(employeeScopeWhere(deniedScope)).toEqual({ id: "__scope_denied__" });
    expect(companyEntityScopeWhere(deniedScope)).toEqual({ id: "__scope_denied__" });
  });

  test("enforces department-only scope for normal staff tier", () => {
    const deptScope: CompanyScope = {
      companyId: "comp_1",
      companyIds: ["comp_1"],
      departmentId: "dept_eng",
      employeeId: "emp_9",
      tier: "DEPARTMENT",
      isSuperAdmin: false,
      isGroupWide: false,
      denied: false,
    };
    expect(employeeScopeWhere(deptScope)).toEqual({ departmentId: "dept_eng" });
  });

  test("enforces child-company isolation (excludes parent) vs parent subtree", () => {
    const childOnly: CompanyScope = {
      companyId: "child_mtl",
      companyIds: ["child_mtl"],
      departmentId: null,
      employeeId: null,
      tier: "SUPER_ADMIN",
      isSuperAdmin: true,
      isGroupWide: false,
      denied: false,
    };
    expect(employeeScopeWhere(childOnly)).toEqual({
      department: { companyId: { in: ["child_mtl"] } },
    });
  });
});

describe("Payroll Exact Integer MMK Arithmetic", () => {
  test("computes integer overtime, 2% tax, and net pay with zero floating-point drift", () => {
    const base = 1_760_000; // 10,000 MMK/hr
    const ot = overtimePayFor(base, 5);
    expect(ot).toBe(50_000);
    const tax = taxFor(base, 100_000, 0, 0);
    expect(tax).toBe(37_200);
    expect(netPayFor(base, 100_000, 0, ot, 0, tax)).toBe(1_872_800);
  });
});
