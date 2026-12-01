import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { chatsKey, demoStoreKeys, preferencesKey, recentWorkKey, workspaceKey, type DemoSession } from "../../workspace/demo-account/demo-state";
import { demoProfileId, openDemoDatabase } from "./database.mjs";

const sessionCookie = "prism-demo-session";
const sessionSeconds = 7 * 24 * 60 * 60;
const headers = { "Cache-Control": "private, no-store" };

function json<T>(body: T, status = 200) {
  return NextResponse.json(body, { status, headers });
}

function localRequest(request: NextRequest) {
  return !process.env.VERCEL && /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(request.headers.get("host") ?? "");
}

function localMutation(request: NextRequest) {
  const host = request.headers.get("host");
  return localRequest(request) && request.headers.get("origin") === `${request.nextUrl.protocol}//${host}`;
}

function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

type Database = ReturnType<typeof openDemoDatabase>;

function signedIn(database: Database, request: NextRequest) {
  const token = request.cookies.get(sessionCookie)?.value;
  return !!token && !!database.prepare("SELECT 1 FROM demo_sessions WHERE digest = ? AND profile_id = ? AND expires_at > ?")
    .get(digest(token), demoProfileId, Date.now());
}

function snapshot(database: Database, includeStores: boolean): DemoSession {
  const profile = database.prepare("SELECT id, name, role, avatar FROM demo_profiles WHERE id = ?").get(demoProfileId);
  if (!profile) return { profile: null, stores: null };
  const stores = includeStores ? Object.fromEntries(database
    .prepare("SELECT store, value, revision FROM demo_workspace WHERE profile_id = ?").all(demoProfileId)
    .map(({ store, value, revision }: { store: string; value: string; revision: number }) => [store, { value, revision }])) : null;
  return { profile, stores };
}

function withDatabase(run: (database: Database) => NextResponse): NextResponse {
  try {
    const database = openDemoDatabase();
    try {
      return run(database);
    } finally {
      database.close();
    }
  } catch {
    return json({ message: "The local demo database is unavailable." }, 503);
  }
}

export function GET(request: NextRequest) {
  if (!localRequest(request)) return json<DemoSession>({ profile: null, stores: null });
  return withDatabase((database) => json(snapshot(database, signedIn(database, request))));
}

export function POST(request: NextRequest) {
  if (!localMutation(request)) return json({ message: "The James sign-in is available on this local server." }, 403);
  return withDatabase((database) => {
    const session = snapshot(database, true);
    if (!session.profile) return json({ message: "The James workspace has not been seeded." }, 404);
    const token = randomBytes(32).toString("base64url");
    const current = request.cookies.get(sessionCookie)?.value;
    database.prepare("DELETE FROM demo_sessions WHERE expires_at <= ? OR digest = ?").run(Date.now(), current ? digest(current) : "");
    database.prepare("INSERT INTO demo_sessions (digest, profile_id, expires_at) VALUES (?, ?, ?)")
      .run(digest(token), demoProfileId, Date.now() + sessionSeconds * 1000);
    const response = json(session);
    response.cookies.set(sessionCookie, token, {
      httpOnly: true, sameSite: "strict", secure: request.nextUrl.protocol === "https:", path: "/", maxAge: sessionSeconds,
    });
    return response;
  });
}

const update = z.object({ key: z.enum(demoStoreKeys), value: z.string().max(2_000_000), revision: z.number().int().nonnegative() });
const plannedMilestone = z.object({ key: z.string(), label: z.string(), plannedDate: z.iso.date().nullable(), actualDate: z.iso.date().nullable() });
const trackedPackage = z.object({ id: z.string(), name: z.string(), category: z.string(),
  plan: z.object({ hasPlan: z.boolean(), contractEnded: z.boolean(), milestones: z.array(plannedMilestone) }).optional(),
});
const storeSchemas = {
  [workspaceKey]: z.array(z.object({ id: z.string(), name: z.string(), reference: z.string(),
    packages: z.array(z.object({ id: z.string(), name: z.string() })),
    followedPackages: z.array(trackedPackage).optional(),
  })),
  [chatsKey]: z.array(z.object({ id: z.string(), title: z.string(), turns: z.array(z.object({ question: z.string(), answer: z.string() })) })),
  [preferencesKey]: z.record(z.string(), z.unknown()),
  [recentWorkKey]: z.array(z.object({ kind: z.enum(["package", "chat"]) })),
};

export async function PUT(request: NextRequest) {
  if (!localMutation(request)) return json({ message: "This workspace is available on this local server." }, 403);
  if (Number(request.headers.get("content-length")) > 6_000_000) return json({ message: "This update is too large." }, 413);
  const parsed = update.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ message: "This workspace update is unreadable." }, 400);
  const { key, value, revision } = parsed.data;
  try {
    storeSchemas[key].parse(JSON.parse(value));
  } catch {
    return json({ message: "This workspace update is unreadable." }, 400);
  }
  return withDatabase((database) => {
    if (!signedIn(database, request)) return json({ message: "Sign in as James to save this workspace." }, 401);
    const saved = database.prepare("UPDATE demo_workspace SET value = ?, revision = revision + 1 WHERE profile_id = ? AND store = ? AND revision = ?")
      .run(value, demoProfileId, key, revision);
    if (!saved.changes) {
      const current = database.prepare("SELECT value, revision FROM demo_workspace WHERE profile_id = ? AND store = ?").get(demoProfileId, key);
      if (current?.value === value) return json({ revision: current.revision });
      return json({ message: "James’s workspace changed in another tab. Reload to get the saved version." }, 409);
    }
    return json({ revision: revision + 1 });
  });
}

export function DELETE(request: NextRequest) {
  if (!localMutation(request)) return json({ message: "Sign out from the local demo." }, 403);
  return withDatabase((database) => {
    const token = request.cookies.get(sessionCookie)?.value;
    if (token) database.prepare("DELETE FROM demo_sessions WHERE digest = ?").run(digest(token));
    const response = json(snapshot(database, false));
    response.cookies.set(sessionCookie, "", { path: "/", maxAge: 0, httpOnly: true, sameSite: "strict" });
    return response;
  });
}
