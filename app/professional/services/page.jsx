"use client";

import { Clock, Loader2, MapPin } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { PortalPage } from "@/components/professional_portal/ProfessionalLayoutShell";
import { usePortalData } from "@/components/professional_portal/portal-format";
import { formatVendorCurrency } from "@/lib/vendor-currency";

export default function ProfessionalServicesPage() {
  const { data, error, loading } = usePortalData("/api/professional-portal/services");

  return (
    <PortalPage title="My Services" description="The services you can be booked for.">
      {error && <Alert variant="destructive"><AlertTitle>{error}</AlertTitle></Alert>}
      {loading && !data ? (
        <div className="flex min-h-40 items-center justify-center"><Loader2 className="size-6 animate-spin" aria-label="Loading services" /></div>
      ) : data && (data.services.length === 0 ? (
        <p className="rounded-md border border-dashed px-3 py-10 text-center text-sm text-muted-foreground">
          No services are assigned to you yet. Ask your business to add them.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.services.map((service) => (
            <Card key={service.id}>
              <CardContent className="flex gap-3 p-4">
                <span className="w-1 shrink-0 rounded-full" style={{ backgroundColor: service.color || "#2563eb" }} />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium text-slate-900">{service.name}</p>
                    <p className="whitespace-nowrap font-semibold text-slate-900">{formatVendorCurrency(service.price, data.currencyCode)}</p>
                  </div>
                  <p className="flex items-center gap-1 text-sm text-muted-foreground"><Clock className="size-3.5" />{service.duration} min</p>
                  {service.description ? (
                    <p className="text-sm text-slate-700">{service.description}</p>
                  ) : (
                    <p className="text-sm italic text-muted-foreground">No description.</p>
                  )}
                  {service.location?.name && (
                    <p className="flex items-center gap-1 text-xs text-muted-foreground"><MapPin className="size-3" />{service.location.name}</p>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ))}
    </PortalPage>
  );
}
