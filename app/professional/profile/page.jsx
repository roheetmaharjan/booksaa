"use client";

import Link from "next/link";
import { CalendarOff, KeyRound, Loader2, Mail, MapPin, Phone, ShieldCheck } from "lucide-react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PortalPage } from "@/components/professional_portal/ProfessionalLayoutShell";
import { usePortalData } from "@/components/professional_portal/portal-format";

const MODE_LABELS = { view: "View", modify: "Modify" };

function describeTimeOff(entry) {
  const sameDay = entry.startDate === entry.endDate;
  if (entry.allDay) return sameDay ? `${entry.startDate}, all day` : `${entry.startDate} to ${entry.endDate}, all day`;
  return sameDay ? `${entry.startDate}, ${entry.startTime}–${entry.endTime}` : `${entry.startDate} ${entry.startTime} to ${entry.endDate} ${entry.endTime}`;
}

/** Permissions the level grants, grouped; ones it doesn't grant are left out. */
function PermissionList({ groups, permissions }) {
  const granted = groups
    .map((group) => ({
      ...group,
      items: group.permissions
        .map((permission) => {
          const value = permissions[permission.key];
          if (permission.type === "switch") return value ? { ...permission, modes: [] } : null;
          const modes = permission.modes.filter((mode) => value?.[mode]);
          return modes.length ? { ...permission, modes } : null;
        })
        .filter(Boolean),
    }))
    .filter((group) => group.items.length);

  if (!granted.length) return <p className="text-sm text-muted-foreground">This access level has no extra permissions.</p>;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {granted.map((group) => (
        <div key={group.key} className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</p>
          <ul className="space-y-1">
            {group.items.map((item) => (
              <li key={item.key} className="flex flex-wrap items-center gap-1.5 text-sm">
                <span>{item.label}</span>
                {item.modes.map((mode) => <Badge key={mode} variant="outline" className="px-1.5 py-0 text-[10px]">{MODE_LABELS[mode]}</Badge>)}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export default function ProfessionalProfilePage() {
  const { data, error, loading } = usePortalData("/api/professional-portal/me");

  if (loading && !data) return <div className="flex min-h-64 items-center justify-center"><Loader2 className="size-6 animate-spin" aria-label="Loading profile" /></div>;
  if (error) return <PortalPage title="Profile"><Alert variant="destructive"><AlertTitle>{error}</AlertTitle></Alert></PortalPage>;

  const { professional, business, location, accessLevel, permissionGroups, workingHours, timeOff } = data;
  return (
    <PortalPage
      title={professional.name}
      description={[professional.role, business.name].filter(Boolean).join(" · ")}
      actions={
        <Button asChild variant="outline" size="sm">
          <Link href="/auth/forgot-password"><KeyRound className="mr-2 size-4" />Change password</Link>
        </Button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Contact</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="flex items-center gap-2"><Mail className="size-4 text-muted-foreground" />{professional.email || "—"}</p>
            <p className="flex items-center gap-2"><Phone className="size-4 text-muted-foreground" />{professional.phone || "—"}</p>
            <p className="text-xs text-muted-foreground">To change these, ask your business.</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Business location</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {location ? (
              <>
                <p className="font-medium">{location.name || business.name}</p>
                <p className="flex items-start gap-2 text-muted-foreground"><MapPin className="mt-0.5 size-4" />{location.address}</p>
                {location.phone && <p className="flex items-center gap-2 text-muted-foreground"><Phone className="size-4" />{location.phone}</p>}
              </>
            ) : (
              <p className="text-muted-foreground">No location assigned.</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Services</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p><span className="text-2xl font-semibold">{professional.serviceCount}</span> assigned</p>
            <Button asChild variant="link" className="h-auto px-0"><Link href="/professional/services">See my services</Link></Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="size-4" />Access level: {accessLevel.name}</CardTitle>
          {accessLevel.description && <CardDescription>{accessLevel.description}</CardDescription>}
        </CardHeader>
        <CardContent>
          <PermissionList groups={permissionGroups} permissions={accessLevel.permissions} />
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Working hours</CardTitle>
            {workingHours.source === "LOCATION" && <CardDescription>Same as the location's business hours.</CardDescription>}
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {workingHours.hours.map((row) => (
                <li key={row.day} className="flex justify-between py-1.5">
                  <span>{row.day}</span>
                  <span className={row.isWorking ? "" : "text-muted-foreground"}>{row.isWorking ? `${row.startTime} – ${row.endTime}` : "Not working"}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Upcoming time off</CardTitle>
            <CardDescription>Times are in {business.timeZone}.</CardDescription>
          </CardHeader>
          <CardContent>
            {timeOff.length === 0 ? (
              <p className="text-sm text-muted-foreground">None.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {timeOff.map((entry) => (
                  <li key={entry.id} className="flex items-start gap-2">
                    <CalendarOff className="mt-0.5 size-4 text-muted-foreground" />
                    <span>{describeTimeOff(entry)}{entry.reason && <span className="text-muted-foreground"> · {entry.reason}</span>}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </PortalPage>
  );
}
