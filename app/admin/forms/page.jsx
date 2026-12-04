"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdminLayout from "@/app/admin/layout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default function FormsPage() {
  const [businesses, setBusinesses] = useState([]);
  const [partnerForms, setPartnerForms] = useState([]);
  const [partnerFormsError, setPartnerFormsError] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/integrations/forms/businesses", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load business forms.");
        if (active) {
          setBusinesses(data.businesses || []);
          setPartnerForms(data.partnerForms || []);
          setPartnerFormsError(data.partnerFormsError || "");
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || "Unable to load business forms.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const filteredBusinesses = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return businesses;
    return businesses.filter((business) =>
      [business.name, business.user?.email].some((value) => value?.toLowerCase().includes(query)),
    );
  }, [businesses, search]);
  const totalForms = partnerForms.length + businesses.reduce((total, business) => total + business.forms.length, 0);

  return (
    <AdminLayout>
      <div className="container-fluid space-y-6 py-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="page-title">Forms</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Partner workspace forms and business forms from their Form Service workspaces.
            </p>
          </div>
          <div className="flex gap-2 text-sm">
            <Badge variant="outline">{businesses.length} businesses</Badge>
            <Badge variant="outline">{totalForms} forms</Badge>
          </div>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div className="min-w-0">
              <CardTitle>Partner workspace</CardTitle>
              <CardDescription className="mt-1">Forms created in Booksaa&apos;s default Form Service workspace.</CardDescription>
            </div>
            <Badge variant="outline">{partnerForms.length} forms</Badge>
          </CardHeader>
          <CardContent>
            {partnerFormsError ? (
              <p role="status" className="text-sm text-amber-700">{partnerFormsError}</p>
            ) : partnerForms.length ? (
              <FormList forms={partnerForms} />
            ) : (
              <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No partner workspace forms are available.</p>
            )}
          </CardContent>
        </Card>

        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search businesses by name or email"
          aria-label="Search businesses"
          className="max-w-md bg-white"
        />

        {loading && <p className="text-sm text-muted-foreground">Loading business forms...</p>}
        {error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {!loading && !error && filteredBusinesses.length === 0 && (
          <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No businesses match your search.</CardContent></Card>
        )}

        <div className="space-y-4">
          {filteredBusinesses.map((business) => (
            <Card key={business.id}>
              <CardHeader className="flex flex-row items-start justify-between gap-4">
                <div className="min-w-0">
                  <CardTitle>{business.name}</CardTitle>
                  <CardDescription className="mt-1">{business.user?.email || "No owner email"}</CardDescription>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge variant="outline">{business.error ? "Unavailable" : `${business.forms.length} forms`}</Badge>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/admin/businesses/${business.id}/edit-business?tab=forms`}>Business details</Link>
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {business.error ? (
                  <p role="status" className="text-sm text-amber-700">{business.error}</p>
                ) : business.forms.length ? (
                  <FormList forms={business.forms} />
                ) : (
                  <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No forms are available for this business.</p>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </AdminLayout>
  );
}

function FormList({ forms }) {
  return (
    <div className="divide-y rounded-md border">
      {forms.map((form) => (
        <div key={form.id || form._id} className="flex flex-wrap items-center justify-between gap-3 p-3">
          <div>
            <p className="font-medium">{form.name || form.title || "Untitled form"}</p>
            {form.updatedAt && <p className="text-xs text-muted-foreground">Updated {new Date(form.updatedAt).toLocaleDateString()}</p>}
          </div>
          <Badge variant="outline">{form.status || (form.published ? "Published" : "Draft")}</Badge>
        </div>
      ))}
    </div>
  );
}
