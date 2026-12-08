"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import AdminLayout from "@/app/admin/layout";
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
    <AdminLayout>
      <div className="container-fluid space-y-6 py-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="page-title">Forms</h1>
            <p className="mt-2 text-sm text-muted-foreground">Forms created in Booksaa&apos;s default Form Service workspace.</p>
          </div>
          <div className="flex gap-2 text-sm">
            <Badge variant="outline">{totalForms} forms</Badge>
          </div>
        </div>

        {partnerFormsError ? (
          <p role="status" className="text-sm text-amber-700">
            {partnerFormsError}
          </p>
        ) : partnerForms.length ? (
          <FormList forms={partnerForms} />
        ) : (
          <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">No partner workspace forms are available.</p>
        )}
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
