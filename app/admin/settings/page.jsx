import { SettingsLayout } from "../layout";
import { PageHeader, ComingSoon } from "@/components/components_admin/AdminUI";

export default function AdminSettings() {
  return (
    <SettingsLayout>
      <PageHeader title="General Settings" description="Platform-wide preferences for the admin area." />
      <ComingSoon title="Nothing to configure yet" description="General settings will appear here." />
    </SettingsLayout>
  );
}
