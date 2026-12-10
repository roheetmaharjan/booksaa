"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Mail, KeyRound, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import LoginAccessFields, { validateLoginFields } from "@/components/team/LoginAccessFields";
import { LOGIN_STATE_LABELS, teamRequest } from "@/components/team/team-api";

const STATE_HELP = {
  NONE: "This professional can't sign in.",
  INVITED: "Waiting for them to accept the invitation and choose a password.",
  ACTIVE: "They sign in with their email and password.",
  DISABLED: "Their login is turned off. It was kept because bookings were made with it.",
};

/** Login status and actions for one professional (owner and staff with Manage Professionals). */
export function LoginStateBadge({ state }) {
  const info = LOGIN_STATE_LABELS[state] || LOGIN_STATE_LABELS.NONE;
  return <Badge variant="outline" className={info.className}>{info.label}</Badge>;
}

export default function LoginPanel({ professional, onChanged, isSelf = false }) {
  const base = `/api/professionals/${professional.id}`;
  const state = professional.loginState || "NONE";
  const [mode, setMode] = useState(null); // "give" | "password"
  const [fields, setFields] = useState({ loginMethod: "invite", password: "", confirmPassword: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
      setMode(null);
      setError("");
      setFields({ loginMethod: "invite", password: "", confirmPassword: "" });
      await onChanged?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const reportInvite = (data) => {
    if (data.inviteSent === false) toast.warning(data.inviteError || "The invitation email couldn't be sent. Try resending it.");
    else if (data.inviteSent) toast.success(`Invitation sent to ${professional.email}.`);
  };

  const giveLogin = () => {
    const problem = validateLoginFields(fields);
    setError(problem);
    if (problem) return;
    run(async () => {
      const data = await teamRequest(`${base}/login`, { method: "POST", body: { method: fields.loginMethod, password: fields.password, confirmPassword: fields.confirmPassword } });
      if (fields.loginMethod === "invite") reportInvite(data);
      else toast.success("Login created. They can sign in now.");
    });
  };

  const setPassword = () => {
    const problem = validateLoginFields({ ...fields, loginMethod: "password" });
    setError(problem);
    if (problem) return;
    run(async () => {
      await teamRequest(`${base}/set-password`, { method: "POST", body: { password: fields.password, confirmPassword: fields.confirmPassword } });
      toast.success("Password updated.");
    });
  };

  const resend = () => run(async () => {
    await teamRequest(`${base}/resend-invite`, { method: "POST" });
    toast.success(`Invitation sent to ${professional.email}.`);
  });

  const removeLogin = () => {
    if (!window.confirm(`Remove ${professional.name}'s login? Their bookings, hours and services stay as they are.`)) return;
    run(async () => {
      const data = await teamRequest(`${base}/login`, { method: "DELETE" });
      toast.success(data.result === "DISABLED" ? "Login turned off. It was kept because bookings were made with it." : "Login removed.");
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <LoginStateBadge state={state} />
        <p className="text-sm text-muted-foreground">{STATE_HELP[state]}</p>
      </div>

      {isSelf ? (
        <p className="text-sm text-muted-foreground">You can't change your own login here. Use Forgot password on the login page to change your password.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {(state === "NONE" || state === "DISABLED") && (
              <Button type="button" size="sm" variant="outline" onClick={() => setMode(mode === "give" ? null : "give")}>
                <KeyRound className="mr-2 size-4" />{state === "NONE" ? "Give login access" : "Turn login back on"}
              </Button>
            )}
            {state === "INVITED" && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={resend}>
                <Mail className="mr-2 size-4" />Resend invitation
              </Button>
            )}
            {(state === "INVITED" || state === "ACTIVE") && (
              <Button type="button" size="sm" variant="outline" onClick={() => setMode(mode === "password" ? null : "password")}>
                <KeyRound className="mr-2 size-4" />Set new password
              </Button>
            )}
            {state !== "NONE" && state !== "DISABLED" && (
              <Button type="button" size="sm" variant="outline" className="text-red-600" disabled={busy} onClick={removeLogin}>
                <UserX className="mr-2 size-4" />Remove login
              </Button>
            )}
          </div>

          {mode === "give" && (
            <div className="space-y-3 rounded-md border p-3">
              <LoginAccessFields value={fields} onChange={setFields} errors={{ password: error }} allowNone={false} idPrefix={`give-${professional.id}`} />
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setMode(null)}>Cancel</Button>
                <Button type="button" size="sm" disabled={busy} onClick={giveLogin}>
                  {busy && <Loader2 className="mr-2 size-4 animate-spin" />}{fields.loginMethod === "invite" ? "Send invitation" : "Create login"}
                </Button>
              </div>
            </div>
          )}

          {mode === "password" && (
            <div className="space-y-3 rounded-md border p-3">
              <LoginAccessFields
                value={{ ...fields, loginMethod: "password" }}
                onChange={(next) => setFields({ ...next, loginMethod: "password" })}
                errors={{ password: error }}
                passwordOnly
                idPrefix={`pw-${professional.id}`}
              />
              <p className="text-xs text-muted-foreground">Pending invitation links stop working. Tell {professional.name} their new password.</p>
              <div className="flex justify-end gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setMode(null)}>Cancel</Button>
                <Button type="button" size="sm" disabled={busy} onClick={setPassword}>
                  {busy && <Loader2 className="mr-2 size-4 animate-spin" />}Save password
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
