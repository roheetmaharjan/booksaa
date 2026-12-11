"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { PageHeader, PageLoader, ComingSoon } from "@/components/components_admin/AdminUI";
import { Badge } from "@/components/ui/badge";

export default function FormsPage() {
  const [businesses, setBusinesses] = useState([]);
  const [partnerForms, setPartnerForms] = useState([]);
  const [partnerFormsError, setPartnerFormsError] = useState("");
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
    return () => {
      active = false;
    };
  }, []);

  // const filteredBusinesses = useMemo(() => {
  //   const query = search.trim().toLowerCase();
  //   if (!query) return businesses;
  //   return businesses.filter((business) => [business.name, business.user?.email].some((value) => value?.toLowerCase().includes(query)));
  // }, [businesses, search]);
  const totalForms = partnerForms.length + businesses.reduce((total, business) => total + business.forms.length, 0);

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Forms"
        description="Forms created in Booksaa's default Form Service workspace."
        actions={<Badge variant="secondary" className="shadow-none">{totalForms} forms</Badge>}
      />

      {loading ? (
        <PageLoader label="Loading forms..." />
      ) : error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : partnerFormsError ? (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {partnerFormsError}
        </p>
      ) : partnerForms.length ? (
        <FormList forms={partnerForms} />
      ) : (
        <ComingSoon title="No forms yet" description="No partner workspace forms are available." />
      )}
    </div>
  );
}

function FormList({ forms }) {
  return (
    <Card className="divide-y overflow-hidden bg-white shadow-sm">
      {forms.map((form) => (
        <div key={form.id || form._id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-muted/40 sm:px-5">
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{form.name || form.title || "Untitled form"}</p>
            {form.updatedAt && <p className="text-xs text-muted-foreground">Updated {new Date(form.updatedAt).toLocaleDateString()}</p>}
          </div>
          <Badge variant="outline" className="shadow-none">{form.status || (form.published ? "Published" : "Draft")}</Badge>
        </div>
      ))}
    </Card>
  );
}
