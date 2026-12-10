"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

function AcceptInviteForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [invite, setInvite] = useState(null);
  const [checking, setChecking] = useState(Boolean(token));
  const [linkError, setLinkError] = useState(token ? "" : "This invitation link is invalid or has expired. Ask your business to send a new one.");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetch(`/api/auth/accept-invite?token=${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!active) return;
        if (!response.ok) setLinkError(payload.error || "This invitation link is invalid or has expired.");
        else setInvite(payload);
      })
      .catch(() => active && setLinkError("Unable to check this invitation. Please try again."))
      .finally(() => active && setChecking(false));
    return () => {
      active = false;
    };
  }, [token]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/auth/accept-invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token,
          password: event.currentTarget.elements.password.value,
          confirmPassword: event.currentTarget.elements.confirmPassword.value,
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(payload.error || "Unable to accept the invitation.");
        return;
      }
      setSuccess(true);
    } catch {
      setError("Unable to accept the invitation. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#062B3D] px-6 py-12">
      <div className="mb-10">
        <Image src="/logo_white.png" width={140} height={40} alt="Booksaa" className="h-[26px] w-auto" />
      </div>
      <section className="w-full max-w-[440px] rounded-2xl bg-white px-7 py-8 shadow-sm">
        {success ? (
          <>
            <h1 className="mb-3 text-3xl font-bold text-slate-900">You're all set</h1>
            <p className="mb-6 text-slate-600">
              Your password is saved. Log in with {invite?.email || "your email"} and your new password.
            </p>
            <Link
              href="/auth/login"
              className="flex h-12 w-full items-center justify-center rounded-md bg-primary px-5 py-2 font-semibold text-slate-800"
            >
              Go to login
            </Link>
          </>
        ) : (
          <>
            <h1 className="mb-2 text-3xl font-bold text-slate-900">Accept invitation</h1>
            {checking ? (
              <p className="text-slate-600">Checking your invitation...</p>
            ) : linkError ? (
              <p role="alert" className="text-sm text-red-600">{linkError}</p>
            ) : (
              <>
                <p className="mb-6 text-slate-600">
                  {invite?.businessName
                    ? `Hi ${invite.name}, ${invite.businessName} has invited you to Booksaa.`
                    : `Hi ${invite?.name || "there"}, you've been invited to Booksaa.`}{" "}
                  Choose a password to finish setting up your account.
                </p>
                <form onSubmit={handleSubmit}>
                  <label htmlFor="email" className="mb-2 block text-slate-800">
                    Email
                  </label>
                  <input
                    id="email"
                    type="email"
                    value={invite?.email || ""}
                    autoComplete="username"
                    readOnly
                    className="mb-4 h-12 w-full rounded border bg-slate-50 px-3 text-slate-600"
                  />
                  <label htmlFor="password" className="mb-2 block text-slate-800">
                    Password
                  </label>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    minLength={8}
                    autoComplete="new-password"
                    required
                    className="mb-4 h-12 w-full rounded border px-3 text-slate-900 focus:border-primary focus:ring-primary"
                  />
                  <label htmlFor="confirmPassword" className="mb-2 block text-slate-800">
                    Retype password
                  </label>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    minLength={8}
                    autoComplete="new-password"
                    required
                    className="mb-5 h-12 w-full rounded border px-3 text-slate-900 focus:border-primary focus:ring-primary"
                  />
                  {error && <p role="alert" className="mb-4 text-sm text-red-600">{error}</p>}
                  <button
                    type="submit"
                    disabled={loading}
                    className="h-12 w-full rounded-md bg-primary px-5 py-2 font-semibold text-slate-800 disabled:opacity-60"
                  >
                    {loading ? "Saving..." : "Accept and set password"}
                  </button>
                </form>
              </>
            )}
          </>
        )}
      </section>
    </main>
  );
}

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={null}>
      <AcceptInviteForm />
    </Suspense>
  );
}
