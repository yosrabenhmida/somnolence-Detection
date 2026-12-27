import "server-only";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { sql } from "./db";

export type User = {
  id: number;
  email: string;
  password_hash: string;
  ntfy_topic: string;
};

export async function findUserByEmail(email: string) {
  const rows = await sql`
    SELECT * FROM users WHERE email = ${email.trim().toLowerCase()}
  `;
  return rows[0] as unknown as User | undefined;
}

export async function findUserById(id: number) {
  const rows = await sql`SELECT * FROM users WHERE id = ${id}`;
  return rows[0] as unknown as User | undefined;
}

export async function createUser(email: string, password: string) {
  const passwordHash = await bcrypt.hash(password, 12);
  const ntfyTopic = "somnolence-" + randomBytes(16).toString("hex");

  const rows = await sql`
    INSERT INTO users (email, password_hash, ntfy_topic)
    VALUES (${email.trim().toLowerCase()}, ${passwordHash}, ${ntfyTopic})
    RETURNING id
  `;

  return { id: Number(rows[0].id), ntfyTopic };
}

export function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
};