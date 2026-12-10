"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const OPTIONS = [
  { value: "none", label: "No login", description: "They can be booked but can't sign in. You can give them a login later." },
  { value: "password", label: "Set a password", description: "They sign in with their email and the password you choose." },
  { value: "invite", label: "Send an invitation", description: "They get an email with a link to choose their own password." },
];

/**
 * Login method plus password fields. `value` is { loginMethod, password, confirmPassword }.
 * `allowNone` false hides "No login" (used when giving login access later).
 */
export default function LoginAccessFields({ value, onChange, errors = {}, allowNone = true, passwordOnly = false, idPrefix = "login" }) {
  const options = allowNone ? OPTIONS : OPTIONS.filter((option) => option.value !== "none");
  const set = (patch) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-3">
      {!passwordOnly && (
      <RadioGroup value={value.loginMethod} onValueChange={(loginMethod) => set({ loginMethod })} className="gap-2">
        {options.map((option) => {
          const id = `${idPrefix}-${option.value}`;
          return (
            <div key={option.value} className="flex items-start gap-2 rounded-md border px-3 py-2">
              <RadioGroupItem id={id} value={option.value} className="mt-0.5" />
              <Label htmlFor={id} className="cursor-pointer space-y-0.5 font-normal">
                <span className="block text-sm font-medium">{option.label}</span>
                <span className="block text-xs text-muted-foreground">{option.description}</span>
              </Label>
            </div>
          );
        })}
      </RadioGroup>
      )}
      {(passwordOnly || value.loginMethod === "password") && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-password`}>Password <span className="astrick">*</span></Label>
            <Input
              id={`${idPrefix}-password`}
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={value.password}
              onChange={(event) => set({ password: event.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${idPrefix}-confirm`}>Retype password <span className="astrick">*</span></Label>
            <Input
              id={`${idPrefix}-confirm`}
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={value.confirmPassword}
              onChange={(event) => set({ confirmPassword: event.target.value })}
            />
          </div>
          {errors.password && <p className="text-sm text-red-500 sm:col-span-2">{errors.password}</p>}
        </div>
      )}
    </div>
  );
}

/** Returns an error message for the password fields, or "". */
export function validateLoginFields({ loginMethod, password, confirmPassword }) {
  if (loginMethod !== "password") return "";
  if (!password || password.length < 8) return "Password must be at least 8 characters.";
  if (password !== confirmPassword) return "Passwords do not match.";
  return "";
}
