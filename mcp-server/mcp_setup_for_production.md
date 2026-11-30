# Production MCP Server Setup for the HR Management System

> **Status:** Production-oriented reference architecture  
> **Scope:** A separate Python MCP server that exposes a deliberately limited set of HR operations through the existing Next.js REST API.  
> **Primary integration:** OAuth 2.0 client credentials over HTTPS, using a dedicated machine identity.  
> **Important:** The shared ChatGPT conversation URL could not be read without signing in. This document uses the design decisions available from the prior MCP discussion and the requirements supplied alongside the link. Validate deployment-specific values before release.

---

## Architecture summary

* **HR Web:** Next.js + existing HttpOnly session-cookie JWT (`hrms_session`), issued and verified by Next.js. Used by browser users only, never by the MCP server.
* **MCP Server:** Separate Python service.
* **MCP → HR API:** OAuth 2.0 Client Credentials over HTTPS.
* **Authorization:** Scopes + RBAC + department-level/object-level permissions.
* **Audit:** Next.js-side audit logging.

---

## 1. Goals and non-goals

### Goals

- Keep the existing Next.js HR application as the system of record.
- Keep existing browser authentication unchanged: the Next.js HttpOnly-cookie session JWT remains for normal web users.
- Run the MCP server as a separate Python service.
- Authenticate MCP-to-HR API calls using OAuth 2.0 client credentials over HTTPS.
- Give the MCP service a dedicated, restricted machine identity rather than a human administrator account.
- Enforce scopes, HR role/department permissions, object-level authorization, validation, audit logging, and rate limits in the Next.js API.
- Expose only approved HR workflows as MCP tools.
- Make token handling, errors, lifecycle management, tests, and deployment suitable for production.

### Non-goals

- Do not bypass the Next.js API and connect MCP tools directly to the HR database.
- Do not reuse browser cookies or a user's browser JWT as the MCP server's machine credential.
- Do not expose unrestricted database query, shell, filesystem, or arbitrary HTTP tools.
- Do not move business authorization exclusively into MCP tool descriptions or prompts. The API must enforce it.

---

## 2. Recommended architecture

```text
                 Human user / AI client
                          |
                          | MCP connection
                          | (authenticate MCP client separately)
                          v
                 +-------------------+
                 |   Python MCP      |
                 |      Server       |
                 |                   |
                 | - MCP tools       |
                 | - Input schemas   |
                 | - OAuth client    |
                 | - Audit context   |
                 +---------+---------+
                           |
                           | HTTPS + OAuth access token
                           | Authorization: Bearer <access_token>
                           v
                 +-------------------+
                 | Next.js REST API   |
                 |                   |
                 | - OAuth validation|
                 | - Scope checks    |
                 | - Service identity|
                 | - HR RBAC / ABAC  |
                 | - Object checks   |
                 | - Validation      |
                 | - Audit trail     |
                 | - Rate limiting   |
                 +---------+---------+
                           |
                           v
                 +-------------------+
                 | HR database       |
                 | Next.js services   |
                 +-------------------+
```

### Trust boundaries

There are at least two independent authentication boundaries:

1. **MCP client → MCP server:** Authenticate and authorize the person or client connecting to the MCP server. The exact mechanism depends on the MCP transport and hosting environment.
2. **MCP server → Next.js HR API:** The MCP server authenticates as a machine client using its own OAuth client credentials.

Do not confuse these identities. A valid machine token proves that the MCP service is allowed to call certain API scopes; it does not automatically prove that the human using an AI client is allowed to see every HR record.

For user-specific actions, preserve the end-user identity and authorization context using a deliberate delegated-authorization design. Do not simply trust a `user_id`, `employee_id`, department name, or role supplied by the model or MCP client.

---

## 3. Authentication and authorization model

### 3.1 Preserve existing browser authentication

The HR web app is a Next.js application. Browser users authenticate with a signed session JWT stored in the HttpOnly cookie `hrms_session`. Edge middleware verifies it for routing, and server routes verify it again before accessing data. Keep this flow unchanged. Do not replace it merely to support MCP.

Browser sessions and MCP machine-to-machine authentication have different clients, trust assumptions, and lifecycle requirements.

Current session helper (unchanged):

```typescript
// Edge-safe JWT helpers (used by middleware AND server routes).
import { SignJWT, jwtVerify } from "jose";

const secret = new TextEncoder().encode(
  process.env.AUTH_SECRET ?? "hrms-dev-secret-change-in-production"
);

export const SESSION_COOKIE = "hrms_session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // 7 days

export type SessionPayload = {
  userId: string;
  email: string;
  name: string;
  role: string;
  employeeId?: string;
};

export async function createSessionToken(payload: SessionPayload): Promise<string> {
  return await new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secret);
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secret);
    return {
      userId: String(payload.userId),
      email: String(payload.email),
      name: String(payload.name),
      role: String(payload.role),
      employeeId: payload.employeeId ? String(payload.employeeId) : undefined,
    };
  } catch {
    return null;
  }
}
```

Boundaries between browser and MCP authentication:

- The session JWT is for browsers only. The MCP server never sends it, and the API never accepts it as a machine credential.
- The session signing secret (`AUTH_SECRET`) must be separate from any key used to issue or validate MCP OAuth access tokens.
- Session tokens and MCP access tokens must be distinguishable and mutually rejected (for example, different `iss`/`aud` values).
- The session cookie should be set with `HttpOnly`, `Secure` (in production), `SameSite=Lax` or `Strict`, `Path=/`, and a `Max-Age` matching the JWT lifetime.
- Middleware is a routing convenience, not the security boundary. Every route handler and data-access path must re-check the session and role.

Hardening recommendations for the helper above (not applied to the code shown):

- **Fallback secret:** the default `AUTH_SECRET` value is public in source. Production should fail to start if `AUTH_SECRET` is missing or weak.
- **Issuer/audience:** the current token carries no `iss`/`aud` and verification does not check them, so any token signed with this secret is accepted.
- **Algorithm:** pass `algorithms: ["HS256"]` to `jwtVerify` to pin the algorithm.
- **Payload validation:** `String(undefined)` yields `"undefined"`, so a token missing `role` would produce a session with the role `"undefined"`. Validate claim types instead of coercing them.
- **Stale role:** the role is baked into a 7-day token, so a demoted or terminated user keeps access until expiry. Re-read the role from the database on sensitive routes, or add a revocable `sessionVersion` claim.
- **Middleware bypass:** a 2025 vulnerability (CVE-2025-29927) allowed unpatched Next.js versions to bypass middleware checks. Keep Next.js patched and verify the session in each handler.
- **CSRF:** `SameSite=Lax` helps, but also check the `Origin` header on state-changing routes.

### 3.2 Create a dedicated OAuth machine client

Register a separate OAuth client for the MCP service. It should have:

- A unique service identity, such as `hr-mcp-production`.
- A secret stored in a secret manager or protected deployment secret.
- Only the scopes needed by the enabled MCP tools.
- No interactive login permissions.
- No superuser or unrestricted HR administrator privileges.
- A documented owner, purpose, environment, and rotation procedure.

Use separate clients and secrets for development, staging, and production.

### 3.3 Use least-privilege scopes

Example scope names (adapt them to the API's actual permission model):

| Scope | Intended capability |
|---|---|
| `employees:read` | Read approved employee fields |
| `employees:write` | Create or update permitted employee data |
| `departments:read` | Read department information |
| `attendance:read` | Read authorized attendance records |
| `leave:read` | Read leave requests |
| `leave:write` | Submit or update permitted leave requests |
| `payroll:read` | Read explicitly approved payroll data |

Avoid broad scopes such as `hr:admin`, `all`, or `database:*` unless a narrowly controlled operational requirement truly demands them.

A scope is not a replacement for authorization. Next.js must still check:

- Whether the service identity is active.
- Whether the token has the required scope.
- Whether the requested action is allowed for that service identity.
- Whether the target employee/record belongs to an allowed department or organizational boundary.
- Whether sensitive fields may be returned to this caller.
- Whether the requested state transition is valid.

### 3.4 Enforce authorization in Next.js

The Next.js API is the final policy enforcement point. MCP-side checks improve usability and reduce unnecessary calls, but they are not security boundaries.

For every request:

1. Validate the access token (signature or introspection, issuer, audience, expiry, and other required claims).
2. Resolve the authenticated machine identity.
3. Check required scopes.
4. Apply service-level permissions.
5. Apply object-level and department-level permissions.
6. Validate input and business rules.
7. Record the action in the audit trail.

Never rely on a model-generated explanation such as “the user is an HR manager” as proof of authorization.

---

## 4. OAuth token lifecycle

### 4.1 Client-credentials flow: the selected MCP service flow

The chosen MCP-to-Next.js design uses OAuth 2.0 client credentials. In this grant, the MCP server obtains an access token using its client ID and secret.

Typical lifecycle:

1. MCP server starts and initializes its reusable async HTTP client.
2. Before an API request, it checks whether a cached access token is still valid.
3. If no valid token exists, it requests a new access token from the Next.js OAuth token endpoint over HTTPS.
4. It caches the token in process memory until shortly before expiry.
5. Concurrent requests share one token-acquisition operation.
6. When the token expires or is rejected as invalid, the client obtains a new access token and retries at most once when the request is safe to retry.
7. On shutdown, it closes the HTTP client.

**Important grant distinction:** Client credentials normally does not issue a refresh token. The MCP server obtains another access token by authenticating again with its client credentials. Therefore, do not implement refresh-token rotation as though this service flow necessarily has refresh tokens.

Recommended controls:

- Use short-lived access tokens appropriate to the operational environment.
- Cache tokens in memory, not in source code, logs, URLs, or a shared cache without a specific need.
- Apply an expiry safety buffer to account for clock skew and request latency.
- Use an `asyncio.Lock` or equivalent single-flight mechanism so simultaneous requests do not all request new tokens.
- Reuse one `httpx.AsyncClient` (or equivalent async HTTP client) rather than creating a new client for every tool call.
- Set connect, read, write, and pool timeouts.
- Verify TLS certificates. Never disable TLS verification in production.
- Do not log access tokens, client secrets, authorization headers, or token endpoint response bodies containing credentials.
- Do not retry non-idempotent writes blindly after network timeouts. Use idempotency keys or a read-after-timeout reconciliation strategy where appropriate.

### 4.2 OAuth client responsibilities

The OAuth client should have a small, explicit interface. A suitable conceptual API is:

```python
class OAuthClient:
    async def get_access_token(self) -> str:
        """Return a valid cached token or acquire a new one."""

    async def request_access_token(self) -> Token:
        """Request a token from the Next.js OAuth endpoint."""

    def is_token_expired(self) -> bool:
        """Check expiry using the stored expiry time and safety buffer."""

    async def invalidate_token(self) -> None:
        """Invalidate the in-memory token after a confirmed auth failure."""

    async def close(self) -> None:
        """Close the reusable HTTP client."""

    async def __aenter__(self):
        """Initialize resources for the async lifecycle."""

    async def __aexit__(self, exc_type, exc, traceback):
        """Release resources at shutdown."""
```

This is an interface sketch, not a requirement to use this exact class name. Keep token acquisition, expiry calculation, HTTP transport, and application business logic separated.

Implementation notes:

- `get_access_token()` should return a token that remains valid for the expected request duration, not merely one that has not yet reached its exact expiry timestamp.
- `request_access_token()` should parse and validate the token response and calculate a monotonic expiry deadline where practical.
- `is_token_expired()` can be synchronous because it only checks local state.
- `invalidate_token()` should invalidate only the cached token associated with the failed request; avoid allowing an old concurrent failure to erase a newer token.
- `close()` must be safe to call once during normal shutdown.
- Context-manager methods should manage the HTTP client's lifecycle, not hide unrelated application setup.

### 4.3 Refresh-token rotation: use only if a delegated flow issues refresh tokens

If a separate user-delegated OAuth flow is introduced and it issues refresh tokens, use refresh-token rotation where supported.

Rotation logic:

1. Client presents refresh token `R1`.
2. Authorization server issues a new access token and refresh token `R2`.
3. The server marks `R1` as used and invalid.
4. The next refresh uses `R2`, producing `R3`; `R2` is marked used.
5. The process continues with one active refresh token in the token family.

The authorization server should retain token-family lineage and used-token state. If a previously used refresh token is presented again, treat it as possible token theft or replay:

- Revoke the entire refresh-token family.
- Invalidate any active descendant refresh tokens.
- Record a security event with the token family and client/session metadata, without logging the raw token.
- Require a new authorization/login flow.
- Notify or alert according to the organization's incident policy.

**Race-condition caveat:** legitimate concurrent refresh requests can look like token reuse. Serialize refresh operations on the client and use an authorization-server design that handles concurrency deliberately. Do not weaken reuse detection by silently accepting old refresh tokens for a long grace period without a documented threat analysis.

**Limitation:** if an attacker uses a stolen refresh token before the legitimate client does, the attacker may obtain the next token. When the legitimate client later reuses the old token, the family-revocation alarm can detect the replay and revoke the family, but it cannot guarantee that no temporary access occurred.

### 4.4 Revocation and emergency disablement

A token should not remain usable solely because its expiry time has not arrived.

Define revocation and containment procedures for:

- User logout in delegated/user sessions.
- Password changes or MFA/security-setting changes where policy requires session invalidation.
- Refresh-token reuse detection.
- Employee or service-account disablement.
- “Sign out of all devices” or removal of an application's authorization.
- Lost or compromised devices.
- Suspected MCP server compromise.
- Client-secret exposure or suspected credential theft.

For the **MCP client-credentials service identity**, implement the equivalent operational kill switch:

- Disable the OAuth client/service principal or revoke its grant.
- Rotate the client secret immediately if compromise is suspected.
- Revoke active tokens where the authorization server supports revocation or introspection-based invalidation.
- If access tokens are self-contained JWTs validated only by signature, understand that they may remain valid until expiry unless the API also checks a revocation mechanism, client status, token version, or denylist.
- Keep access-token lifetimes short enough to bound residual exposure.
- Alert on unusual token issuance, scope use, source addresses, and request volume.

Do not claim immediate revocation if the API only validates a self-contained JWT offline and has no revocation/status check.

---

## 5. MCP tool design for HR

Expose business capabilities, not raw infrastructure.

Good examples:

- `search_employees`
- `get_employee_profile`
- `list_departments`
- `get_employee_leave_balance`
- `submit_leave_request`
- `get_leave_request_status`

Avoid tools such as:

- `execute_sql`
- `run_shell_command`
- `make_any_http_request`
- `get_all_employee_data`
- `update_any_database_record`

### Tool design rules

- Give each tool one clear business purpose.
- Use strict input schemas with length, type, enum, and range constraints.
- Validate identifiers and filter values before calling the API.
- Set pagination limits and maximum result sizes.
- Return only fields needed for the requested task.
- Redact or omit sensitive fields by default (for example, national ID numbers, bank details, salary, medical information, and private contact information).
- Require explicit confirmation for consequential write actions where the MCP client supports confirmation.
- Make write operations auditable and idempotent where possible.
- Return concise, structured results; do not expose stack traces or internal implementation details.
- Do not let model-supplied text determine authorization.

### Read versus write tools

Read tools should use the minimum read scope and return the minimum necessary fields.

Write tools should:

1. Validate the request schema.
2. Verify scope and authorization in Next.js.
3. Validate business rules in Next.js.
4. Require confirmation for high-impact actions when appropriate.
5. Use idempotency protection for retryable operations.
6. Record actor, service identity, target, action, timestamp, outcome, and correlation ID.
7. Return a safe result without leaking internal data.

Payroll, disciplinary records, identity documents, and other highly sensitive HR data should have separate scopes and stricter authorization. Do not expose them merely because a general employee-profile endpoint contains those fields.

---

## 6. API client and error-handling policy

Create a dedicated HR API client used by MCP tools. It should centralize:

- Base URL and HTTPS configuration.
- OAuth bearer-token injection.
- Timeouts.
- Correlation/request IDs.
- Safe retry policy.
- Response parsing.
- Error normalization.
- Connection-pool lifecycle.

Suggested error categories:

| Condition | MCP/API behavior |
|---|---|
| Invalid input | Return a clear validation error; do not call the API |
| Missing authentication | Return an authentication error; do not disclose credentials |
| Insufficient scope/permission | Return an authorization error without revealing protected record existence |
| Not found | Return a safe not-found result |
| Rate limit | Return a rate-limit response and retry guidance if available |
| Upstream timeout | Return a temporary service error; do not claim the write failed if its outcome is unknown |
| Upstream 5xx | Return a sanitized temporary error and log diagnostic context |
| Invalid/expired token | Invalidate cached token, reacquire once, then fail safely if still rejected |

Never swallow exceptions silently. Never return a successful-looking empty result when the upstream request failed.

For writes, a timeout does not prove the server did not process the request. Use idempotency keys or query the operation status before attempting a duplicate submission.

---

## 7. Audit logging, monitoring, and rate limiting

### Audit events

Record at least:

- Timestamp (UTC).
- Correlation/request ID.
- MCP client identity and OAuth service identity.
- Authenticated end-user identity, if a trusted delegated identity is present.
- Tool name and action.
- Target resource identifier, subject to data-minimization policy.
- Outcome (success, denied, validation failure, error).
- Authorization decision and relevant scope names.
- Source/network metadata allowed by policy.
- Duration and upstream status.

Do not record:

- Access tokens or refresh tokens.
- Client secrets.
- Passwords, MFA codes, session cookies, or authorization headers.
- Full sensitive HR payloads unless there is an explicitly approved and protected audit requirement.

Protect audit logs from unauthorized modification and access. Define retention and review policies.

### Monitoring

Monitor:

- Token acquisition failures and unusual issuance rates.
- 401 and 403 responses.
- Refresh-token reuse events, if delegated refresh tokens are used.
- Per-tool request volume and latency.
- Rate-limit events.
- Upstream API errors and timeouts.
- Unexpected access to sensitive scopes or records.
- MCP process restarts and health.

### Rate limiting

Apply limits at more than one layer where appropriate:

- Per OAuth client/service identity.
- Per end-user identity for delegated operations.
- Per tool and sensitive operation.
- Per source/network boundary when appropriate.

Use stricter limits for search endpoints and sensitive write operations. Rate limiting must be enforced server-side by Next.js or a trusted gateway, not only inside the MCP process.

---

## 8. Clean-code standards

These standards are practical heuristics. Apply them to improve comprehension and safe maintenance, not as rigid rules that create unnecessary abstractions.

### 8.1 Naming

- Use names that reveal intent: `elapsedDays` is clearer than `d`.
- Avoid abbreviations and encodings that force readers to decode them.
- Use consistent vocabulary. Do not mix `fetch`, `get`, and `retrieve` for the same operation without a meaningful distinction.
- Use descriptive names for long-lived variables and wider scopes. A short loop index such as `i` is acceptable.
- Use domain language consistently: `employee`, `department`, `leave_request`, `service_identity`, and `access_token`.

### 8.2 Functions

- Keep functions focused on one responsibility.
- Prefer a small number of parameters; zero to two is a useful target. More than three should prompt review, not automatic refactoring.
- Keep one level of abstraction per function.
- Avoid hidden side effects; make necessary side effects clear in names and documentation.
- Avoid boolean flag arguments. Prefer separate functions or explicit policy objects when the behaviors are genuinely different.
- Keep authorization decisions explicit and testable.

### 8.3 Comments and documentation

- Prefer self-explanatory code over comments that merely restate it.
- Explain why a non-obvious decision exists, including security trade-offs and operational warnings.
- Remove commented-out code; version control preserves history.
- Update or delete stale comments.
- Document public interfaces, security assumptions, required scopes, and non-obvious failure behavior.

### 8.4 Structure and design

- **DRY:** Put genuinely duplicated logic in one well-defined place.
- **KISS:** Choose the simplest design that meets the security and reliability requirements.
- **YAGNI:** Do not add speculative abstractions or features without a current requirement.
- **Single Responsibility Principle:** A class or module should have one primary reason to change.
- Prefer composition over inheritance.
- Follow the Law of Demeter; avoid reaching through long chains of objects.
- Keep MCP protocol handling, OAuth, HTTP transport, HR business logic, and configuration separated.
- Keep authorization enforcement in the Next.js API, where the protected data and business rules live.

### 8.5 Formatting

- Use a consistent formatter and linter in CI.
- Keep related code together and separate concepts with whitespace.
- Keep files and functions at a readable size.
- Use type hints for public interfaces and important data structures.
- Prefer explicit configuration validation at startup over discovering missing configuration during a request.

For Python, a team may standardize on tools such as Ruff (linting/formatting) and mypy or Pyright (type checking). Pin tool versions and configure them consistently.

### 8.6 Error handling

- Use meaningful exceptions or explicit result types instead of magic return codes.
- Do not swallow errors silently.
- Fail fast on invalid startup configuration.
- Return clear, safe messages to callers while retaining diagnostic details in protected logs.
- Avoid `None`/`null` as an ambiguous error signal. Use explicit optional types or domain-specific results.
- Do not expose tracebacks, SQL, secrets, internal hostnames, or sensitive HR details to MCP clients.

### 8.7 Testing

- Tests should be fast, independent, deterministic, and repeatable.
- Test one behavior or concept per test.
- Treat test code as production code.
- Test authorization denials as carefully as successful requests.
- Use fake OAuth endpoints or mocked transports for unit tests; use a controlled integration environment for end-to-end tests.
- Never use real production employee data or production secrets in ordinary test runs.

### 8.8 Boy Scout Rule

Leave the code a little cleaner than you found it. Keep improvements relevant to the task and avoid unrelated large refactors.

### 8.9 Caveats

These are heuristics, not laws:

- Excessively tiny functions can make code harder to follow.
- Too many abstractions can obscure a straightforward workflow.
- Commenting is valuable when it explains intent, security assumptions, or trade-offs.
- Team conventions and the actual operational context matter.
- The deepest test is: **Can another developer understand, test, and safely change this code without needing the original author to explain it?**

---

## 9. Suggested Python project structure

One reasonable starting point:

```text
hr-mcp-server/
├── pyproject.toml
├── README.md
├── .env.example
├── src/
│   └── hr_mcp/
│       ├── __init__.py
│       ├── main.py                 # MCP application entry point
│       ├── config.py               # Validated settings
│       ├── lifecycle.py            # Startup and shutdown
│       ├── auth/
│       │   ├── __init__.py
│       │   └── oauth_client.py     # Machine-to-machine OAuth
│       ├── clients/
│       │   ├── __init__.py
│       │   └── hr_api_client.py    # Typed Next.js API client
│       ├── tools/
│       │   ├── __init__.py
│       │   ├── employees.py
│       │   ├── departments.py
│       │   └── leave.py
│       ├── schemas/
│       │   ├── __init__.py
│       │   └── common.py
│       ├── security/
│       │   ├── __init__.py
│       │   └── redaction.py
│       └── observability/
│           ├── __init__.py
│           ├── logging.py
│           └── audit.py
└── tests/
    ├── unit/
    ├── integration/
    └── security/
```

This is a starting point, not a mandate to create empty modules. Keep the structure proportional to the number of tools and the complexity of the service.

---

## 10. Configuration and secret management

Example environment-variable names (values are placeholders):

```dotenv
APP_ENV=production
LOG_LEVEL=INFO

HR_API_BASE_URL=https://hr-api.example.com
OAUTH_TOKEN_URL=https://hr-api.example.com/o/token/
OAUTH_CLIENT_ID=<provided-by-secret-management>
OAUTH_CLIENT_SECRET=<provided-by-secret-management>
OAUTH_SCOPE=employees:read departments:read

HTTP_CONNECT_TIMEOUT_SECONDS=5
HTTP_READ_TIMEOUT_SECONDS=20
TOKEN_EXPIRY_BUFFER_SECONDS=60
```

Rules:

- `.env.example` contains names and safe placeholders only.
- Never commit real `.env` files, client secrets, private keys, tokens, or production data.
- Inject secrets through the deployment platform's secret mechanism.
- Restrict who can read and rotate the production secret.
- Rotate secrets on a defined schedule and immediately after suspected exposure.
- Validate required settings at startup.
- Use HTTPS and certificate verification in every non-local environment.
- Do not put secrets in container image layers, build arguments, source code, or logs.

The token URL and OAuth settings above are examples. Confirm the actual Next.js OAuth Toolkit endpoint, grant configuration, audience/resource-server validation, and scope syntax in the deployed environment.

---

## 11. Deployment and operations checklist

### Before deployment

- [ ] Next.js API remains the source of truth for HR data and permissions.
- [ ] Existing browser HttpOnly-cookie JWT flow remains intact.
- [ ] Dedicated production OAuth client exists for the MCP service.
- [ ] Production client has only required scopes.
- [ ] OAuth token validation checks issuer, audience, expiry, and required claims.
- [ ] HR API enforces service identity, scopes, object permissions, and department boundaries.
- [ ] MCP client authentication is configured independently from upstream API authentication.
- [ ] All production traffic uses verified HTTPS.
- [ ] Secrets are injected securely and are not in the image or repository.
- [ ] Token cache has an expiry buffer and concurrency control.
- [ ] HTTP client is reused and closed during application shutdown.
- [ ] Tool input schemas and response fields are reviewed for sensitive data.
- [ ] Write tools have confirmation and idempotency protections appropriate to their impact.
- [ ] Audit logging redacts credentials and sensitive payloads.
- [ ] Rate limits are enforced server-side.
- [ ] Health checks, metrics, alerts, and log retention are configured.
- [ ] Backups and incident-response procedures are documented.

### Security tests

- [ ] Missing token is rejected.
- [ ] Expired token is rejected.
- [ ] Wrong issuer or audience is rejected.
- [ ] Invalid signature is rejected.
- [ ] Missing scope is rejected.
- [ ] Disabled service identity is rejected.
- [ ] A service identity cannot access unauthorized departments.
- [ ] A caller cannot retrieve protected fields by changing tool arguments.
- [ ] Prompt injection or malicious tool input cannot bypass API authorization.
- [ ] Rate limits work across multiple MCP workers/instances.
- [ ] Tokens and secrets do not appear in logs or error responses.
- [ ] Secret rotation and emergency disablement have been exercised.
- [ ] If delegated refresh tokens are used: rotation, replay detection, family revocation, and concurrent-refresh behavior are tested.

### Operational readiness

- [ ] Document service owner and escalation contact.
- [ ] Document OAuth client-secret rotation procedure.
- [ ] Document how to disable the MCP OAuth client immediately.
- [ ] Document how to revoke delegated sessions/token families, if applicable.
- [ ] Define audit-log access and retention.
- [ ] Define acceptable latency, availability, and rate-limit thresholds.
- [ ] Test graceful shutdown and recovery after upstream outages.

---

## 12. Implementation order

1. **Confirm the trust model:** Decide whether each MCP request is machine-authorized only or must also carry a verified end-user identity.
2. **Harden the Next.js API:** Register the service identity, validate OAuth tokens, enforce scopes and HR object permissions, and add audit/rate-limit controls.
3. **Build the OAuth client:** Implement async token acquisition, in-memory caching, expiry buffer, concurrency control, safe invalidation, and lifecycle cleanup.
4. **Build the HR API client:** Centralize HTTPS, bearer-token injection, timeouts, correlation IDs, response parsing, and safe errors.
5. **Add read-only MCP tools first:** Start with low-risk employee/department fields and verify data minimization.
6. **Add write tools selectively:** Add confirmation, idempotency, audit events, and explicit authorization tests.
7. **Run security and integration tests:** Include negative authorization tests and failure scenarios.
8. **Deploy with restricted credentials:** Use separate environments, secure secret injection, monitoring, and a tested kill switch.
9. **Review access periodically:** Remove unused tools/scopes and review audit events.

---

## 13. Decisions that must be confirmed before production

| Decision | Current design assumption | Must be verified |
|---|---|---|
| HR backend | Next.js REST Framework | Actual production API base URL and version |
| Browser auth | Existing Next.js HttpOnly-cookie session JWT (`hrms_session`) remains | Cookie flags (`HttpOnly`, `Secure`, `SameSite`), session secret management, and browser flow are unaffected |
| MCP deployment | Separate Python service | Runtime, transport, network boundary, and worker model |
| Upstream auth | OAuth 2.0 client credentials | Next.js OAuth Toolkit grant and token validation configuration |
| Token format | OAuth access token | JWT versus opaque token; issuer, audience, introspection/revocation behavior |
| Human identity | Not automatically represented by machine token | Whether delegated user authorization is required for each tool |
| Permissions | Scopes plus Next.js RBAC/object checks | Actual scope names and department/record policy |
| Sensitive data | Minimize by default | Exact fields allowed for each tool and role |
| Revocation | Disable client, rotate secret, short token lifetime; introspection/status check where needed | Whether active tokens can be revoked immediately |
| Refresh rotation | Only for a separate flow that issues refresh tokens | Authorization-server support and concurrency semantics |

## Final principle

Treat the MCP server as a privileged integration boundary, not as a trusted shortcut into the HR system. Keep the MCP server narrow, the Next.js API authoritative, machine credentials restricted, user identity explicit, and every sensitive action authorized and auditable.
