"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { UsersLayout } from "@/app/admin/layout";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import ServiceList from "@/components/common/ServiceList";
import ProfessionalList from "@/components/common/ProfessionalList";
import { toast } from "sonner";
import BusinessHours from "@/components/common/BusinessHour";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Mail, MapPin, PenLine, Send } from "lucide-react";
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

export default function VendorDetail() {
  const { id: vendorId } = useParams();
  const searchParams = useSearchParams();
  const [vendor, setVendor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editLoading, setEditLoading] = useState(false);
  const [selectedLocationId, setSelectedLocationId] = useState("");
  const router = useRouter();
  const requestedTab = searchParams.get("tab");
  const ownerEmail = vendor?.user?.email || "";
  const ownerName = [vendor?.user?.firstname, vendor?.user?.lastname]
    .filter(Boolean)
    .join(" ");
  const billing = vendor?.billingSummary;

  useEffect(() => {
    if (vendorId && (requestedTab === "addons" || requestedTab === "forms")) {
      router.replace(`/admin/businesses/${vendorId}/edit-business?tab=${requestedTab}`);
    }
  }, [requestedTab, router, vendorId]);

  const handleResend = async (email) => {
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/resend-activation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.message || "Failed to resend activation link");
      }

      toast.success(data.message);
    } catch (error) {
      console.error("Resend failed:", error);
      toast.error(error.message);
    }
  };

  useEffect(() => {
    if (!vendorId) return;

    const url = selectedLocationId
      ? `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}?locationId=${selectedLocationId}`
      : `${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendorId}`;
    fetch(url)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        setVendor(data);
        if (data?.selectedLocationId && !selectedLocationId) {
          setSelectedLocationId(data.selectedLocationId);
        }
      })
      .catch((err) => {
        console.error("Error:", err);
        setVendor(null);
      })
      .finally(() => setLoading(false));
  }, [vendorId, selectedLocationId]);

  const handleEditClick = (vendorId) => {
    setEditLoading(true);
    router.push(`/admin/businesses/${vendorId}/edit-business`);
  };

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
      ) : vendor ? (
        <>
          {/* Header */}
          <Card className="mb-6 bg-white shadow-sm">
            <CardContent className="flex flex-col gap-5 p-5 sm:p-6 md:flex-row md:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-4">
                {vendor.image ? (
                  <img
                    src={vendor.image}
                    alt={`${vendor.name} Image`}
                    className="h-16 w-16 shrink-0 rounded-xl border object-cover sm:h-20 sm:w-20"
                  />
                ) : (
                  <Initials name={vendor.name} className="h-16 w-16 rounded-xl text-2xl sm:h-20 sm:w-20 sm:text-3xl" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{vendor.name}</h1>
                    <StatusBadge status={vendor.status} />
                  </div>
                  <p className="mt-1 flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                    <Mail className="h-3.5 w-3.5 shrink-0" />
                    {ownerEmail || "-"}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => handleEditClick(vendor.id)} disabled={editLoading}>
                  <PenLine />
                  Edit Profile
                </Button>
                <Button onClick={() => handleResend(ownerEmail)} disabled={!ownerEmail}>
                  <Send />
                  Send Activation Link
                </Button>
              </div>
            </CardContent>
          </Card>

          <Tabs defaultValue={requestedTab === "addons" || requestedTab === "forms" ? "detail" : requestedTab || "detail"}>
            <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <ScrollTabs>
                <TabsList className="bg-slate-100">
                  <TabsTrigger value="detail">Detail</TabsTrigger>
                  <TabsTrigger value="services">Services</TabsTrigger>
                  <TabsTrigger value="professionals">Professionals</TabsTrigger>
                  <TabsTrigger value="businesshours">Business Hours</TabsTrigger>
                  <TabsTrigger value="photos">Photos</TabsTrigger>
                  <TabsTrigger value="reviews">Reviews</TabsTrigger>
                </TabsList>
              </ScrollTabs>
              {vendor.locations?.length > 0 && (
                <div className="w-full lg:w-64">
                  <Select value={selectedLocationId} onValueChange={setSelectedLocationId}>
                    <SelectTrigger className="bg-white">
                      <SelectValue placeholder="Select location" />
                    </SelectTrigger>
                    <SelectContent>
                      {vendor.locations.map((location) => (
                        <SelectItem key={location.id} value={location.id}>
                          {location.name || location.address}
                          {location.isDefault ? " (Default)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <TabsContent value="detail" className="mt-0 space-y-6">
              {billing && (
                <Card className="bg-white shadow-sm">
                  <CardHeader className="pb-4">
                    <CardTitle className="text-base">Subscription Estimate</CardTitle>
                  </CardHeader>
                  <CardContent className="grid grid-cols-2 gap-4 md:grid-cols-4">
                    <Stat label="Total">
                      {billing.totalPrice} / {billing.billingCycle}
                    </Stat>
                    <Stat label="Base">{billing.basePrice}</Stat>
                    <Stat label="Extra Professionals">
                      {billing.extraProfessionals} x {billing.extraProfessionalPrice}
                    </Stat>
                    <Stat label="Extra Locations">
                      {billing.extraLocations} x {billing.extraLocationPrice}
                    </Stat>
                  </CardContent>
                </Card>
              )}

              <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                <Card className="bg-white shadow-sm lg:col-span-1">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-base">Owner</CardTitle>
                    <CardDescription>Account and subscription details</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <DetailList>
                      <DetailItem label="Name" className="sm:grid-cols-[120px_1fr]">{ownerName || "-"}</DetailItem>
                      <DetailItem label="Email" className="sm:grid-cols-[120px_1fr]">{ownerEmail || "-"}</DetailItem>
                      <DetailItem label="Joined Date" className="sm:grid-cols-[120px_1fr]">{vendor.joinedAt || "-"}</DetailItem>
                      <DetailItem label="Status" className="sm:grid-cols-[120px_1fr]">
                        <StatusBadge status={vendor.status} />
                      </DetailItem>
                      <DetailItem label="Plan" className="sm:grid-cols-[120px_1fr]">{vendor.plan?.name || "-"}</DetailItem>
                      <DetailItem label="Category" className="sm:grid-cols-[120px_1fr]">{vendor.category?.name || "-"}</DetailItem>
                    </DetailList>
                  </CardContent>
                </Card>

                <div className="grid gap-6 lg:col-span-2">
                  <Card className="bg-white shadow-sm">
                    <CardHeader className="pb-2">
                      <CardTitle className="text-base">Company Profile</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <DetailList>
                        <DetailItem label="Address">{vendor.location?.address || "-"}</DetailItem>
                        <DetailItem label="Email">{vendor.email || "-"}</DetailItem>
                        <DetailItem label="Website">{vendor.website || "-"}</DetailItem>
                        <DetailItem label="Phone">{vendor.phone || "-"}</DetailItem>
                        <DetailItem label="About">
                          <span className="whitespace-pre-wrap">{vendor.description || "-"}</span>
                        </DetailItem>
                      </DetailList>
                    </CardContent>
                  </Card>

                  <Card className="bg-white shadow-sm">
                    <CardHeader className="pb-4">
                      <CardTitle className="text-base">Locations</CardTitle>
                    </CardHeader>
                    <CardContent>
                      {vendor.location ? (
                        <div className="flex gap-3 rounded-lg border bg-slate-50/60 p-4 text-sm">
                          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 space-y-1">
                            <p className="font-medium text-foreground">{vendor.location.name || "Location"}</p>
                            <p className="text-muted-foreground">{vendor.location.address}</p>
                            <p className="text-muted-foreground">
                              Phone: {vendor.location.phone || vendor.phone || "-"}
                            </p>
                            <p className="text-muted-foreground">
                              {vendor.location.offerAtBusiness ? "Services at business location" : null}
                              {vendor.location.offerAtBusiness && vendor.location.offerAtClient ? " and " : null}
                              {vendor.location.offerAtClient ? "travels to clients" : null}
                            </p>
                            {vendor.location.offerAtClient && (
                              <p className="text-muted-foreground">
                                Travel fee: ${vendor.location.travelFee || 0} - Max distance:{" "}
                                {vendor.location.maxTravelDistance || 0}
                              </p>
                            )}
                          </div>
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">-</p>
                      )}
                    </CardContent>
                  </Card>

                  <Card className="bg-white shadow-sm">
                    <CardHeader className="pb-4">
                      <CardTitle className="text-base">Cancellation Policy</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <p className="whitespace-pre-wrap text-sm text-foreground">
                        {vendor.cancellation_policy || <span className="text-muted-foreground">-</span>}
                      </p>
                    </CardContent>
                  </Card>
                </div>
              </div>
            </TabsContent>
            <TabsContent value="services" className="mt-0">
              <ServiceList vendorId={vendor.id} locationId={selectedLocationId} />
            </TabsContent>
            <TabsContent value="professionals" className="mt-0">
              <ProfessionalList vendorId={vendor.id} locationId={selectedLocationId} />
            </TabsContent>
            <TabsContent value="businesshours" className="mt-0">
              <BusinessHours
                vendorId={vendor.id}
                locationId={selectedLocationId}
                initialHours={vendor.businessHours || []}
                onSaved={() => {
                  fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/businesses/${vendor.id}?locationId=${selectedLocationId}`)
                    .then((res) => res.json())
                    .then((data) => setVendor(data));
                }}
              />
            </TabsContent>
            <TabsContent value="photos" className="mt-0">
              <ComingSoon title="Photos coming soon" />
            </TabsContent>
            <TabsContent value="reviews" className="mt-0">
              <ComingSoon title="Reviews coming soon" />
            </TabsContent>
          </Tabs>
        </>
      ) : (
        <ComingSoon title="Vendor not found" description="This business may have been removed." />
      )}
    </UsersLayout>
  );
}
