"use client";

import Loading from "@/components/common/Loading";
import BusinessHours from "@/components/common/BusinessHour";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMutation } from "@/hooks/useMutation";
import { validateForm } from "@/utils/formValidator";
import { CameraIcon } from "@phosphor-icons/react";
import { Loader2, MapPin, PenIcon } from "lucide-react";
import { usePathname, useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import Link from "next/link";
import PhotoUpload from "@/components/photos/PhotoUpload";
import GalleryGrid from "@/components/photos/GalleryGrid";
import { ASSET_TYPES } from "@/constants/storage";
import BillingUsage from "@/components/settings/BillingUsage";
import Locations, { getLocationLabel } from "@/components/settings/Locations";
import Notifications from "@/components/settings/Notifications";
import BusinessSettingsForm from "@/components/settings/BusinessSettingsForm";
import TaxAndCharges from "@/components/settings/TaxAndCharges";
import AccessLevels from "@/components/settings/AccessLevels";
import { slugifyText } from "@/lib/utils";
import { RichTextEditor } from "@/components/common/RichTextEditor";

const SETTINGS_TAB_GROUPS = [
  {
    label: "Business",
    tabs: [
      { value: "business-profile", label: "Business Profile" },
      { value: "profile", label: "My Profile" },
      { value: "business-preferences", label: "Business Preferences" },
      { value: "businesshours", label: "Business Hours" },
      { value: "cancellation-policy", label: "Cancellation Policy" },
      { value: "locations", label: "Business Locations" },
      { value: "photos", label: "Photos" },
    ],
  },
  {
    label: "Payments & pricing",
    tabs: [{ value: "tax-charges", label: "Payments, taxes & charges" }],
  },
  {
    label: "Account",
    tabs: [
      { value: "notifications", label: "Notifications" },
      { value: "team", label: "Team & Access" },
      { value: "access-levels", label: "Access Levels" },
      { value: "security", label: "Security & Account" },
      { value: "billing", label: "Billing & Usage" },
    ],
  },
];
const SETTINGS_TABS = SETTINGS_TAB_GROUPS.flatMap((group) => group.tabs);
const DEFAULT_TAB = SETTINGS_TABS[0].value;

function resolveTab(value) {
  const aliases = { payments: "tax-charges", deposits: "tax-charges" };
  const tabValue = aliases[value] || value;
  return SETTINGS_TABS.some((tab) => tab.value === tabValue) ? tabValue : DEFAULT_TAB;
}

const BUSINESS_PROFILE_FIELDS = ["name", "phone", "categoryId", "description", "cancellation_policy"];
const BUSINESS_DETAILS_FIELDS = BUSINESS_PROFILE_FIELDS.filter((field) => field !== "cancellation_policy");

function pickBusinessProfile(source) {
  return {
    ...Object.fromEntries(BUSINESS_PROFILE_FIELDS.map((field) => [field, source?.[field] || ""])),
    firstname: source?.user?.firstname || "",
    lastname: source?.user?.lastname || "",
  };
}

const emptyOwner = { firstname: "", lastname: "", email: "" };

const initialForm = {
  user: emptyOwner,
  name: "",
  phone: "",
  planId: "",
  categoryId: "",
  status: "",
  image: "",
  joinedAt: "",
  cancellation_policy: "",
  description: "",
  trialEndsAt: "",
  subscriptionLocationLimit: "",
  subscriptionProfessionalLimit: "",
  locations: [],
  businessHours: [],
};

function normalizeBusinessForm(data) {
  return {
    ...initialForm,
    ...data,
    user: {
      ...emptyOwner,
      ...(data?.user || {}),
    },
    locations: Array.isArray(data?.locations) ? data.locations : [],
    businessHours: Array.isArray(data?.businessHours) ? data.businessHours : [],
  };
}

export default function SettingsPage() {
  const searchParams = useSearchParams();
  const params = useParams();
  const router = useRouter();
  const pathname = usePathname();
  const selectedLocationFromSidebar = searchParams.get("locationId") || "";

  const [vendorId, setVendorId] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [savedForm, setSavedForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [categories, setCategories] = useState([]);
  const [activeTab, setActiveTab] = useState(resolveTab(searchParams.get("tab")));
  const [savingProfile, setSavingProfile] = useState(false);
  const hasLoadedBusiness = useRef(false);
  const [formErrors, setFormErrors] = useState({});
  const [photos, setPhotos] = useState([]);
  const [dateFilter, setDateFilter] = useState("all");
  const [profileImageUrl, setProfileImageUrl] = useState("");
  const [uploadingProfileImage, setUploadingProfileImage] = useState(false);
  const profileImageInputRef = useRef(null);

  const selectedLocationId = selectedLocationFromSidebar || form.selectedLocationId || form.defaultLocationId || form.locations?.[0]?.id || "";
  const selectedLocation = useMemo(() => form.locations?.find((location) => location.id === selectedLocationId) || form.location || form.locations?.[0] || null, [form.location, form.locations, selectedLocationId]);
  const ownerEmail = form?.user?.email || "";
  const ownerName = [form?.user?.firstname, form?.user?.lastname].filter(Boolean).join(" ") || "Not assigned";
  const selectedLocationPhone = selectedLocation?.phone || form.phone || "-";

  const { mutate: updateBusiness, loading: savingBusiness } = useMutation(vendorId ? `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}` : "", { method: "PUT" });

  const validationRules = {
    name: { required: true, message: "Business name is required" },
    categoryId: { required: true, message: "Category is required" },
  };

  const businessProfile = useMemo(() => pickBusinessProfile(form), [form]);
  const savedBusinessProfile = useMemo(() => pickBusinessProfile(savedForm), [savedForm]);
  const businessDetailsDirty = BUSINESS_DETAILS_FIELDS.some((field) => businessProfile[field] !== savedBusinessProfile[field]);
  const cancellationPolicyDirty = businessProfile.cancellation_policy !== savedBusinessProfile.cancellation_policy;
  const nextSlug = slugifyText(form.name);
  const nameChangesSlug = Boolean(form.name?.trim()) && form.name !== savedForm.name && nextSlug !== params.slug;
  const ownerDirty = businessProfile.firstname !== savedBusinessProfile.firstname || businessProfile.lastname !== savedBusinessProfile.lastname;

  useEffect(() => {
    setActiveTab(resolveTab(searchParams.get("tab")));
  }, [searchParams]);

  // Keep the selected tab in the URL so refreshes, back/forward and shared links land on it.
  const handleTabChange = (value) => {
    const nextTab = resolveTab(value);
    setActiveTab(nextTab);
    const nextParams = new URLSearchParams(searchParams.toString());
    if (nextTab === DEFAULT_TAB) nextParams.delete("tab");
    else nextParams.set("tab", nextTab);
    const query = nextParams.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  const followSlugChange = (updatedSlug) => {
    if (!updatedSlug || updatedSlug === params.slug) return;
    const query = searchParams.toString();
    const nextPath = pathname.replace(`/${params.slug}`, `/${updatedSlug}`);
    router.replace(query ? `${nextPath}?${query}` : nextPath, { scroll: false });
  };

  useEffect(() => {
    let isActive = true;

    const resolveCurrentVendor = async () => {
      setLoading(true);
      try {
        const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/current?slug=${encodeURIComponent(params.slug)}`, { cache: "no-store" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Unable to resolve your business account.");
        if (isActive) setVendorId(data.vendorId);
      } catch (err) {
        if (isActive) {
          setVendorId(null);
          setForm(initialForm);
          setError(err.message || "Unable to resolve your business account.");
          setLoading(false);
        }
      }
    };

    resolveCurrentVendor();
    return () => {
      isActive = false;
    };
  }, []);

  useEffect(() => {
    const fetchLookups = async () => {
      try {
        const categoriesRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/categories`, { cache: "no-store" });
        const categoriesData = await categoriesRes.json();
        setCategories(categoriesRes.ok ? categoriesData.categories || categoriesData : []);
      } catch {
        setCategories([]);
      }
    };

    fetchLookups();
  }, []);

  const refreshBusiness = async (locationId = selectedLocationFromSidebar) => {
    if (!vendorId) return;
    const locationQuery = locationId ? `?locationId=${encodeURIComponent(locationId)}` : "";
    const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${encodeURIComponent(vendorId)}${locationQuery}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Unable to load business profile.");
    const normalized = normalizeBusinessForm(data);
    setForm(normalized);
    setSavedForm(normalized);
    await resolveProfileImageUrl(data.image);
    setError("");
  };

  const resolveProfileImageUrl = async (imageKey) => {
    if (!imageKey) {
      setProfileImageUrl("");
      return;
    }

    if (!imageKey.startsWith("vendors/")) {
      setProfileImageUrl(imageKey);
      return;
    }

    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/storage/view`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ keys: [imageKey] }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to load profile image.");
      }

      setProfileImageUrl(data.images?.find((image) => image.key === imageKey)?.url || "");
    } catch (err) {
      console.error("Failed to load profile image:", err);
      setProfileImageUrl("");
    }
  };

  const handleProfileImageChange = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadingProfileImage(true);

    try {
      const uploadResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/storage/upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type,
          type: ASSET_TYPES.BRANDING,
        }),
      });
      const uploadData = await uploadResponse.json();

      if (!uploadResponse.ok) {
        throw new Error(uploadData.error || "Failed to prepare profile image upload.");
      }

      const storageResponse = await fetch(uploadData.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });

      if (!storageResponse.ok) {
        throw new Error("Failed to upload profile image.");
      }

      const completeResponse = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/storage/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ key: uploadData.key, type: ASSET_TYPES.BRANDING }),
      });
      const completeData = await completeResponse.json();

      if (!completeResponse.ok) {
        throw new Error(completeData.error || "Failed to save profile image.");
      }

      setForm((current) => ({ ...current, image: uploadData.key }));
      await resolveProfileImageUrl(uploadData.key);
      window.dispatchEvent(new Event("vendor-profile-image-updated"));
      toast.success("Profile image updated.");
    } catch (err) {
      console.error("Profile image upload error:", err);
      toast.error(err.message || "Failed to update profile image.");
    } finally {
      setUploadingProfileImage(false);
    }
  };
  const refreshPhotos = async () => {
    if (!vendorId) return;

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/storage/list?vendorId=${encodeURIComponent(vendorId)}`, { cache: "no-store" });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to load photos.");
      }

      const files = data.files || [];

      if (!files.length) {
        setPhotos([]);
        return;
      }

      const viewRes = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/storage/view`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ keys: files.map((file) => file.key) }),
      });
      const viewData = await viewRes.json();

      if (!viewRes.ok) {
        throw new Error(viewData.error || "Failed to load photo URLs.");
      }

      const urlsByKey = new Map((viewData.images || []).map((image) => [image.key, image.url]));
      setPhotos(files.map((file) => ({ ...file, url: urlsByKey.get(file.key) })).filter((file) => file.url));
    } catch (err) {
      console.error("Failed to load photos:", err);
    }
  };

  useEffect(() => {
    if (!vendorId) return;

    // Only block the whole page on the first load. Switching location from the sidebar
    // refreshes data in place so open tabs keep their state.
    const isFirstLoad = !hasLoadedBusiness.current;
    if (isFirstLoad) {
      setLoading(true);
      refreshPhotos();
    }
    refreshBusiness()
      .then(() => {
        hasLoadedBusiness.current = true;
      })
      .catch((err) => {
        if (isFirstLoad) {
          setError(err.message || "Unable to load business profile.");
          setForm(initialForm);
        } else {
          toast.error(err.message || "Unable to load the selected location.");
        }
      })
      .finally(() => setLoading(false));
  }, [vendorId, selectedLocationFromSidebar]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    if (["firstname", "lastname"].includes(name)) {
      setForm((prev) => ({ ...prev, user: { ...(prev.user || emptyOwner), [name]: value } }));
      return;
    }
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleDetailSubmit = async (event) => {
    event.preventDefault();
    const errors = validateForm(form, validationRules);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    try {
      // Owner name edits live on the My Profile tab, so send the last saved owner here.
      const result = await updateBusiness({
        name: form.name,
        categoryId: form.categoryId,
        phone: form.phone,
        description: form.description,
        cancellation_policy: savedForm.cancellation_policy,
        user: { firstname: savedForm.user?.firstname, lastname: savedForm.user?.lastname },
      });
      const unsavedPolicy = form.cancellation_policy;
      await refreshBusiness(selectedLocationId);
      if (cancellationPolicyDirty) setForm((current) => ({ ...current, cancellation_policy: unsavedPolicy }));
      window.dispatchEvent(new Event("vendor-profile-image-updated"));
      toast.success("Business profile updated.");
      followSlugChange(result?.slug);
    } catch (err) {
      toast.error(err.message || "Failed to update business profile.");
    }
  };

  const handleCancelDetails = () => {
    setFormErrors({});
    setForm((current) => ({
      ...current,
      ...Object.fromEntries(BUSINESS_DETAILS_FIELDS.map((field) => [field, savedForm[field]])),
    }));
  };

  const handleCancellationPolicySubmit = async (event) => {
    event.preventDefault();
    const unsavedBusinessFields = Object.fromEntries(BUSINESS_DETAILS_FIELDS.map((field) => [field, form[field]]));
    const unsavedOwner = form.user;

    try {
      await updateBusiness({
        name: savedForm.name,
        categoryId: savedForm.categoryId,
        phone: savedForm.phone,
        description: savedForm.description,
        cancellation_policy: form.cancellation_policy,
        user: { firstname: savedForm.user?.firstname, lastname: savedForm.user?.lastname },
      });
      await refreshBusiness(selectedLocationId);
      if (businessDetailsDirty) setForm((current) => ({ ...current, ...unsavedBusinessFields }));
      if (ownerDirty) setForm((current) => ({ ...current, user: unsavedOwner }));
      toast.success("Cancellation policy updated.");
    } catch (err) {
      toast.error(err.message || "Failed to update cancellation policy.");
    }
  };

  const handleCancelCancellationPolicy = () => {
    setForm((current) => ({ ...current, cancellation_policy: savedForm.cancellation_policy }));
  };

  const handleProfileSubmit = async (event) => {
    event.preventDefault();
    const firstname = form.user?.firstname?.trim() || "";
    const lastname = form.user?.lastname?.trim() || "";
    if (!firstname) {
      setFormErrors((current) => ({ ...current, firstname: "First name is required" }));
      return;
    }
    setFormErrors((current) => ({ ...current, firstname: undefined }));
    setSavingProfile(true);
    try {
      // The business endpoint requires the business fields, so resend the saved values
      // untouched; any unsaved Business Profile edits are not included.
      const result = await updateBusiness({
        name: savedForm.name,
        categoryId: savedForm.categoryId,
        phone: savedForm.phone,
        description: savedForm.description,
        cancellation_policy: savedForm.cancellation_policy,
        user: { firstname, lastname },
      });
      const unsavedBusinessFields = Object.fromEntries(BUSINESS_PROFILE_FIELDS.map((field) => [field, form[field]]));
      await refreshBusiness(selectedLocationId);
      if (businessDetailsDirty || cancellationPolicyDirty) setForm((current) => ({ ...current, ...unsavedBusinessFields }));
      toast.success("Profile updated.");
      followSlugChange(result?.slug);
    } catch (err) {
      toast.error(err.message || "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCancelProfile = () => {
    setFormErrors((current) => ({ ...current, firstname: undefined }));
    setForm((current) => ({ ...current, user: { ...(current.user || emptyOwner), firstname: savedForm.user?.firstname || "", lastname: savedForm.user?.lastname || "" } }));
  };

  return (
    <div className="min-h-screen px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-7xl flex-col gap-6">
        <div className="flex flex-col items-start justify-start gap-2">
          <h4 className="page-title">Settings</h4>
          <p className="text-gray-400">Manage your account settings & preferences.</p>
        </div>

        {loading ? (
          <Loading />
        ) : error ? (
          <Alert variant="destructive">
            <AlertTitle>{error}</AlertTitle>
          </Alert>
        ) : (
          <>
            <Tabs value={activeTab} onValueChange={handleTabChange} className="grid items-start gap-6 md:grid-cols-[220px_minmax(0,1fr)] !bg-white">
              <TabsList className="grid h-auto w-full grid-cols-2 items-start gap-2 md:sticky md:top-4 md:flex md:flex-col md:items-stretch" variant="line">
                {SETTINGS_TAB_GROUPS.map((group) => (
                  <div key={group.label} className="col-span-2 grid grid-cols-2 gap-1 md:flex md:w-full md:flex-col">
                    <p className="col-span-2 px-3 pt-2 text-[10px] ml-3 uppercase tracking-wide text-gray-400 md:px-0">{group.label}</p>
                    {group.tabs.map((tab) => (
                      <TabsTrigger key={tab.value} value={tab.value} className="justify-start">
                        {tab.label}
                        {tab.value === "business-profile" && businessDetailsDirty && <span className="ml-2 size-1.5 rounded-full bg-primary" aria-label="Unsaved changes" />}
                        {tab.value === "cancellation-policy" && cancellationPolicyDirty && <span className="ml-2 size-1.5 rounded-full bg-primary" aria-label="Unsaved changes" />}
                        {tab.value === "profile" && ownerDirty && <span className="ml-2 size-1.5 rounded-full bg-primary" aria-label="Unsaved changes" />}
                      </TabsTrigger>
                    ))}
                  </div>
                ))}
              </TabsList>

              <TabsContent value="business-profile" className="mt-0 min-w-0">
                 <Card>
                    <form onSubmit={handleDetailSubmit}>
                      <CardHeader>
                        <CardTitle>Business Profile</CardTitle>
                        <CardDescription>Setup your business profile</CardDescription>
                      </CardHeader>
                      <CardContent>
                          <div className="card-value !px-0">
                            <Label>
                              Business Logo <span className="astrick">*</span>
                            </Label>
                            <div className="relative w-fit">
                              {profileImageUrl ? (
                                <figure className="h-20 w-20 overflow-hidden rounded-md">
                                  <img src={profileImageUrl} alt={`${form.name} image`} className="h-full w-full object-cover" />
                                </figure>
                              ) : (
                                <span className="flex h-20 w-20 items-center justify-center rounded-md border border-primary bg-primary/10 text-3xl font-bold uppercase">{form.name?.charAt(0) || "B"}</span>
                              )}
                              <Button type="button" className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full border-2 border-white p-0 shadow-none" onClick={() => profileImageInputRef.current?.click()} disabled={uploadingProfileImage} aria-label="Change profile image" title="Change profile image">
                                {uploadingProfileImage ? <Loader2 className="size-4 animate-spin" /> : <CameraIcon />}
                              </Button>
                              <input ref={profileImageInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleProfileImageChange} />
                            </div>
                          </div>
                          <div className="card-value !px-0">
                            <Label>
                              Business Name <span className="astrick">*</span>
                            </Label>
                            <Input name="name" value={form.name || ""} onChange={handleChange} placeholder="Business Name" />
                            {formErrors.name && <p className="text-sm text-red-500">{formErrors.name}</p>}
                            {nameChangesSlug && (
                              <p className="text-sm text-amber-600">
                                Renaming changes your booking link to <span className="font-medium">/book/{nextSlug}</span>. Links you shared before will stop working.
                              </p>
                            )}
                          </div>
                          <div className="card-value !px-0">
                            <Label htmlFor="business-phone">Business Phone</Label>
                            <Input id="business-phone" name="phone" type="tel" value={form.phone || ""} onChange={handleChange} placeholder="Business phone number" />
                          </div>
                          <div className="card-value !px-0">
                            <Label>
                              Category <span className="astrick">*</span>
                            </Label>
                            <Select value={form.categoryId || ""} onValueChange={(value) => setForm((prev) => ({ ...prev, categoryId: value }))}>
                              <SelectTrigger>
                                <SelectValue placeholder="Select Category" />
                              </SelectTrigger>
                              <SelectContent>
                                {categories.map((category) => (
                                  <SelectItem key={category.id} value={category.id}>
                                    {category.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {formErrors.categoryId && <p className="text-sm text-red-500">{formErrors.categoryId}</p>}
                          </div>
                          <div className="card-value !px-0">
                            <Label htmlFor="business-description">Description</Label>
                            <RichTextEditor id="business-description" label="Business description" value={form.description} onChange={(description) => setForm((current) => ({ ...current, description }))} />
                          </div>
                      </CardContent>
                      <CardFooter className="justify-end gap-2">
                          <Button type="button" variant="outline" onClick={handleCancelDetails} disabled={savingBusiness || !businessDetailsDirty}>
                            Cancel
                          </Button>
                          <Button type="submit" disabled={savingBusiness || !businessDetailsDirty}>
                            {savingBusiness && !savingProfile && <Loader2 className="mr-2 size-4 animate-spin" />}
                            {savingBusiness && !savingProfile ? "Saving..." : "Save"}
                          </Button>
                      </CardFooter>
                    </form>
                  </Card>
              </TabsContent>
              <TabsContent value="cancellation-policy" className="mt-0 min-w-0">
                <Card>
                  <form onSubmit={handleCancellationPolicySubmit}>
                    <CardHeader>
                      <CardTitle>Cancellation Policy</CardTitle>
                      <CardDescription>Set the cancellation terms customers see when booking.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <RichTextEditor id="cancellation-policy" label="Cancellation policy" value={form.cancellation_policy} onChange={(cancellation_policy) => setForm((current) => ({ ...current, cancellation_policy }))} />
                    </CardContent>
                    <CardFooter className="justify-end gap-2">
                      <Button type="button" variant="outline" onClick={handleCancelCancellationPolicy} disabled={savingBusiness || !cancellationPolicyDirty}>
                        Cancel
                      </Button>
                      <Button type="submit" disabled={savingBusiness || !cancellationPolicyDirty}>
                        {savingBusiness && <Loader2 className="mr-2 size-4 animate-spin" />}
                        {savingBusiness ? "Saving..." : "Save"}
                      </Button>
                    </CardFooter>
                  </form>
                </Card>
              </TabsContent>
              <TabsContent value="profile" className="mt-0 min-w-0">
                <div className="space-y-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>Account overview</CardTitle>
                      <CardDescription>Details of the account that owns this business.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-12 gap-3">
                        <HeaderValue label="Name" value={ownerName} />
                        <HeaderValue label="Email" value={ownerEmail || "-"} />
                        <HeaderValue label="Phone" value={selectedLocationPhone} />
                        <HeaderValue label="Status" value={form.status || "-"} />
                        <HeaderValue label="Joined Date" value={form.joinedAt || "-"} />
                        <HeaderValue label="Trial Ends On" value={form.trialEndsAt || "-"} />
                        <HeaderValue label="Profile Completed" value={form.isComplete || form.isCompleted ? "Yes" : "No"} />
                      </div>
                    </CardContent>
                  </Card>
                  <form onSubmit={handleProfileSubmit}>
                    <Card>
                      <CardHeader>
                        <CardTitle>Personal details</CardTitle>
                        <CardDescription>Your name as the business owner. Your login email can&apos;t be changed here.</CardDescription>
                      </CardHeader>
                      <CardContent className="grid gap-5 md:grid-cols-2">
                        <div className="space-y-2">
                          <Label htmlFor="owner-firstname">
                            First name <span className="astrick">*</span>
                          </Label>
                          <Input id="owner-firstname" name="firstname" autoComplete="given-name" value={form.user?.firstname || ""} onChange={handleChange} />
                          {formErrors.firstname && <p className="text-sm text-red-500">{formErrors.firstname}</p>}
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="owner-lastname">Last name</Label>
                          <Input id="owner-lastname" name="lastname" autoComplete="family-name" value={form.user?.lastname || ""} onChange={handleChange} />
                        </div>
                        <div className="space-y-2 md:col-span-2">
                          <Label htmlFor="owner-email">Email</Label>
                          <Input id="owner-email" type="email" value={ownerEmail} disabled readOnly />
                        </div>
                      </CardContent>
                      <CardFooter className="flex gap-2">
                        <Button type="submit" disabled={savingBusiness || !ownerDirty}>
                          {savingProfile && <Loader2 className="mr-2 size-4 animate-spin" />}
                          {savingProfile ? "Saving..." : "Save"}
                        </Button>
                        <Button type="button" variant="outline" onClick={handleCancelProfile} disabled={savingBusiness || !ownerDirty}>
                          Cancel
                        </Button>
                      </CardFooter>
                    </Card>
                  </form>
                </div>
              </TabsContent>
              <TabsContent value="business-preferences" className="mt-0 min-w-0">
                <BusinessSettingsForm slug={params.slug} />
              </TabsContent>
              <TabsContent value="tax-charges" className="mt-0 min-w-0">
                <TaxAndCharges
                  slug={params.slug}
                  initialTab={searchParams.get("tab") === "deposits" ? "payment-refund-policies" : "payment-methods"}
                />
              </TabsContent>
              
              <TabsContent value="team" className="mt-0 min-w-0">
                <Card>
                  <CardHeader>
                    <CardTitle>Team & access</CardTitle>
                    <CardDescription>Manage professionals, staff roles, and location assignments using the existing team tools.</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button asChild><Link href={`/${params.slug}/professionals`}>Manage team members</Link></Button>
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="access-levels" className="mt-0 min-w-0">
                <AccessLevels slug={params.slug} />
              </TabsContent>
              <TabsContent value="security" className="mt-0 min-w-0">
                <Card>
                  <CardHeader>
                    <CardTitle>Security & account</CardTitle>
                    <CardDescription>Account profile and status are available under My Profile. Sign out from the account menu when using a shared device.</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-wrap gap-3">
                    <Button asChild variant="outline"><Link href="/auth/forgot-password">Reset password</Link></Button>
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="photos" className="mt-0 min-w-0">
                <div className="flex gap-2 flex-wrap justify-between mb-4">
                  <PhotoUpload onUploadComplete={refreshPhotos} />
                  <Select value={dateFilter} onValueChange={setDateFilter}>
                    <SelectTrigger className="w-[160px]">
                      <SelectValue placeholder="Filter by date" />
                    </SelectTrigger>

                    <SelectContent>
                      <SelectItem value="all">All photos</SelectItem>
                      <SelectItem value="today">Today</SelectItem>
                      <SelectItem value="week">This week</SelectItem>
                      <SelectItem value="month">This month</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <GalleryGrid photos={photos} dateFilter={dateFilter} />
              </TabsContent>

              <TabsContent value="businesshours" className="mt-0 min-w-0">
                <BusinessHours vendorId={form.id} locationId={selectedLocationId} locationName={getLocationLabel(selectedLocation)} initialHours={form.businessHours || []} onSaved={() => refreshBusiness(selectedLocationId)} />
              </TabsContent>

              <TabsContent value="locations" className="mt-0 min-w-0">
                <Locations form={form} selectedLocationId={selectedLocationId} refreshBusiness={refreshBusiness} />
              </TabsContent>
              <TabsContent value="billing" className="mt-0 min-w-0">
                <BillingUsage />
              </TabsContent>
              <TabsContent value="notifications" className="mt-0 min-w-0">
                <Notifications slug={params.slug} />
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>
    </div>
  );
}

function HeaderValue({ label, value }) {
  return (
    <div className="col-span-6 lg:col-span-4 xl:col-span-2">
      <p className="text-muted-foreground">{label}</p>
      <p>{value || "-"}</p>
    </div>
  );
}
