// frontend/app/(app)/profile/page.tsx
"use client";

import { FormEvent, useState } from "react";
import { Check, Eye, EyeOff } from "lucide-react";
import { useApi, useAuth, useMutate } from "@/lib/auth-context";
import { cap, dateTime } from "@/lib/format";
import { ErrorNote, PageHeader } from "@/components/ui";

type Profile = {
  id: number;
  fullName: string;
  email: string;
  role: string;
  lastLoginAt: string | null;
  createdAt: string | null;
};

const MIN_LENGTH = 10;
const MAX_BYTES = 72; // bcrypt limit — the backend refuses longer passwords

export default function ProfilePage() {
  const { user } = useAuth();
  const { data } = useApi<{ user: Profile }>("/auth/me");
  const profile = data?.user;

  const rows: [string, string][] = [
    ["Name", profile?.fullName || user?.fullName || "—"],
    ["Email", profile?.email || user?.email || "—"],
    ["Role", cap(profile?.role || user?.role || "")],
    ["Last sign-in", dateTime(profile?.lastLoginAt)],
    ["Account created", dateTime(profile?.createdAt)],
  ];

  return (
    <>
      <PageHeader title="My profile" subtitle="Your sign-in details for the Wishtune CRM." />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="font-display text-lg">Account</h2>
          <dl className="mt-4 divide-y divide-line text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex gap-4 py-2.5">
                <dt className="w-36 shrink-0 text-ink-muted">{label}</dt>
                <dd className="min-w-0 break-words text-ink">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-ink-muted">
            To change your name or email, ask the server admin (logins are managed with <code>npm run create-admin</code>).
          </p>
        </section>
        <ChangePassword />
      </div>
    </>
  );
}

function ChangePassword() {
  const mutate = useMutate();
  const empty = { currentPassword: "", newPassword: "", confirm: "" };
  const [form, setForm] = useState(empty);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);

  const bytes = new TextEncoder().encode(form.newPassword).length;
  const checks = [
    { ok: form.newPassword.length >= MIN_LENGTH, label: `At least ${MIN_LENGTH} characters` },
    { ok: form.newPassword.length > 0 && form.newPassword !== form.currentPassword, label: "Different from the current password" },
    { ok: form.confirm.length > 0 && form.newPassword === form.confirm, label: "Both new passwords match" },
  ];
  const tooLong = bytes > MAX_BYTES;
  const ready = Boolean(form.currentPassword) && checks.every((c) => c.ok) && !tooLong;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setOk(false);
    if (!ready) return setErr("Check the password rules below");
    setBusy(true);
    try {
      await mutate("/auth/change-password", "POST", {
        currentPassword: form.currentPassword,
        newPassword: form.newPassword,
      });
      setOk(true);
      setForm(empty);
      setShow(false);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not change password");
    } finally {
      setBusy(false);
    }
  }

  const field = (key: keyof typeof empty, label: string, autoComplete: string) => (
    <div>
      <label className="label" htmlFor={`pw-${key}`}>
        {label}
      </label>
      <input
        id={`pw-${key}`}
        type={show ? "text" : "password"}
        className="input-field"
        value={form[key]}
        onChange={(e) => {
          setOk(false);
          setForm({ ...form, [key]: e.target.value });
        }}
        autoComplete={autoComplete}
        required
      />
    </div>
  );

  return (
    <form onSubmit={submit} className="card space-y-4 p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg">Change password</h2>
        <button
          type="button"
          className="btn-ghost btn-sm"
          onClick={() => setShow((v) => !v)}
          aria-pressed={show}
        >
          {show ? <EyeOff size={14} /> : <Eye size={14} />} {show ? "Hide" : "Show"}
        </button>
      </div>

      <ErrorNote message={err} />
      {ok && (
        <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
          Password changed. Any other browsers signed in with this account have been signed out.
        </p>
      )}

      {field("currentPassword", "Current password", "current-password")}
      {field("newPassword", "New password", "new-password")}
      {field("confirm", "Repeat new password", "new-password")}

      <ul className="space-y-1 text-xs">
        {checks.map((c) => (
          <li key={c.label} className={`flex items-center gap-1.5 ${c.ok ? "text-success" : "text-ink-muted"}`}>
            <Check size={13} className={c.ok ? "" : "opacity-30"} aria-hidden /> {c.label}
          </li>
        ))}
        {tooLong && <li className="text-danger">Too long — 72 bytes max</li>}
      </ul>

      <button className="btn-primary" disabled={busy || !ready}>
        {busy ? "Updating…" : "Update password"}
      </button>
    </form>
  );
}
