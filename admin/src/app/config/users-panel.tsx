"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { Account } from "@/lib/api/types";
import { useAuth } from "@/components/auth";

const box = "min-h-10 rounded-md border bg-surface px-3 text-sm";

/** Accounts and roles (admins), and access requests from the sign-up page, approved with a role or declined. An account
 * can be disabled (kept, cannot sign in) or removed after a confirmation on the row (with its saved conversations,
 * watch-list and alerts). Passwords are set here or with `python -m procintel.auth`, never shown. */
export function Users() {
  const { user } = useAuth();
  const [list, setList] = useState<Account[] | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("planner");
  const [msg, setMsg] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);   // the account whose removal is being confirmed

  useEffect(() => {
    if (user?.mode === "local") api.users().then((r) => setList(r.users)).catch(() => setList(null));
  }, [user]);

  async function apply(r: { users: Account[] } | { error: string }, ok: string) {
    if ("error" in r) return setMsg(r.error);
    setList(r.users);
    setMsg(ok);
  }

  if (user?.mode !== "local" || !list) return null;
  const requests = list.filter((u) => u.requestedAt && !u.active);
  return (
    <section>
      <h2 className="sr-only">Accounts</h2>
      <div className="space-y-4 text-sm">
        {msg && <p role="status" className="rounded-lg bg-subtle p-3 font-medium">{msg}</p>}
        {requests.length > 0 && <Requests requests={requests} apply={apply} />}
        <div className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h3 className="text-base font-semibold">People <span className="font-normal text-ink-muted">· {list.filter((u) => !requests.includes(u)).length}</span></h3>
            <p className="mt-0.5 text-ink-muted">Administrators only. A change signs the person out.</p>
          </div>
          <button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding} className="min-h-10 rounded-md bg-brand px-4 text-sm font-semibold text-on-brand hover:opacity-90">{adding ? "Close" : "Add account"}</button>
        </div>
        {adding && (
        <form className="flex flex-wrap items-end gap-3 border-b border-line bg-subtle/50 px-5 py-4"
          onSubmit={async (e) => {
            e.preventDefault();
            await apply(await api.createUser(name, password, role), `${name} added.`);
            setName("");
            setPassword("");
            setAdding(false);
          }}>
          <label className="grid gap-1 text-xs font-semibold text-ink-muted">Username<input className={`${box} w-52 font-normal text-foreground`} value={name} onChange={(e) => setName(e.target.value)} required /></label>
          <label className="grid gap-1 text-xs font-semibold text-ink-muted">Password (10 or more characters)<input className={`${box} w-72 font-normal text-foreground`} type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
          <label className="grid gap-1 text-xs font-semibold text-ink-muted">Role
            <select className={`${box} font-normal text-foreground`} value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="planner">planner</option>
              <option value="admin">admin</option>
            </select>
          </label>
          <button className="min-h-10 rounded-md bg-brand px-5 text-sm font-semibold text-on-brand" type="submit">Create account</button>
        </form>
        )}
        <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-left [&_td]:px-5 [&_td]:py-3 [&_th]:px-5 [&_th]:py-2.5">
          <thead className="bg-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted"><tr><th>User</th><th>Role</th><th>Clearance</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
          <tbody>
            {list.filter((u) => !requests.includes(u)).map((u) => (
              <tr key={u.username} className="border-b border-line last:border-0">
                <td className="font-semibold">{u.username}</td>
                <td>
                  <select className={box} value={u.role} disabled={u.username === user.username}
                    onChange={async (e) => apply(await api.updateUser(u.username, { role: e.target.value }), `${u.username} is now ${e.target.value}.`)}>
                    <option value="planner">planner</option>
                    <option value="admin">admin</option>
                  </select>
                </td>
                <td>
                  {/* planned: not stored or enforced yet (see the Permission levels section below) */}
                  <select className={`${box} opacity-50`} disabled value="1" aria-label={`Clearance for ${u.username} (planned)`} title="Planned: not yet in use">
                    <option value="1">Level 1</option>
                  </select>
                </td>
                <td><span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${u.active ? "bg-risk-low-soft text-risk-low" : "bg-subtle text-ink-muted"}`}>{u.active ? "Active" : "Disabled"}</span></td>
                <td>{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "never"}</td>
                <td className="whitespace-nowrap text-right">
                  {u.username !== user.username && (removing === u.username ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="text-risk-high">Remove {u.username} and their saved conversations?</span>
                      <button type="button" className="min-h-9 rounded-md bg-risk-high px-3 font-semibold text-white"
                        onClick={async () => {
                          setRemoving(null);
                          await apply(await api.removeUser(u.username).catch((e: Error) => ({ error: e.message })), `${u.username} removed.`);
                        }}>
                        Remove
                      </button>
                      <button type="button" className="min-h-9 font-semibold text-brand hover:underline" onClick={() => setRemoving(null)}>cancel</button>
                    </span>
                  ) : (
                    <span className="space-x-3">
                      <button type="button" className="min-h-9 font-semibold text-brand hover:underline" onClick={async () => apply(await api.updateUser(u.username, { active: !u.active }).catch((e: Error) => ({ error: e.message })), `${u.username} ${u.active ? "disabled" : "enabled"}.`)}>
                        {u.active ? "disable" : "enable"}
                      </button>
                      <button type="button" className="min-h-9 font-semibold text-risk-high hover:underline" onClick={() => setRemoving(u.username)}>remove</button>
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        </div>
      </div>
      <PermissionLevels />
    </section>
  );
}

/** Planned, shown greyed out: clearance levels per user and per document, applied every time someone searches. Nothing
 * here is stored or enforced yet; the backend knows nothing of it. */
function PermissionLevels() {
  const levels = [
    ["1", "Public", "World Bank open data: projects, notices, awards and published reports. Everyone."],
    ["2", "Internal", "Uploaded documents and records from connected systems marked internal."],
    ["3", "Restricted", "Bid evaluations, supplier correspondence and other confidential files."],
  ];
  return (
    <div className="mt-6 space-y-3 text-sm" aria-disabled="true">
      <div className="flex items-center gap-2">
        <h3 className="text-base font-semibold">Permission levels</h3>
        <span className="rounded-full bg-subtle px-2.5 py-0.5 text-xs font-semibold text-ink-muted">Planned</span>
      </div>
      <p className="text-ink-muted">Documents and users carry a level; access is checked on every request. Not yet in use: all documents are currently public.</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {levels.map(([n, name, what]) => (
          <div key={n} className="rounded-xl border border-dashed border-field-line/50 bg-surface p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">Level {n}</p>
            <p className="mt-1 text-base font-semibold">{name}</p>
            <p className="mt-1 text-ink-muted">{what}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Access requests waiting for approval: approving enables the account with the role chosen here (planner unless
 * changed), declining removes the request. A failed call shows its error in the panel instead of doing nothing. */
function Requests({ requests, apply }: { requests: Account[]; apply: (r: { users: Account[] } | { error: string }, ok: string) => Promise<void> }) {
  const [roles, setRoles] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const failed = (e: Error) => ({ error: e.message });
  async function run(name: string, work: () => Promise<void>) {
    setBusy(name);
    try {
      await work();
    } finally {
      setBusy(null);
    }
  }
  const approve = (name: string) => run(name, async () => {
    const role = roles[name] ?? "planner";
    if (role !== "planner") {
      const r = await api.updateUser(name, { role }).catch(failed);
      if ("error" in r) return apply(r, "");
    }
    await apply(await api.updateUser(name, { active: true }).catch(failed), `${name} approved as ${role}.`);
  });
  const decline = (name: string) => run(name, async () =>
    apply(await api.removeUser(name).catch(failed), `The request from ${name} was declined.`));
  return (
    <div className="space-y-3 rounded-md border border-brand-2 bg-brand-soft p-4">
      <p className="text-sm font-semibold">Access requests ({requests.length})</p>
      <ul className="space-y-2">
        {requests.map((u) => (
          <li key={u.username} className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md bg-surface px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium">{u.username}</span>
              <span className="text-ink-muted">asked {u.requestedAt ? new Date(u.requestedAt).toLocaleString() : ""}</span>
            </span>
            <label className="flex items-center gap-2">
              Role
              <select className={box} value={roles[u.username] ?? "planner"} disabled={busy === u.username}
                onChange={(e) => setRoles({ ...roles, [u.username]: e.target.value })}>
                <option value="planner">planner</option>
                                <option value="admin">admin</option>
              </select>
            </label>
            <button type="button" disabled={busy !== null} onClick={() => void approve(u.username)}
              className="min-h-10 rounded-md bg-brand px-4 text-sm font-semibold text-on-brand disabled:opacity-50">
              {busy === u.username ? "Working…" : "Approve"}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => void decline(u.username)}
              className="min-h-10 rounded-md border border-field-line bg-surface px-4 text-sm font-semibold hover:bg-subtle disabled:opacity-50">
              Decline
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
