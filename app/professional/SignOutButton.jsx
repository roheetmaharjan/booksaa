"use client";

import { signOut } from "@/lib/auth-client";

export default function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => signOut({ callbackUrl: "/auth/login" })}
      className="h-10 rounded-md border border-slate-300 px-4 font-semibold text-slate-800 hover:bg-slate-50"
    >
      Log out
    </button>
  );
}
