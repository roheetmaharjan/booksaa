"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {} from "lucide-react";
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Globe, Copy, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toBusinessSlug } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PhoneNumberInput } from "@/components/common/PhoneNumber";

const BusinessLocation = dynamic(() => import("@/components/common/BusinessLocation"), { ssr: false });

const initialForm = {
  firstname: "",
  lastname: "",
  email: "",
  phone: "",
  password: "",
  confirmPassword: "",
  name: "",
  categoryId: "",
  planId: "",
};

const steps = [
  { title: "Account", subtitle: "User credential" },
  { title: "Business", subtitle: "Business Name & Addesss" },
  { title: "Location", icon: MapPin },
  { title: "Service", subtitle: "First bookable service" },
];

const daysOfWeek = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const initialSetup = {
  service: { name: "", description: "", price: "", duration: "" },
  professional: { name: "", email: "", phone: "", roleId: "", status: "ACTIVE" },
  businessHours: daysOfWeek.map((day) => ({
    day,
    isOpen: false,
    openTime: "09:00",
    closeTime: "17:00",
  })),
};

function money(value) {
  return Number(value || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function BusinessSignupPage() {
  const searchParams = useSearchParams();
  const [form, setForm] = useState(initialForm);
  const [subscriptionCounts, setSubscriptionCounts] = useState({
    professionals: 1,
    locations: 1,
  });
  const [locationData, setLocationData] = useState({});
  const [categories, setCategories] = useState([]);
  const [plans, setPlans] = useState([]);
  const [formsAddOn, setFormsAddOn] = useState(null);
  const [formsAddonEnabled, setFormsAddonEnabled] = useState(false);
  const [setup, setSetup] = useState(initialSetup);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [emailChecking, setEmailChecking] = useState(false);
  const [step, setStep] = useState(1);
  const [copied, setCopied] = useState(false);
  const [signupComplete, setSignupComplete] = useState(false);
  const [signupEmail, setSignupEmail] = useState("");
  const [activationEmailSent, setActivationEmailSent] = useState(true);
  const [resendingActivation, setResendingActivation] = useState(false);

  useEffect(() => {
    async function loadOptions() {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/business-signup`);
        if (!res.ok) throw new Error("Unable to load signup options.");

        const options = await res.json();
        const nextPlans = options.plans || [];
        const requestedPlan = searchParams.get("planId");
        const requestedProfessionals = Math.max(1, Number(searchParams.get("professionals")) || 1);
        const requestedLocations = Math.max(1, Number(searchParams.get("locations")) || 1);

        setCategories(options.categories || []);
        setPlans(nextPlans);
        setFormsAddOn(options.addOns?.find((addOn) => addOn.key === "forms") || null);
        setSubscriptionCounts({
          professionals: requestedProfessionals,
          locations: requestedLocations,
        });
        setForm((prev) => ({
          ...prev,
          planId: requestedPlan && nextPlans.some((p) => p.id === requestedPlan) ? requestedPlan : nextPlans[0]?.id || "",
        }));
      } catch (error) {
        toast.error(error.message);
      } finally {
        setLoading(false);
      }
    }

    loadOptions();
  }, [searchParams]);

  const selectedPlan = useMemo(() => plans.find((p) => p.id === form.planId), [plans, form.planId]);
  const businessSlugPreview = form.name ? toBusinessSlug(form.name) : "";

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setErrors((prev) => ({ ...prev, [name]: "" }));
  };
  const handlePhoneChange = (value) => {
    setForm((prev) => ({ ...prev, phone: value }));
    setErrors((prev) => ({ ...prev, phone: "" }));
  };

  const checkEmailAvailability = useCallback(async () => {
    const email = form.email.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;

    try {
      setEmailChecking(true);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/business-signup?email=${encodeURIComponent(email)}`);
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Unable to validate email.");

      if (data.exists) {
        setErrors((prev) => ({ ...prev, email: "Email already exists." }));
        return false;
      }

      setErrors((prev) => ({
        ...prev,
        email: prev.email === "Email already exists." ? "" : prev.email,
      }));
      return true;
    } catch (error) {
      toast.error(error.message);
      return false;
    } finally {
      setEmailChecking(false);
    }
  }, [form.email]);

  const handleLocationChange = useCallback((data) => {
    setLocationData(data);
    setErrors((prev) => ({ ...prev, location: "" }));
  }, []);

  const validateStep = (targetStep = step) => {
    const nextErrors = {};

    if (targetStep === 1) {
      if (!form.firstname.trim()) nextErrors.firstname = "First name is required.";
      if (!form.lastname.trim()) nextErrors.lastname = "Last name is required.";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) nextErrors.email = "Enter a valid email address.";
      if (form.password.length < 8) nextErrors.password = "Use at least 8 characters.";
      if (form.password !== form.confirmPassword) nextErrors.confirmPassword = "Passwords do not match.";
    }

    if (targetStep === 2) {
      if (!form.name.trim()) nextErrors.name = "Business name is required.";
      if (!form.categoryId) nextErrors.categoryId = "Choose a category.";
      if (!form.planId) nextErrors.planId = "Choose a plan.";
    }

    if (targetStep === 3) {
      const lf = locationData?.locationForm || {};
      if (!lf.address || !lf.city || !lf.postal_code || !lf.country || !lf.state) nextErrors.location = "Search and confirm your full business location.";
      if (!lf.offerAtBusiness && !lf.offerAtClient) nextErrors.locationOption = "Select where you offer services.";
    }

    if (targetStep === 4) {
      if (!setup.service.name.trim()) nextErrors.serviceName = "Service name is required.";
      if (setup.service.price === "" || !Number.isFinite(Number(setup.service.price)) || Number(setup.service.price) < 0) {
        nextErrors.servicePrice = "Enter a valid service price.";
      }
      if (!Number.isInteger(Number(setup.service.duration)) || Number(setup.service.duration) < 1) {
        nextErrors.serviceDuration = "Duration must be at least one minute.";
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const nextStep = async () => {
    if (!validateStep(step)) return;
    if (step === 1 && !(await checkEmailAvailability())) return;
    setStep((s) => Math.min(s + 1, 4));
  };

  const previousStep = () => {
    setErrors({});
    setStep((s) => Math.max(s - 1, 1));
  };
  const businessBaseUrl = typeof window !== "undefined" ? window.location.origin : "";

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!validateStep(1) || !validateStep(2) || !validateStep(3) || !validateStep(4)) return;
    if (!(await checkEmailAvailability())) {
      setStep(1);
      return;
    }

    const lf = locationData.locationForm;
    const professionalEntered = setup.professional.name || setup.professional.email || setup.professional.phone || setup.professional.roleId;

    const payload = {
      firstname: form.firstname.trim(),
      lastname: form.lastname.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      password: form.password,
      name: form.name.trim(),
      categoryId: form.categoryId,
      planId: form.planId,
      formsAddonEnabled,
      address: lf.address,
      city: lf.city,
      postal_code: lf.postal_code,
      country: lf.country,
      state: lf.state,
      latitude: lf.latitude || null,
      longitude: lf.longitude || null,
      offerAtBusiness: !!lf.offerAtBusiness,
      offerAtClient: !!lf.offerAtClient,
      travelFee: locationData.travelFee || 0,
      maxTravelDistance: locationData.maxDistance || 5,
      subscriptionProfessionalLimit: subscriptionCounts.professionals,
      subscriptionLocationLimit: subscriptionCounts.locations,
      setup: {
        services: [{
          ...setup.service,
          name: setup.service.name.trim(),
          description: setup.service.description.trim(),
          price: Number(setup.service.price),
          duration: Number(setup.service.duration),
        }],
        professionals: professionalEntered ? [setup.professional] : [],
        businessHours: setup.businessHours.filter((h) => h.isOpen),
      },
    };

    try {
      setSubmitting(true);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/business-signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok && !data.accountCreated) throw new Error(data.error || "Unable to create business account.");

      setSignupEmail(data.email || payload.email);
      setActivationEmailSent(Boolean(data.emailSent));
      setSignupComplete(true);
      if (data.emailSent) {
        toast.success("Activation link sent. Your business is pending email verification.");
      } else {
        toast.error(data.error || "Your business was created, but the activation email could not be sent.");
      }
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSubmitting(false);
    }
  };

  const resendActivationLink = async () => {
    try {
      setResendingActivation(true);
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/auth/business-activation/resend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: signupEmail }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to resend the activation email.");
      setActivationEmailSent(true);
      toast.success("Activation link sent.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setResendingActivation(false);
    }
  };

  return (
    <div className="w-full mx-auto max-w-[1100px] z-10 relative">
      <div className="mx-auto w-full flex flex-row rounded-2xl shadow-sm outline-offset-8 overflow-hidden outline-8 outline-slate-100/10">
        {/* ── Sidebar ── */}
        <aside className="flex flex-col bg-gray-50 min-w-[250px] p-4">
          {/* Step indicators */}
          <div className="px-3 py-5 sm:px-3">
            <div className="flex flex-col gap-6 flex-wrap items-start">
              {steps.map((item, index) => {
                const stepNumber = index + 1;
                const active = step === stepNumber;
                const complete = step > stepNumber;

                return (
                  <div key={item.title} className="flex min-w-[132px] flex-1 items-center gap-3">
                    <div className={`flex h-9 w-9 items-center justify-center rounded-md border ${complete ? "border-primary bg-primary text-slate-700" : active ? "border-primary bg-primary text-slate-800" : "border-slate-200 bg-white text-slate-800"}`}>{complete ? <Check className="h-4 w-4" /> : <span className="text-sm font-semibold">{stepNumber}</span>}</div>
                    <div>
                      <p className="text-xs uppercase font-semibold text-slate-700">{item.title}</p>
                      <p className="text-xs text-slate-700">{item.subtitle}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
        {/* ── Main form ── */}
        <section className="min-h-[calc(100vh-200px)] w-full flex-1">
          <Card className="rounded-none h-full shadow-none">
            <CardContent className="p-0 h-full">
              {signupComplete ? (
                <div className="flex min-h-[calc(100vh-200px)] items-center justify-center px-5 py-10 sm:px-8">
                  <div className="max-w-lg text-center">
                    <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
                    <h2 className="mt-4 text-2xl font-bold text-slate-900">Check your email to activate your business</h2>
                    <p className="mt-3 text-slate-600">
                      {activationEmailSent ? "We sent an activation link to" : "Your business is pending activation. We couldn't send an activation link to"}{" "}
                      <strong>{signupEmail}</strong>. Your account will remain pending until you activate it.
                    </p>
                    <p className="mt-2 text-sm text-slate-500">The link expires in 24 hours. Check your spam folder if it isn't in your inbox.</p>
                    <Button className="mt-6" type="button" onClick={resendActivationLink} disabled={resendingActivation}>
                      {resendingActivation && <Loader2 className="h-4 w-4 animate-spin" />}
                      Resend activation link
                    </Button>
                  </div>
                </div>
              ) : (
              <form onSubmit={handleSubmit} className="px-5 py-6 sm:px-8 h-full">
                {loading ? (
                  <div className="flex h-80 items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-slate-500" />
                  </div>
                ) : (
                  <div className="max-w-3xl mx-auto w-full h-full">
                    <div className="py-3 flex flex-col w-full h-full">
                      {/* Step 1 */}
                      {step === 1 && (
                        <div className="space-y-3">
                          <div className="mb-8">
                            <h2 className="text-2xl font-bold">Create an account</h2>
                            <p className="mt-1 text-sm text-slate-500">A quick setup for a smoother booking experience</p>
                          </div>
                          <div className="grid gap-4 sm:grid-cols-2 mt-3">
                            <Field label="First name" id="firstname" error={errors.firstname}>
                              <Input id="firstname" name="firstname" value={form.firstname} onChange={handleChange} />
                            </Field>
                            <Field label="Last name" id="lastname" error={errors.lastname}>
                              <Input id="lastname" name="lastname" value={form.lastname} onChange={handleChange} />
                            </Field>
                            <Field label="Email" id="email" error={errors.email}>
                              <Input id="email" name="email" type="email" value={form.email} onBlur={checkEmailAvailability} onChange={handleChange} />
                              {emailChecking && <p className="text-sm text-slate-500">Checking email...</p>}
                            </Field>
                            <Field label="Phone" id="phone" error={errors.email}>
                              <PhoneNumberInput id="phone" name="phone" autoComplete="tel" value={form.phone} onChange={handlePhoneChange} defaultCountry="NP" placeholder="Phone number" />

                              {/* <Input id="phone" name="phone" value={form.phone} onChange={handleChange} /> */}
                            </Field>
                            <Field label="Password" id="password" error={errors.password}>
                              <Input id="password" name="password" type="password" value={form.password} onChange={handleChange} />
                            </Field>
                            <Field label="Confirm password" id="confirmPassword" error={errors.confirmPassword}>
                              <Input id="confirmPassword" name="confirmPassword" type="password" value={form.confirmPassword} onChange={handleChange} />
                            </Field>
                          </div>
                        </div>
                      )}

                      {/* Step 2 */}
                      {step === 2 && (
                        <div className="space-y-3">
                          <div>
                            <h2 className="text-2xl font-bold">Business details</h2>
                            <p className="mt-1 text-sm text-slate-500">Match the admin business setup, with plan-based trial activation.</p>
                          </div>
                          <div className="grid gap-4">
                            <Field label="Business name" id="name" error={errors.name}>
                              <Input id="name" name="name" value={form.name} onChange={handleChange} />
                            </Field>

                            <div className="space-y-2">
                              <label className="text-sm font-medium text-slate-700">Your business URL</label>

                              <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5">
                                <Globe className="h-4 w-4 shrink-0 text-slate-400" />

                                <>
                                  <p className="min-w-0 flex-1 break-all text-sm">
                                    <span className="text-slate-500">{businessBaseUrl}/</span>
                                    <span className="font-medium text-slate-900">{businessSlugPreview}</span>
                                  </p>

                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await navigator.clipboard.writeText(`${businessBaseUrl}/${businessSlugPreview}`);
                                        setCopied(true);
                                        setTimeout(() => setCopied(false), 2000);
                                      } catch (error) {
                                        console.error("Failed to copy business URL:", error);
                                      }
                                    }}
                                    className="shrink-0 rounded-md p-2 text-slate-500 hover:bg-slate-200"
                                    aria-label={copied ? "Copied business URL" : "Copy business URL"}
                                  >
                                    {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                                  </button>
                                </>
                              </div>

                              <p className="text-xs text-slate-500">Customers can use this link to book your services.</p>
                            </div>
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                              <Field label="Category" id="categoryId" error={errors.categoryId}>
                                <Select value={form.categoryId} onValueChange={(value) => setForm((prev) => ({ ...prev, categoryId: value }))}>
                                  <SelectTrigger id="categoryId">
                                    <SelectValue placeholder="Select category" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {categories.map((category) => (
                                      <SelectItem key={category.id} value={category.id}>
                                        {category.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </Field>
                              <Field label="Plan" id="planId" error={errors.planId}>
                                <Select value={form.planId} onValueChange={(value) => setForm((prev) => ({ ...prev, planId: value }))}>
                                  <SelectTrigger id="planId">
                                    <SelectValue placeholder="Select plan" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {plans.map((plan) => (
                                      <SelectItem key={plan.id} value={plan.id}>
                                        {plan.name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </Field>
                            </div>
                            {formsAddOn && <label className="flex items-start gap-3 rounded-lg border p-4">
                              <input type="checkbox" className="mt-1" checked={formsAddonEnabled} onChange={(event) => setFormsAddonEnabled(event.target.checked)} />
                              <span>
                                <span className="block font-medium">Enable Forms {formsAddOn.isFree ? "(Free)" : `($${Number(formsAddOn.monthlyPrice).toFixed(2)}/month)`}</span>
                                <span className="mt-1 block text-sm text-slate-500">
                                  {formsAddOn.isFree ? "Create your business Forms workspace during registration." : "Choose Forms now; you will confirm the prorated charge and add a payment method after creating your account."}
                                </span>
                              </span>
                            </label>}
                          </div>
                        </div>
                      )}

                      {/* Step 3 */}
                      {step === 3 && (
                        <div className="space-y-3">
                          <div>
                            <h2 className="text-2xl font-bold">Primary location</h2>
                            <p className="mt-1 text-sm text-slate-500">Search your address and confirm where customers can book you.</p>
                          </div>
                          <BusinessLocation onDataChange={handleLocationChange} />
                          {(errors.location || errors.locationOption) && <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{errors.location || errors.locationOption}</div>}
                        </div>
                      )}

                      {/* Step 4 */}
                      {step === 4 && (
                        <div className="space-y-5">
                          <div>
                            <h2 className="text-2xl font-bold">Add your first service</h2>
                            <p className="mt-1 text-sm text-slate-500">Add the service customers can book. You can add more services later.</p>
                          </div>
                          <Field label="Service name" id="serviceName" error={errors.serviceName}>
                            <Input
                              id="serviceName"
                              value={setup.service.name}
                              onChange={(event) => {
                                setSetup((current) => ({ ...current, service: { ...current.service, name: event.target.value } }));
                                setErrors((current) => ({ ...current, serviceName: "" }));
                              }}
                              required
                            />
                          </Field>
                          <Field label="Description" id="serviceDescription" error={errors.serviceDescription}>
                            <Textarea
                              id="serviceDescription"
                              value={setup.service.description}
                              onChange={(event) => setSetup((current) => ({ ...current, service: { ...current.service, description: event.target.value } }))}
                              className="min-h-24"
                              placeholder="Describe what this service includes (optional)"
                            />
                          </Field>
                          <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Price" id="servicePrice" error={errors.servicePrice}>
                              <Input
                                id="servicePrice"
                                type="number"
                                min="0"
                                step="0.01"
                                value={setup.service.price}
                                onChange={(event) => {
                                  setSetup((current) => ({ ...current, service: { ...current.service, price: event.target.value } }));
                                  setErrors((current) => ({ ...current, servicePrice: "" }));
                                }}
                                required
                              />
                            </Field>
                            <Field label="Duration (minutes)" id="serviceDuration" error={errors.serviceDuration}>
                              <Input
                                id="serviceDuration"
                                type="number"
                                min="1"
                                step="1"
                                value={setup.service.duration}
                                onChange={(event) => {
                                  setSetup((current) => ({ ...current, service: { ...current.service, duration: event.target.value } }));
                                  setErrors((current) => ({ ...current, serviceDuration: "" }));
                                }}
                                required
                              />
                            </Field>
                          </div>
                        </div>
                      )}

                      {/* Navigation */}
                      <div className="mt-auto flex flex-row gap-3 w-full justify-between">
                        <Button type="button" variant="outline" onClick={previousStep} disabled={step === 1 || submitting}>
                          <ArrowLeft className="h-4 w-4" />
                          Previous
                        </Button>
                        {step < 4 ? (
                          <Button type="button" onClick={nextStep}>
                            Continue
                            <ArrowRight className="h-4 w-4" />
                          </Button>
                        ) : (
                          <Button type="submit" disabled={submitting}>
                            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                            Start free trial
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </form>
              )}
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}

/* ─── Number Picker ──────────────────────────────────────────────────────────── */

// function NumberPicker({ label, value, onChange }) {
//   const decrement = () => onChange(Math.max(1, value - 1));
//   const increment = () => onChange(value + 1);

//   return (
//     <div className="flex items-center justify-between gap-4">
//       <p className="text-sm font-semibold text-slate-800 flex-1">{label}</p>
//       <div className="flex items-center gap-2">
//         <button
//           type="button"
//           onClick={decrement}
//           disabled={value <= 1}
//           className="h-9 w-9 rounded-lg border border-slate-200 bg-white shadow-sm text-slate-600 text-lg font-medium
//             hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed transition"
//         >
//           −
//         </button>
//         <div className="min-w-[3rem] h-9 flex items-center justify-center rounded-lg border border-slate-200 bg-white font-semibold text-sm text-slate-900 px-3">{value}</div>
//         <button
//           type="button"
//           onClick={increment}
//           className="h-9 w-9 rounded-lg border border-slate-200 bg-white shadow-sm text-slate-600 text-lg font-medium
//             hover:bg-slate-50 transition"
//         >
//           +
//         </button>
//       </div>
//     </div>
//   );
// }

/* ─── Field ──────────────────────────────────────────────────────────────────── */

function Field({ label, id, error, children }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="text-xs text-red-600">* {error}</p>}
    </div>
  );
}

/* ─── Plan Stat ──────────────────────────────────────────────────────────────── */

// function PlanStat({ label, value }) {
//   return (
//     <div>
//       <p className="text-xs uppercase text-slate-500">{label}</p>
//       <p className="mt-1 text-sm font-semibold text-slate-950">{value}</p>
//     </div>
//   );
// }
