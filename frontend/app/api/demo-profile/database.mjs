import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

export const demoProfileId = "james";
export const demoDatabasePath = resolve(process.env.PRISM_DEMO_DB_PATH ?? ".prism/demo.sqlite");

export function openDemoDatabase() {
  const sqlite = process.getBuiltinModule?.("node:sqlite");
  if (!sqlite) throw new Error("The James demo requires Node.js 22.13 or later.");
  mkdirSync(dirname(demoDatabasePath), { recursive: true, mode: 0o700 });
  const database = new sqlite.DatabaseSync(demoDatabasePath);
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS demo_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      avatar TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS demo_sessions (
      digest TEXT PRIMARY KEY,
      profile_id TEXT NOT NULL REFERENCES demo_profiles(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS demo_workspace (
      profile_id TEXT NOT NULL REFERENCES demo_profiles(id) ON DELETE CASCADE,
      store TEXT NOT NULL,
      value TEXT NOT NULL CHECK (json_valid(value)),
      revision INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (profile_id, store)
    );
  `);
  return database;
}
