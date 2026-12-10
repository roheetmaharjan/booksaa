"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function BusinessActivationContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [trialActive, setTrialActive] = useState(false);
  const [email, setEmail] = useState("");
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    let active = true;

    async function activate() {
      if (!token) {
        setError("This activation link is invalid or has expired.");
        setStatus("failed");
        return;
      }

      try {
        const response = await fetch("/api/auth/activate-business", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Activation failed. Please try again.");
        if (active) {
          setTrialActive(Boolean(data.trialActive));
          setStatus("success");
        }
      } catch (activationError) {
        if (active) {
          setError(activationError.message);
          setStatus("failed");
        }
      }
    }

    activate();
    return () => {
      active = false;
    };
  }, [token]);

  const resendActivation = async (event) => {
    event.preventDefault();
    try {
      setResending(true);
      setResent(false);
      const response = await fetch("/api/auth/business-activation/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to resend the activation email.");
      setResent(true);
      setError("");
    } catch (resendError) {
      setError(resendError.message);
    } finally {
      setResending(false);
    }
  };

  return (
    <main className="flex min-h-[60vh] items-center justify-center px-4 py-12">
      <section className="w-full max-w-lg rounded-xl border bg-white p-8 text-center shadow-sm">
        {status === "loading" && (
          <>
            <Loader2 className="mx-auto h-12 w-12 animate-spin text-slate-500" />
            <h1 className="mt-4 text-2xl font-bold text-slate-900">Activating your business</h1>
            <p className="mt-2 text-slate-600">Please wait while we verify your activation link.</p>
          </>
        )}

        {status === "success" && (
          <>
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h1 className="mt-4 text-2xl font-bold text-slate-900">Activation successful</h1>
            <p className="mt-2 text-slate-600">
              Your business account is active{trialActive ? " and your trial has started" : ""}. You can now sign in to your vendor dashboard.
            </p>
            <Button asChild className="mt-6">
              <Link href="/auth/login">Log in to your dashboard</Link>
            </Button>
          </>
        )}

        {status === "failed" && (
          <>
            <XCircle className="mx-auto h-12 w-12 text-red-600" />
            <h1 className="mt-4 text-2xl font-bold text-slate-900">Activation failed</h1>
            <p className="mt-2 text-slate-600">{error}</p>
            <p className="mt-2 text-sm text-slate-500">Your business account remains pending and has not been activated.</p>
            <form onSubmit={resendActivation} className="mx-auto mt-6 flex max-w-sm flex-col gap-3">
              <Input
                type="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Email used for signup"
                aria-label="Email used for signup"
              />
              <Button type="submit" disabled={resending}>
                {resending && <Loader2 className="h-4 w-4 animate-spin" />}
                Resend activation link
              </Button>
              {resent && <p className="text-sm text-emerald-700">A new activation link has been sent.</p>}
            </form>
          </>
        )}
      </section>
    </main>
  );
}

export default function BusinessActivationPage() {
  return (
    <Suspense fallback={<div className="flex min-h-[60vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-slate-500" /></div>}>
      <BusinessActivationContent />
    </Suspense>
  );
}
