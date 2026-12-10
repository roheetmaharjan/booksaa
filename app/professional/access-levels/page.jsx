import { getProfessionalSession } from "@/lib/professional-session";
import { hasPermission } from "@/constants/access-levels";
import { PortalPage } from "@/components/professional_portal/ProfessionalLayoutShell";
import AccessLevels from "@/components/settings/AccessLevels";

/** Access levels for professionals with Manage Access Levels. The APIs enforce the same rules. */
export default async function ProfessionalAccessLevelsPage() {
  const { professional, permissions } = await getProfessionalSession();
  if (!hasPermission(permissions, "manageAccessLevels", "view")) {
    return (
      <PortalPage title="Access Levels">
        <p className="text-sm text-muted-foreground">Your access level doesn't include access levels.</p>
      </PortalPage>
    );
  }
  return (
    <PortalPage title="Access Levels">
      <AccessLevels readOnly={!hasPermission(permissions, "manageAccessLevels", "modify")} ownLevelId={professional.accessLevelId} />
    </PortalPage>
  );
}
