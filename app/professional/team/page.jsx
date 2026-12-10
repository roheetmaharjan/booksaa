import { getProfessionalSession } from "@/lib/professional-session";
import { hasPermission } from "@/constants/access-levels";
import { PortalPage } from "@/components/professional_portal/ProfessionalLayoutShell";
import ProfessionalList from "@/components/common/ProfessionalList";

/** Team management for professionals with Manage Professionals. The APIs enforce the same rule. */
export default async function ProfessionalTeamPage() {
  const { permissions } = await getProfessionalSession();
  if (!hasPermission(permissions, "manageProfessionals", "view")) {
    return (
      <PortalPage title="Team">
        <p className="text-sm text-muted-foreground">Your access level doesn't include managing the team.</p>
      </PortalPage>
    );
  }
  const canModify = hasPermission(permissions, "manageProfessionals", "modify");
  return (
    <PortalPage
      title="Team"
      description={canModify ? "Add and manage professionals, their services, hours, time off and logins." : "Professionals in your business."}
    >
      <ProfessionalList />
    </PortalPage>
  );
}
