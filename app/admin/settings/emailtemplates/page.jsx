import { SettingsLayout } from "../../layout";
import { PageHeader, ComingSoon } from "@/components/components_admin/AdminUI";

export default function payments() {
  return (
    <SettingsLayout>
      <PageHeader title="Email Templates" description="Customize the emails sent to businesses and customers." />
      <ComingSoon title="Nothing to configure yet" description="Email templates will appear here." />
    </SettingsLayout>
  );
}
