"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { BriefcaseBusiness, CalendarClock, Check, CheckCircle2, ChevronRight, Clock3, CreditCard, MapPin, Sparkles, Store, Users } from "lucide-react";
import { toast } from "sonner";
import { DashboardMetric, SetupCard } from "@/components/components_vendor/VendorDashboardCards";
import { Button } from "@/components/ui/button";
// import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { SidebarTrigger } from "@/components/ui/sidebar";
import dynamic from "next/dynamic";

const AddService = dynamic(() => import("@/components/modals/AddService"), {
  ssr: false,
});

const AddProfessional = dynamic(() => import("@/components/modals/AddProfessional"), {
  ssr: false,
});

const AddLocation = dynamic(() => import("@/components/modals/AddLocation"), {
  ssr: false,
});
const BusinessHours = dynamic(() => import("@/components/common/BusinessHour"), {
  ssr: false,
});
const AddProfessionalAddon = dynamic(() => import("@/components/modals/AddProfessionalAddon"), {
  ssr: false,
});
export default function VendorPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [roles, setRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(true);
  const [rolesError, setRolesError] = useState("");

  const [showSetupModal, setShowSetupModal] = useState(false);
  const [openAddService, setOpenAddService] = useState(false);
  const [openAddProfessional, setOpenAddProfessional] = useState(false);
  const [openAddLocation, setOpenAddLocation] = useState(false);
  const [openAddAddon, setOpenAddAddon] = useState(false);
  const [addonType, setAddonType] = useState("professional");
  const [openBusinessHours, setOpenBusinessHours] = useState(false);

  const businessBasePath = data?.slug ? `/${data.slug}` : "";

  // ─── Fetch vendor data ────────────────────────────────────────────────────
  const fetchVendorData = async () => {
    setLoading(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/current`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Unable to resolve your business account.");
      setData(json);
      setError("");
    } catch (err) {
      setError(err.message || "Unable to resolve your business account.");
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchVendorData();

    if (searchParams.get("setup") === "step4") {
      setShowSetupModal(true);

      const params = new URLSearchParams(searchParams);
      params.delete("setup");

      router.replace(`/dashboard?${params.toString()}`, { scroll: false });
    }
  }, [searchParams, router]);

  // ─── Fetch professional roles ─────────────────────────────────────────────
  useEffect(() => {
    const fetchRoles = async () => {
      setRolesLoading(true);
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/professional-roles`, { cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Unable to load roles.");
        setRoles(Array.isArray(json) ? json : []);
        setRolesError("");
      } catch (err) {
        setRolesError(err.message || "Unable to load roles.");
      } finally {
        setRolesLoading(false);
      }
    };
    fetchRoles();
  }, []);

  // ─── Derive values from API response ─────────────────────────────────────
  const vendorId = data?.vendorId ?? null;
  const vendor = data?.vendor ?? null;
  const plan = vendor?.plan ?? null;
  const subscription = vendor?.subscription ?? null; // from calculateBusinessSubscription

  const locations = vendor?.locations ?? [];
  const activeLocationCount = subscription?.actualLocationCount ?? locations.filter((l) => l.isActive !== false).length;
  const serviceCount = vendor?.serviceCount;

  // Limits from calculateBusinessSubscription (plan base + addons)
  const locationLimit = subscription?.activeLocationCount ?? plan?.location ?? 0;
  const professionalLimit = subscription?.professionalCount ?? plan?.professional ?? 0;

  // Actual usage
  const actualProfessionals = subscription?.actualProfessionalCount ?? 0;

  // Can add more?
  const canAddProfessional = Boolean(vendorId) && actualProfessionals < professionalLimit;
  const canAddLocation = Boolean(vendorId) && activeLocationCount < locationLimit;
  const hasReachedProfessionalLimit = Boolean(vendorId) && professionalLimit > 0 && !canAddProfessional;
  const hasReachedLocationLimit = Boolean(vendorId) && locationLimit > 0 && !canAddLocation;

  // Expiry date from calculateBusinessSubscription
  const expiryDate = subscription?.expiryDate ?? vendor?.trialEndsAt;

  const formattedExpiryDate = expiryDate
    ? new Date(expiryDate).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "—";
  const selectedLocation = locations.find((l) => l.id === vendor?.defaultLocationId) ?? locations[0] ?? null;

  // ─── Helpers ──────────────────────────────────────────────────────────────
  const scrollToBilling = () => {
    document.getElementById("usage-billing")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const openAddon = (type = "professional") => {
    setAddonType(type);
    setOpenAddAddon(true);
    scrollToBilling();
  };

  const handleSkipSetup = () => {
    setShowSetupModal(false);
    router.replace(businessBasePath);
  };

  const openSetupStep = (stepId) => {
    if (stepId === "availability") {
      setOpenBusinessHours(true);
      return;
    }

    const destinations = {
      services: `${businessBasePath}/services`,
      profile: `${businessBasePath}/settings?tab=business-profile`,
      professionals: `${businessBasePath}/professionals`,
      payments: `${businessBasePath}/settings?tab=tax-charges`,
    };
    if (destinations[stepId]) router.push(destinations[stepId]);
  };

  const setupStepDetails = [
    { id: "account", title: "Create your account", description: "Your account is ready.", icon: CheckCircle2 },
    { id: "services", title: "Add your services", description: "Set up at least one service and its pricing.", icon: Sparkles },
    { id: "profile", title: "Complete business profile", description: "Add your business description, contact details and branding.", icon: Store },
    { id: "professionals", title: "Add professionals", description: "Add at least one active professional to your team.", icon: Users },
    { id: "availability", title: "Set availability", description: "Configure business hours for customer bookings.", icon: Clock3 },
    { id: "payments", title: "Configure payments & taxes", description: "Choose your payment methods and set taxes or charges if applicable.", icon: CreditCard },
  ];

  return (
    <div className="page-content">
      <div className="page-header">
        <div className="page-container">
          {/* ── Header ──────────────────────────────────────────────────────── */}
          <header className="">
            <div className="flex items-start gap-2">
              <SidebarTrigger className="mt-1 md:hidden" />
              <div>
                <h1 className="page-title">Welcome back {vendor?.name ? `, ${vendor.name}` : ""}</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Manage business details, services, professionals, and availability from one place.</p>
              </div>
            </div>
          </header>
        </div>
      </div>
      <div className="page-body pt-3">
        <div className="page-container">
          {/* ── Body ────────────────────────────────────────────────────────── */}
          {loading ? (
            <div className="rounded-lg border border-slate-200 bg-white p-10 text-center text-slate-600 shadow-sm">Loading your business details...</div>
          ) : error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-sm text-red-700">{error}</div>
          ) : vendor ? (
            <>

              {/* Metrics */}
              <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <DashboardMetric icon={BriefcaseBusiness} label="Services" value={serviceCount} tone="blue" />
                <DashboardMetric icon={Users} label="Professionals" value={`${actualProfessionals}/${professionalLimit}`} tone="emerald" />
                <DashboardMetric icon={MapPin} label="Locations" value={`${activeLocationCount}/${locationLimit}`} tone="amber" />
                <DashboardMetric icon={CalendarClock} label={subscription?.subscriptionStatus === "TRIAL_ACTIVE" ? "Trial ends" : "Expires"} value={formattedExpiryDate} detail={vendor?.subscriptionStatus ?? subscription?.subscriptionStatus ?? "—"} />
              </section>

              {vendor.isComplete ? (
                <p className="mt-6 flex items-center gap-2 text-sm font-medium text-emerald-700" role="status">
                  <CheckCircle2 className="size-5" />
                  <span><strong>100%</strong> — Business profile setup complete.</span>
                </p>
              ) : (
                <section className="mt-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm" aria-labelledby="setup-progress-title">
                  <div className="p-5 sm:p-6">
                    <h2 id="setup-progress-title" className="text-xl font-semibold text-slate-950">Welcome to Booksaa!</h2>
                    <p className="mt-1 text-sm text-slate-600">Complete these steps to start accepting bookings.</p>
                    <div className="mt-5 flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-slate-800">Setup progress</p>
                      <p className="text-sm text-slate-600">
                        {vendor.setupProgress?.completed ?? 0} of {vendor.setupProgress?.total ?? setupStepDetails.length} completed
                        <span className="ml-2 font-semibold text-slate-800">{vendor.setupProgress?.percentage ?? 0}%</span>
                      </p>
                    </div>
                    <div
                      className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200"
                      role="progressbar"
                      aria-label="Business setup progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={vendor.setupProgress?.percentage ?? 0}
                    >
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all"
                        style={{ width: `${vendor.setupProgress?.percentage ?? 0}%` }}
                      />
                    </div>
                  </div>
                  <div className="border-t border-slate-100 px-5 sm:px-6">
                    {(vendor.setupProgress?.steps ?? []).map((step) => {
                      const details = setupStepDetails.find((item) => item.id === step.id);
                      if (!details) return null;
                      const Icon = details.icon;

                      return (
                        <button
                          key={step.id}
                          type="button"
                          disabled={step.id === "account"}
                          onClick={() => openSetupStep(step.id)}
                          className="flex w-full items-center gap-3 border-b border-slate-100 py-4 text-left transition-colors hover:bg-slate-50 last:border-b-0 disabled:cursor-default disabled:hover:bg-transparent"
                        >
                          <span className={`flex size-9 shrink-0 items-center justify-center rounded-full ${step.completed ? "bg-emerald-50 text-emerald-700" : "text-slate-500"}`}>
                            {step.completed ? <Check className="size-4" /> : <Icon className="size-4" />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-slate-900">{details.title}</span>
                            <span className="mt-0.5 block text-xs text-slate-600">{details.description}</span>
                          </span>
                          {step.completed ? (
                            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">Done</span>
                          ) : (
                            <ChevronRight className="size-4 shrink-0 text-slate-500" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-slate-600 shadow-sm">No vendor data is available. Please sign in again or contact support.</div>
          )}
        </div>
      </div>

      {/* ── Setup modal ───────────────────────────────────────────────────── */}
      {showSetupModal && (
        <Dialog open={showSetupModal} onOpenChange={setShowSetupModal}>
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>Finish your setup</DialogTitle>
              <p className="mt-2 text-sm text-slate-600">Set up your first service, professional, and business hours now. You can skip this and continue later.</p>
            </DialogHeader>
            <div className="grid gap-4 py-6 md:grid-cols-3">
              <SetupCard
                icon={<Sparkles className="size-5 text-emerald-700" />}
                title="Add service"
                description="Create your first bookable offering."
                onClick={() => {
                  setShowSetupModal(false);
                  setOpenAddService(true);
                }}
              />
              <SetupCard
                icon={<Users className="size-5 text-slate-700" />}
                title="Add professional"
                description={canAddProfessional ? "Invite a team member to your business." : "All professional slots are used."}
                onClick={() => {
                  setShowSetupModal(false);
                  canAddProfessional ? setOpenAddProfessional(true) : scrollToBilling();
                }}
              />
              <SetupCard
                icon={<Clock3 className="size-5 text-slate-700" />}
                title="Business hours"
                description="Define the hours your business is available."
                onClick={() => {
                  setShowSetupModal(false);
                  setOpenBusinessHours(true);
                }}
              />
            </div>
            <DialogFooter className="flex flex-wrap items-center justify-between gap-3">
              <Button variant="secondary" onClick={handleSkipSetup}>
                Skip for now
              </Button>
              <Button onClick={handleSkipSetup}>Continue to dashboard</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      {/* ── Modals ────────────────────────────────────────────────────────── */}
      {openAddService && (
        <AddService
          open={openAddService}
          setAddServiceOpen={setOpenAddService}
          vendorId={vendorId}
          locations={locations}
          locationId={vendor?.defaultLocationId ?? locations[0]?.id}
          onAdded={() => {
            fetchVendorData();
            toast.success("Service added successfully.");
          }}
        />
      )}

      {openAddProfessional && (
        <AddProfessional
          open={openAddProfessional}
          setAddProfessionalOpen={setOpenAddProfessional}
          vendorId={vendorId}
          locationId={vendor?.defaultLocationId ?? locations[0]?.id}
          vendor={vendor}
          roles={roles}
          loading={rolesLoading}
          error={rolesError}
          onAdded={() => {
            fetchVendorData();
            toast.success("Professional added successfully.");
          }}
        />
      )}

      {openAddLocation && (
        <AddLocation
          open={openAddLocation}
          setAddLocationOpen={setOpenAddLocation}
          vendorId={vendorId}
          vendor={vendor}
          onAdded={() => {
            fetchVendorData();
            toast.success("Location added successfully.");
          }}
        />
      )}

      {openAddAddon && <AddProfessionalAddon open={openAddAddon} setAddProfessionalAddonOpen={setOpenAddAddon} type={addonType} />}

      {openBusinessHours && (
        <Dialog open={openBusinessHours} onOpenChange={setOpenBusinessHours}>
          <DialogContent className="sm:max-w-3xl">
            <DialogHeader>
              <DialogTitle>Business hours</DialogTitle>
            </DialogHeader>

            <BusinessHours
              vendorId={vendorId}
              locationId={vendor?.defaultLocationId ?? locations[0]?.id}
              initialHours={vendor?.businessHours ?? []}
              onSaved={() => {
                fetchVendorData();
                toast.success("Business hours saved.");
              }}
            />

            <DialogFooter>
              <Button variant="secondary" onClick={() => setOpenBusinessHours(false)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
