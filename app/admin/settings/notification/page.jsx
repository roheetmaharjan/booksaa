import { SettingsLayout } from "../../layout";
import { PageHeader, ComingSoon } from "@/components/components_admin/AdminUI";

export default function notification() {
  return (
    <SettingsLayout>
      <PageHeader title="Notifications" description="Choose which notifications the platform sends." />
      <ComingSoon title="Nothing to configure yet" description="Notification settings will appear here." />
    </SettingsLayout>
  );
}
