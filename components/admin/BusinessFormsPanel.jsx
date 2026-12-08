"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";

export default function BusinessFormsPanel({ vendorId }) {
  const [forms, setForms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch(`/api/integrations/forms/businesses/${vendorId}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load forms.");
        if (active) setForms(data.forms || data.data?.forms || []);
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [vendorId]);

  if (loading) return <p className="p-4 text-sm text-muted-foreground">Loading business forms...</p>;
  if (error) return <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>;
  if (!forms.length) return <div className="rounded-xl border border-dashed bg-white p-10 text-center text-sm text-muted-foreground">No forms exist for this business.</div>;
  return <div className="divide-y rounded-xl border bg-white shadow-sm">
    {forms.map((form) => <div key={form.id || form._id} className="flex items-center justify-between gap-3 p-4">
      <div><p className="font-medium">{form.name || form.title || "Untitled form"}</p><p className="text-xs text-muted-foreground">{form.updatedAt ? `Updated ${new Date(form.updatedAt).toLocaleDateString()}` : ""}</p></div>
      <Badge variant="outline">{form.status || (form.published ? "Published" : "Draft")}</Badge>
    </div>)}
  </div>;
}
