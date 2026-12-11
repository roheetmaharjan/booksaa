"use client";
import { UsersLayout } from "@/app/admin/layout";
import Loading from "@/components/common/Loading";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { validateForm } from "@/utils/formValidator";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Select, SelectTrigger, SelectValue, SelectGroup, SelectContent, SelectItem } from "@/components/ui/select";
import ServiceList from "@/components/common/ServiceList";
import ProfessionalList from "@/components/common/ProfessionalList";
import BusinessHours from "@/components/common/BusinessHour";
import UsageAndBilling from "@/components/common/UsageAndBilling";
import BusinessAddOns from "@/components/admin/BusinessAddOns";
import BusinessFormsPanel from "@/components/admin/BusinessFormsPanel";
import AddLocation from "@/components/modals/AddLocation";
import AddProfessional from "@/components/modals/AddProfessional";
import AddProfessionalAddon from "@/components/modals/AddProfessionalAddon";
import { CameraIcon, InfoIcon, PenIcon } from "@phosphor-icons/react";
import { Card, CardContent, CardHeader, CardTitle, CardFooter, CardDescription } from "@/components/ui/card";
import Link from "next/link";
import { ArrowLeft, Mail, MapPin, Plus, Send } from "lucide-react";
import {
  StatusBadge,
  Initials,
  DetailItem,
  DetailList,
  Stat,
  PageLoader,
  ScrollTabs,
  ComingSoon,
} from "@/components/components_admin/AdminUI";

const emptyOwner = { firstname: "", lastname: "", email: "" };

const initialForm = {
  user: emptyOwner,
  name: "",
  phone: "",
  location: "",
  planId: "",
  categoryId: "",
  status: "",
  image: "",
  joinedAt: "",
  cancellation_policy: "",
  trialEndsAt: "",
  subscriptionLocationLimit: "",
  subscriptionProfessionalLimit: "",
};

function normalizeBusinessForm(data) {
  return {
    ...initialForm,
    ...data,
    user: {
      ...emptyOwner,
      ...(data?.user || {}),
    },
  };
}

export default function EditVendor() {
  const { id } = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [form, setForm] = useState(initialForm);
  const [activeTab, setActiveTab] = useState(searchParams.get("tab") || "detail");
  const [loading, setLoading] = useState(true);
  const [formErrors, setFormErrors] = useState({});
  const [categories, setCategories] = useState([]);
  const [plans, setPlans] = useState([]);
  const [roles, setRoles] = useState([]); // ← added
  const [rolesLoading, setRolesLoading] = useState(false); // ← added
  const [openAddLocation, setAddLocationOpen] = useState(false);
  const [openAddProfessional, setAddProfessionalOpen] = useState(false);
  const [openAddProfessionalAddon, setAddProfessionalAddonOpen] = useState(false);
  const [addonType, setAddonType] = useState("professional");
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const [isEditing, setIsEditing] = useState(false);

  const selectedPlan = plans.find((p) => p.id === form?.planId) || null;

  // Derived limits — fall back to plan if subscription column is empty
  const locationLimit = Number(form?.subscriptionLocationLimit) || Number(selectedPlan?.location) || 1;
  const professionalLimit = Number(form?.subscriptionProfessionalLimit) || Number(selectedPlan?.professional) || 1;

  const displayLocations = (() => {
    if (!form?.locations) return [];
    if (locationLimit === 1) {
      const def = form.locations.find((l) => l.isDefault);
      return def ? [def] : [form.locations[0]];
    }
    return form.locations;
  })();

  const validationRules = {
    name: { required: true, message: "Business name is required" },
    categoryId: { required: true, message: "Category is required" },
    planId: { required: true, message: "Plan is required" },
  };

  // ── Sync active tab from URL ────────────────────────────────────────────────
  useEffect(() => {
    setActiveTab(searchParams.get("tab") || "detail");
  }, [searchParams]);

  // ── Fetch categories, plans, roles ─────────────────────────────────────────
  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/categories`);
        if (!res.ok) throw new Error("Failed to fetch categories");
        const data = await res.json();
        setCategories(data.categories || data);
      } catch (error) {
        console.error("Failed to fetch categories:", error);
        setCategories([]);
      }
    };

    const fetchPlans = async () => {
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/plans`);
        if (!res.ok) throw new Error("Failed to fetch plans");
        const data = await res.json();
        setPlans(data.plans || data);
      } catch (error) {
        console.error("Failed to fetch plans:", error);
        setPlans([]);
      }
    };

    const fetchRoles = async () => {
      try {
        setRolesLoading(true);
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/professional-roles`);
        if (!res.ok) throw new Error("Failed to fetch roles");
        const data = await res.json();
        setRoles(data.roles || data);
      } catch (error) {
        console.error("Failed to fetch roles:", error);
        setRoles([]);
      } finally {
        setRolesLoading(false);
      }
    };

    fetchCategories();
    fetchPlans();
    fetchRoles();
  }, []);

  // ── Fetch business ─────────────────────────────────────────────────────────
  useEffect(() => {
    const url = selectedLocationId ? `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${id}?locationId=${selectedLocationId}` : `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${id}`;

    setLoading(true);
    fetch(url)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to fetch business");
        return data;
      })
      .then((data) => {
        setForm(normalizeBusinessForm(data));
        if (data?.selectedLocationId && !selectedLocationId) {
          setSelectedLocationId(data.selectedLocationId);
        }
        setLoading(false);
      })
      .catch((err) => {
        setForm(null);
        setLoading(false);
        toast.error(err.message);
      });
  }, [id, selectedLocationId]);

  // ── Helpers ────────────────────────────────────────────────────────────────
  const refreshBusiness = (locationId = selectedLocationId) => {
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${form.id}?locationId=${locationId}`)
      .then((res) => res.json())
      .then((data) => setForm(normalizeBusinessForm(data)));
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (["firstname", "lastname"].includes(name)) {
      setForm((prev) => ({
        ...prev,
        user: { ...(prev.user || emptyOwner), [name]: value },
      }));
    } else {
      setForm((prev) => ({ ...prev, [name]: value }));
    }
  };

  const handleResend = async (vendorId) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/resend-activation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vendorId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || "Failed to resend activation link");
      toast.success(data.message);
    } catch (error) {
      toast.error(error.message);
    }
  };
  const handleDetailSubmit = async (e) => {
    e.preventDefault();

    const errors = validateForm(form, validationRules);
    setFormErrors(errors);

    if (Object.keys(errors).length > 0) return;

    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });

    if (res.ok) {
      toast.success("Business updated successfully!");

      // Switch back to view mode
      setIsEditing(false);
    } else {
      toast.error("Failed to update business");
    }
  };

  const ownerEmail = form?.user?.email || "";


  const statusBadge = <StatusBadge status={form?.status} fallback={null} />;

  return (
    <UsersLayout>
      <Link
        href="/admin/businesses"
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to businesses
      </Link>

      {loading ? (
        <PageLoader label="Loading business..." />
      ) : !form ? (
        <ComingSoon title="Business not found" description="This business may have been removed." />
      ) : (
        <>
          {/* ── Header ── */}
          <Card className="mb-6 bg-white shadow-sm">
            <CardContent className="space-y-6 p-5 sm:p-6">
              <div className="flex flex-col gap-5 md:flex-row md:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <div className="relative shrink-0">
                    {form.image ? (
                      <img
                        src={form.image}
                        alt={`${form.name} Image`}
                        className="h-20 w-20 rounded-xl border object-cover sm:h-24 sm:w-24"
                      />
                    ) : (
                      <Initials name={form.name} className="h-20 w-20 rounded-xl text-3xl sm:h-24 sm:w-24" />
                    )}
                    <Button
                      type="button"
                      aria-label="Change image"
                      className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white p-0 shadow-sm"
                    >
                      <CameraIcon />
                    </Button>
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{form.name}</h1>
                      {statusBadge}
                    </div>
                    <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                      <Mail className="h-3.5 w-3.5 shrink-0" />
                      {ownerEmail || "-"}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  {form.locations?.length > 0 && (
                    <div className="w-full sm:w-60">
                      <Select value={selectedLocationId} onValueChange={setSelectedLocationId}>
                        <SelectTrigger className="bg-white">
                          <SelectValue placeholder="Select location" />
                        </SelectTrigger>
                        <SelectContent>
                          {form.locations.map((location) => (
                            <SelectItem key={location.id} value={location.id}>
                              {location.name || location.address}
                              {location.isDefault ? " (Default)" : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <Button onClick={() => handleResend(form.id)}>
                    <Send />
                    Send Activation Link
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-4 gap-y-5 border-t pt-5 sm:grid-cols-3 xl:grid-cols-6">
                <Stat label="Joined Date">{form.joinedAt || "-"}</Stat>
                <Stat label="Trial Ends On">{form.trialEndsAt || "-"}</Stat>
                <Stat label="Profile Completed">{form.isCompleted ? "Yes" : "No"}</Stat>
                <Stat label="Status">{form.status ? statusBadge : "-"}</Stat>
                <Stat label="User">
                  {`${form.user?.firstname || ""} ${form.user?.lastname || ""}`.trim() || "-"}
                </Stat>
                <Stat label="Phone">
                  {form.locations?.find((l) => l.id === selectedLocationId)?.phone || form.phone || "-"}
                </Stat>
              </div>
            </CardContent>
          </Card>

          {/* ── Tabs ── */}
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <ScrollTabs className="mb-4">
              <TabsList className="bg-slate-100">
                <TabsTrigger value="detail">Business Profile</TabsTrigger>
                <TabsTrigger value="services">Services</TabsTrigger>
                <TabsTrigger value="professionals">Professionals</TabsTrigger>
                <TabsTrigger value="photos">Photos</TabsTrigger>
                <TabsTrigger value="reviews">Reviews</TabsTrigger>
                <TabsTrigger value="businesshours">Business Hours</TabsTrigger>
                <TabsTrigger value="location">Business Location</TabsTrigger>
                <TabsTrigger value="usage">Usage & Add-ons</TabsTrigger>
                <TabsTrigger value="addons">Add-ons</TabsTrigger>
                <TabsTrigger value="forms">Forms</TabsTrigger>
              </TabsList>
            </ScrollTabs>

            {/* Detail */}
            <TabsContent value="detail" className="mt-0">
              {!isEditing ? (
                <Card className="bg-white shadow-sm">
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b px-5 py-4 sm:px-6">
                    <div>
                      <CardTitle className="text-base">Business Details</CardTitle>
                      <CardDescription className="mt-1">Public profile information for this business.</CardDescription>
                    </div>
                    {!isEditing && (
                      <Button variant="outline" size="sm" onClick={() => setIsEditing(true)}>
                        <PenIcon />
                        Edit
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="px-5 py-2 sm:px-6">
                    <DetailList>
                      <DetailItem label="Business Name">{form.name || "-"}</DetailItem>
                      <DetailItem label="Category">
                        {categories.find((c) => c.id === form.categoryId)?.name || "-"}
                      </DetailItem>
                      <DetailItem label="Plan">{plans.find((p) => p.id === form.planId)?.name || "-"}</DetailItem>
                      <DetailItem label="Description">
                        <span className="whitespace-pre-wrap">{form.description || "-"}</span>
                      </DetailItem>
                      <DetailItem label="Cancellation Policy">
                        <span className="whitespace-pre-wrap">{form.cancellation_policy || "-"}</span>
                      </DetailItem>
                    </DetailList>
                  </CardContent>
                </Card>
              ) : (
                <form onSubmit={handleDetailSubmit}>
                  <Card className="bg-white shadow-sm">
                    <CardHeader className="border-b px-5 py-4 sm:px-6">
                      <CardTitle className="text-base">Business Details</CardTitle>
                      <CardDescription>Update the business profile. Fields marked * are required.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-5 px-5 py-6 sm:px-6">
                      <div className="grid gap-5 md:grid-cols-3">
                        <div className="grid gap-2">
                          <Label htmlFor="business-name">
                            Business Name <span className="text-red-500">*</span>
                          </Label>
                          <Input
                            id="business-name"
                            name="name"
                            value={form.name || ""}
                            onChange={handleChange}
                            placeholder="Business Name"
                          />
                          {formErrors.name && <p className="text-sm text-red-500">{formErrors.name}</p>}
                        </div>
                        <div className="grid gap-2">
                          <Label>
                            Category <span className="text-red-500">*</span>
                          </Label>
                          <Select
                            value={form.categoryId}
                            onValueChange={(value) => setForm((prev) => ({ ...prev, categoryId: value }))}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select Category" />
                            </SelectTrigger>
                            <SelectContent>
                              {categories.length === 0 ? (
                                <SelectItem value="no-category">No categories found.</SelectItem>
                              ) : (
                                categories.map((c) => (
                                  <SelectItem key={c.id} value={c.id}>
                                    {c.name}
                                  </SelectItem>
                                ))
                              )}
                            </SelectContent>
                          </Select>
                          {formErrors.categoryId && <p className="text-sm text-red-500">{formErrors.categoryId}</p>}
                        </div>
                        <div className="grid gap-2">
                          <Label>
                            Plan <span className="text-red-500">*</span>
                          </Label>
                          <Select
                            value={form.planId}
                            onValueChange={(value) => setForm((prev) => ({ ...prev, planId: value }))}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select Plan" />
                            </SelectTrigger>
                            <SelectContent>
                              {plans.length === 0 ? (
                                <SelectItem value="no-plans">No plans found.</SelectItem>
                              ) : (
                                plans.map((p) => (
                                  <SelectItem key={p.id} value={p.id}>
                                    {p.name}
                                  </SelectItem>
                                ))
                              )}
                            </SelectContent>
                          </Select>
                          {formErrors.planId && <p className="text-sm text-red-500">{formErrors.planId}</p>}
                        </div>
                      </div>
                      <div className="grid gap-5 lg:grid-cols-2">
                        <div className="grid gap-2">
                          <Label htmlFor="business-description">Description</Label>
                          <Textarea
                            id="business-description"
                            name="description"
                            value={form.description || ""}
                            onChange={handleChange}
                            className="min-h-48"
                          />
                        </div>
                        <div className="grid gap-2">
                          <Label htmlFor="business-cancellation">Cancellation Policy</Label>
                          <Textarea
                            id="business-cancellation"
                            name="cancellation_policy"
                            value={form.cancellation_policy || ""}
                            onChange={handleChange}
                            className="min-h-48"
                          />
                        </div>
                      </div>
                    </CardContent>
                    <CardFooter className="justify-end gap-2 border-t px-5 py-4 sm:px-6">
                      <Button type="button" variant="outline" onClick={() => setIsEditing(false)}>
                        Cancel
                      </Button>
                      <Button type="submit">Save</Button>
                    </CardFooter>
                  </Card>
                </form>
              )}
            </TabsContent>

            {/* Services */}
            <TabsContent value="services" className="mt-0">
              <ServiceList vendorId={form.id} locationId={selectedLocationId} />
            </TabsContent>

            {/* Location */}
            <TabsContent value="location" className="mt-0 space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                {displayLocations.length >= locationLimit ? (
                  <Alert className="max-w-xl border-amber-200 bg-amber-50 text-amber-900">
                    <InfoIcon className="!top-[12px] text-amber-900" />
                    <AlertTitle className="mb-0">
                      Your current plan only allows {locationLimit} location{locationLimit > 1 ? "s" : ""}; all slots are used.
                    </AlertTitle>
                  </Alert>
                ) : (
                  <Button onClick={() => setAddLocationOpen(true)}>
                    <Plus />
                    Add Business Location
                  </Button>
                )}
              </div>
              {displayLocations.length > 0 ? (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {displayLocations.map((location) => (
                    <Card key={location.id} className="bg-white shadow-sm">
                      <CardHeader className="pb-3">
                        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                          <MapPin className="h-4 w-4 text-muted-foreground" />
                          {location.name || "Location"}
                          {location.isDefault && (
                            <Badge variant="secondary" className="shadow-none">
                              Default
                            </Badge>
                          )}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-1 text-sm text-muted-foreground">
                        <p className="text-foreground">{location.address}</p>
                        <p>Phone: {location.phone || "-"}</p>
                        <p className={location.isActive ? "font-medium text-emerald-700" : ""}>
                          {location.isActive ? "Active" : "Inactive"}
                        </p>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              ) : (
                <ComingSoon
                  title="No Business Location added"
                  description="You haven't added a business location yet."
                />
              )}
            </TabsContent>

            {/* Business Hours */}
            <TabsContent value="businesshours" className="mt-0">
              <BusinessHours
                vendorId={form.id}
                locationId={selectedLocationId}
                initialHours={form.businessHours || []}
                onSaved={() => refreshBusiness()}
              />
            </TabsContent>

            {/* Professionals */}
            <TabsContent value="professionals" className="mt-0">
              <ProfessionalList vendorId={form.id} locationId={selectedLocationId} />
            </TabsContent>

            <TabsContent value="photos" className="mt-0">
              <ComingSoon title="Photos coming soon" />
            </TabsContent>
            <TabsContent value="reviews" className="mt-0">
              <ComingSoon title="Reviews coming soon" />
            </TabsContent>

            {/* Usage & Add-ons */}
            <TabsContent value="usage" className="mt-0">
              <UsageAndBilling
                business={{ ...form, locations: displayLocations }}
                plan={selectedPlan}
                onAddProfessionals={() => {
                  setAddonType("professional");
                  setAddProfessionalAddonOpen(true);
                }}
                onAddLocations={
                  displayLocations.length >= locationLimit
                    ? () => {
                        setAddonType("location");
                        setAddProfessionalAddonOpen(true);
                      }
                    : null
                }
              />
            </TabsContent>
            <TabsContent value="addons" className="mt-0">
              <BusinessAddOns vendorId={form.id} />
            </TabsContent>
            <TabsContent value="forms" className="mt-0">
              <BusinessFormsPanel vendorId={form.id} />
            </TabsContent>
          </Tabs>

          {/* ── Modals ── */}
          {openAddProfessionalAddon && (
            <AddProfessionalAddon
              open={openAddProfessionalAddon}
              setAddProfessionalAddonOpen={setAddProfessionalAddonOpen}
              type={addonType}
            />
          )}

          {openAddProfessional && (
            <AddProfessional
              open={openAddProfessional}
              setAddProfessionalOpen={setAddProfessionalOpen}
              vendorId={form.id}
              locationId={selectedLocationId}
              vendor={form}
              roles={roles}
              rolesLoading={rolesLoading}
              onRoleAdded={(role) => setRoles((prev) => [...prev, role])}
              onAdded={() => refreshBusiness()}
            />
          )}

          {openAddLocation && (
            <AddLocation
              open={openAddLocation}
              setAddLocationOpen={setAddLocationOpen}
              vendorId={form.id}
              vendor={form}
              onAdded={(created) => {
                const newLocationId = created?.id || selectedLocationId;
                setSelectedLocationId(newLocationId);
                refreshBusiness(newLocationId);
              }}
            />
          )}
        </>
      )}
    </UsersLayout>
  );
}
