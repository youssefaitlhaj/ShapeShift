import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { hash as argonHash, verify as argonVerify } from "@node-rs/argon2";
import type { PrismaClient } from "@prisma/client";

/**
 * Authentication primitives.
 *
 * Two different one-way transforms are used here on purpose:
 *
 *  - Passwords use argon2id, which is deliberately slow and memory-hard so that
 *    guessing at scale is expensive.
 *  - Session tokens use SHA-256, which is fast. That is correct: a session token
 *    is 32 bytes of cryptographic randomness, so there is nothing to guess and
 *    no need to slow an attacker down. Running argon2 on every single request
 *    would just make the API slow for no security gain.
 */

const SESSION_BYTES = 32;
export const SESSION_COOKIE = "shapeshift_session";
export const SESSION_TTL_DAYS = 30;

export function hashPassword(password: string): Promise<string> {
  return argonHash(password);
}

export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  try {
    return await argonVerify(storedHash, password);
  } catch {
    // A malformed stored hash must read as "wrong password", never as a crash
    // that distinguishes this account from any other.
    return false;
  }
}

/** The raw token goes to the client in a cookie; only its hash is ever stored. */
export function createSessionToken(): { token: string; tokenHash: string } {
  const token = randomBytes(SESSION_BYTES).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Constant-time comparison, so response timing never reveals how much of a
 * value matched.
 */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function sessionExpiry(from = new Date()): Date {
  return new Date(from.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/** Resolves a raw cookie token to a user id, or null. Expired sessions are swept. */
export async function userIdForToken(
  prisma: PrismaClient,
  token: string | undefined,
): Promise<string | null> {
  if (token === undefined || token === "") return null;

  const session = await prisma.session.findUnique({ where: { tokenHash: hashToken(token) } });
  if (session === null) return null;

  if (session.expiresAt.getTime() <= Date.now()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  return session.userId;
}
