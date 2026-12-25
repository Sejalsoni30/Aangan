import { createHash, randomBytes } from "node:crypto";

/**
 * Generate an unguessable 144-bit URL-safe token for private courtyard/member links.
 */
export function generateAccessToken(): string {
  return randomBytes(18).toString("base64url");
}

/**
 * Hash tokens with SHA-256 for indexed DB lookups.
 */
export function hashAccessToken(token: string): string {
  return createHash("sha256").update(token.trim()).digest("hex");
}
