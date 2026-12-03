"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, CheckCircle2, AlertTriangle, Eye, EyeOff, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

const MASKED_SECRET = "••••••••••••••••••••••••••••••••";

function settingsEndpoint(path, slug) {
  const query = slug ? `?slug=${encodeURIComponent(slug)}` : "";
  return `/api/${path}${query}`;
}

function LoadingPanel() {
  return (
    <div className="flex h-[50vh] items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-slate-500" />
    </div>
  );
}

function StripeIntegration({ slug }) {
  const [publishableKey, setPublishableKey] = useState("");
  const [secretKey, setSecretKey] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const endpoint = settingsEndpoint("businesses/stripe-setup", slug);

  useEffect(() => {
    let active = true;
    async function loadSettings() {
      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Failed to retrieve Stripe credentials.");
        if (!active) return;
        setPublishableKey(data.stripePublishableKey || "");
        setIsConnected(data.hasSecretKey);
        if (data.hasSecretKey) setSecretKey(MASKED_SECRET);
      } catch (error) {
        if (active) toast.error(error.message || "Failed to retrieve Stripe credentials.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadSettings();
    return () => {
      active = false;
    };
  }, [endpoint]);

  const handleSave = async (event) => {
    event.preventDefault();
    const keepSavedSecret = isConnected && (!secretKey.trim() || secretKey === MASKED_SECRET);
    if (!publishableKey.trim() || (!secretKey.trim() && !keepSavedSecret)) {
      toast.error("Both Publishable Key and Secret Key are required.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stripePublishableKey: publishableKey,
          stripeSecretKey: keepSavedSecret ? undefined : secretKey.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        toast.error(data.error || "Failed to connect Stripe credentials.");
        return;
      }
      toast.success("Stripe account successfully connected.");
      setIsConnected(true);
      setSecretKey(MASKED_SECRET);
    } catch (error) {
      console.error("Stripe setup failed:", error);
      toast.error("Something went wrong while connecting Stripe.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingPanel />;

  return (
    <Card className="border-slate-200">
      <CardHeader className="border-b border-slate-100 bg-slate-50/50">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#062B3D] text-white">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-lg">Stripe Integration</CardTitle>
            <CardDescription>Connect your Stripe account to accept card payments online.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <form onSubmit={handleSave}>
        <CardContent className="space-y-6 pt-6">
          {isConnected ? (
            <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <AlertTitle className="font-bold">Stripe Connected</AlertTitle>
              <AlertDescription className="text-emerald-800">
                Your business is ready to process card checkouts and send payment links.
              </AlertDescription>
            </Alert>
          ) : (
            <Alert className="border-amber-200 bg-amber-50 text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <AlertTitle className="font-bold">Not Connected</AlertTitle>
              <AlertDescription className="text-amber-800">
                Connect your Stripe publishable and secret keys to collect online payments.
              </AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label htmlFor="publishableKey">Stripe Publishable Key</Label>
            <Input
              id="publishableKey"
              value={publishableKey}
              onChange={(event) => setPublishableKey(event.target.value.trim())}
              placeholder="pk_test_..."
              className="border-slate-200 bg-white"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="secretKey">Stripe Secret Key</Label>
            <div className="relative">
              <Input
                id="secretKey"
                type={showSecret ? "text" : "password"}
                value={secretKey}
                onChange={(event) => setSecretKey(event.target.value)}
                onClick={() => {
                  if (secretKey === MASKED_SECRET) setSecretKey("");
                }}
                placeholder={isConnected ? "Leave blank to keep your saved secret key" : "sk_test_..."}
                className="border-slate-200 bg-white pr-10"
              />
              <button
                type="button"
                onClick={() => setShowSecret(!showSecret)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                aria-label={showSecret ? "Hide Stripe secret key" : "Show Stripe secret key"}
              >
                {showSecret ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </CardContent>
        <CardFooter className="flex justify-end border-t border-slate-100 bg-slate-50/50 px-6 py-4">
          <Button type="submit" disabled={saving} className="bg-[#062B3D] text-white hover:bg-[#0b3c54]">
            {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving credentials...</> : <><Save className="mr-2 h-4 w-4" />Save Configurations</>}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function EsewaSandboxIntegration({ slug, currencyCode }) {
  const [productCode, setProductCode] = useState("EPAYTEST");
  const [secretKey, setSecretKey] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isConnected, setIsConnected] = useState(false);
  const endpoint = settingsEndpoint("businesses/esewa-setup", slug);

  useEffect(() => {
    let active = true;
    async function loadSettings() {
      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Failed to retrieve eSewa credentials.");
        if (!active) return;
        setProductCode(data.productCode || "EPAYTEST");
        setIsConnected(data.hasSecretKey);
        if (data.hasSecretKey) setSecretKey(MASKED_SECRET);
      } catch (error) {
        if (active) toast.error(error.message || "Failed to retrieve eSewa credentials.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadSettings();
    return () => {
      active = false;
    };
  }, [endpoint]);

  const handleSave = async (event) => {
    event.preventDefault();
    const keepSavedSecret = isConnected && (!secretKey.trim() || secretKey === MASKED_SECRET);
    if (!productCode.trim() || (!secretKey.trim() && !keepSavedSecret)) {
      toast.error("Enter the eSewa sandbox product code and signing secret.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productCode: productCode.trim(),
          secretKey: keepSavedSecret ? undefined : secretKey.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        toast.error(data.error || "Failed to connect eSewa sandbox.");
        return;
      }
      toast.success("eSewa sandbox credentials saved.");
      setIsConnected(true);
      setSecretKey(MASKED_SECRET);
    } catch (error) {
      console.error("eSewa setup failed:", error);
      toast.error("Something went wrong while connecting eSewa.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingPanel />;

  return (
    <Card className="border-slate-200">
      <CardHeader className="border-b border-slate-100 bg-slate-50/50">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#48a842] text-white font-bold">eS</div>
          <div>
            <CardTitle className="text-lg">eSewa Sandbox Integration</CardTitle>
            <CardDescription>Configure eSewa UAT credentials for Nepal-based businesses.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <form onSubmit={handleSave}>
        <CardContent className="space-y-6 pt-6">
          {isConnected ? (
            <Alert className="border-emerald-200 bg-emerald-50 text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <AlertTitle className="font-bold">Sandbox credentials saved</AlertTitle>
              <AlertDescription className="text-emerald-800">
                Payments will use eSewa’s test environment. Use the eSewa UAT test account to complete a test payment.
              </AlertDescription>
            </Alert>
          ) : (
            <Alert className="border-amber-200 bg-amber-50 text-amber-900">
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <AlertTitle className="font-bold">Not connected</AlertTitle>
              <AlertDescription className="text-amber-800">
                Save your eSewa UAT product code and signing secret to enable sandbox payments.
              </AlertDescription>
            </Alert>
          )}
          {currencyCode !== "NPR" && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Set business currency to NPR</AlertTitle>
              <AlertDescription>eSewa sandbox payments can only be used when the business currency is NPR.</AlertDescription>
            </Alert>
          )}
          <div className="space-y-2">
            <Label htmlFor="esewaProductCode">eSewa UAT Product Code</Label>
            <Input
              id="esewaProductCode"
              value={productCode}
              onChange={(event) => setProductCode(event.target.value)}
              placeholder="EPAYTEST"
              className="border-slate-200 bg-white"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="esewaSecretKey">eSewa UAT Signing Secret</Label>
            <div className="relative">
              <Input
                id="esewaSecretKey"
                type={showSecret ? "text" : "password"}
                value={secretKey}
                onChange={(event) => setSecretKey(event.target.value)}
                onClick={() => {
                  if (secretKey === MASKED_SECRET) setSecretKey("");
                }}
                placeholder={isConnected ? "Leave blank to keep the saved secret" : "Enter your eSewa UAT signing secret"}
                className="border-slate-200 bg-white pr-10"
              />
              <button
                type="button"
                onClick={() => setShowSecret(!showSecret)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600"
                aria-label={showSecret ? "Hide eSewa signing secret" : "Show eSewa signing secret"}
              >
                {showSecret ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>
          <p className="text-sm text-muted-foreground">
            The sandbox uses rc-epay.esewa.com.np. Live payments are not enabled by this integration.
            {" "}
            <a href="https://developer.esewa.com.np/pages/Epay" target="_blank" rel="noreferrer" className="underline underline-offset-2">
              View eSewa UAT instructions
            </a>
          </p>
        </CardContent>
        <CardFooter className="flex justify-end border-t border-slate-100 bg-slate-50/50 px-6 py-4">
          <Button type="submit" disabled={saving} className="bg-[#48a842] text-white hover:bg-[#398934]">
            {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving credentials...</> : <><Save className="mr-2 h-4 w-4" />Connect Sandbox</>}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

export default function PaymentSettings({ slug }) {
  const [countryCode, setCountryCode] = useState("");
  const [currencyCode, setCurrencyCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const endpoint = settingsEndpoint("businesses/settings", slug);

  useEffect(() => {
    let active = true;
    async function loadCountry() {
      try {
        const response = await fetch(endpoint, { cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load the business country.");
        if (active) {
          setCountryCode(data.settings?.countryCode || "");
          setCurrencyCode(data.settings?.currencyCode || "");
        }
      } catch (loadError) {
        if (active) setError(loadError.message || "Unable to load the business country.");
      } finally {
        if (active) setLoading(false);
      }
    }
    loadCountry();
    return () => {
      active = false;
    };
  }, [endpoint]);

  if (loading) return <LoadingPanel />;
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Payment settings unavailable</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (countryCode === "NP") return <EsewaSandboxIntegration slug={slug} currencyCode={currencyCode} />;
  if (countryCode === "AU" || countryCode === "US") return <StripeIntegration slug={slug} />;

  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>Unsupported payment region</AlertTitle>
      <AlertDescription>Select Nepal, Australia, or the United States in business preferences.</AlertDescription>
    </Alert>
  );
}
