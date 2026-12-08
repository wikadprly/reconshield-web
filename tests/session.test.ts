import { describe, expect, it } from "vitest";

import { createSessionToken, SESSION_TTL_SECONDS, verifySessionToken } from "@/lib/session";

const SECRET = "test-secret-value-that-is-long-enough-for-hmac";
const T0 = 1_700_000_000;

describe("session token", () => {
  it("round-trips a signed payload", async () => {
    const token = await createSessionToken(
      { sub: "admin", sid: "usr-1", role: "admin" },
      SECRET,
      SESSION_TTL_SECONDS,
      T0,
    );

    const payload = await verifySessionToken(token, SECRET, T0 + 10);
    expect(payload).not.toBeNull();
    expect(payload?.sub).toBe("admin");
    expect(payload?.sid).toBe("usr-1");
    expect(payload?.role).toBe("admin");
    expect(payload?.exp).toBe(T0 + SESSION_TTL_SECONDS);
  });

  it("rejects a token signed with another secret", async () => {
    const token = await createSessionToken({ sub: "admin", role: "admin" }, SECRET, 60, T0);
    expect(await verifySessionToken(token, "a-different-secret", T0)).toBeNull();
  });

  it("rejects a tampered payload", async () => {
    const token = await createSessionToken({ sub: "admin", role: "admin" }, SECRET, 60, T0);
    const [payload, signature] = token.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ sub: "intruder", role: "admin", iat: T0, exp: T0 + 60 })).toString("base64url");
    expect(await verifySessionToken(`${forgedPayload}.${signature}`, SECRET, T0)).toBeNull();
    expect(payload).toBeDefined();
  });

  it("rejects an expired token", async () => {
    const token = await createSessionToken({ sub: "admin", role: "admin" }, SECRET, 60, T0);
    expect(await verifySessionToken(token, SECRET, T0 + 61)).toBeNull();
  });

  it("rejects malformed or unsigned input", async () => {
    expect(await verifySessionToken(undefined, SECRET, T0)).toBeNull();
    expect(await verifySessionToken("", SECRET, T0)).toBeNull();
    expect(await verifySessionToken("not-a-token", SECRET, T0)).toBeNull();
    expect(await verifySessionToken("a.b", SECRET, T0)).toBeNull();
    expect(await verifySessionToken("abc.", SECRET, T0)).toBeNull();
  });

  it("refuses to sign without a secret", async () => {
    await expect(createSessionToken({ sub: "admin", role: "admin" }, "", 60, T0)).rejects.toThrow();
  });
});