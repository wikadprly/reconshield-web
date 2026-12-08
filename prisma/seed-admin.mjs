// Creates (or updates the password of) the single admin account used to sign in
// to the ReconShield console. Values come from .env so no secret is committed.
//
// Usage:
//   node --env-file=.env prisma/seed-admin.mjs
//
// Re-running updates the password hash of the same username (idempotent).

import { randomUUID } from "node:crypto";
import mariadb from "mariadb";
import bcrypt from "bcryptjs";

const username = (process.env.RECONSHIELD_ADMIN_USERNAME ?? "").trim() || "admin";
const password = process.env.RECONSHIELD_ADMIN_PASSWORD ?? "";
const role = (process.env.RECONSHIELD_ADMIN_ROLE ?? "").trim() || "admin";

if (password.trim() === "") {
  throw new Error("RECONSHIELD_ADMIN_PASSWORD wajib diisi di .env sebelum seed admin.");
}
if (password.length < 10) {
  throw new Error("RECONSHIELD_ADMIN_PASSWORD terlalu pendek (minimal 10 karakter).");
}
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL tidak ditemukan di .env.");
}

const url = new URL(process.env.DATABASE_URL);
const pool = mariadb.createPool({
  host: url.hostname,
  port: Number(url.port || 3306),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: url.pathname.replace(/^\//, "") || "reconshield",
  connectionLimit: 1,
  // MySQL 8.4 defaults to caching_sha2_password; allow retrieving the server's
  // RSA key for a local, non-TLS connection (dev only).
  allowPublicKeyRetrieval: true,
});

// bcrypt has a 72-byte input limit; keep the hash cost explicit and stable.
const passwordHash = await bcrypt.hash(password, 12);
const id = `usr-${randomUUID()}`;

const client = await pool.getConnection();
try {
  // UNIQUE(username) lets a re-run update the existing row instead of duplicating.
  await client.query(
    "INSERT INTO `users` (id, username, `passwordHash`, role, `createdAt`) VALUES (?, ?, ?, ?, NOW(3)) " +
      "ON DUPLICATE KEY UPDATE `passwordHash` = VALUES(`passwordHash`), role = VALUES(role)",
    [id, username, passwordHash, role],
  );

  const [row] = await client.query(
    "SELECT id, username, `passwordHash`, role FROM `users` WHERE username = ?",
    [username],
  );
  const verified = await bcrypt.compare(password, row.passwordHash);
  if (!verified) throw new Error("Verifikasi hash gagal setelah insert.");

  console.log(`admin siap: username="${row.username}" role="${row.role}" id=${row.id} (hash bcrypt terverifikasi)`);
} finally {
  client.release();
  await pool.end();
}
