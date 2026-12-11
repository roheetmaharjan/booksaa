import { SettingsLayout } from "../../layout";
import { PageHeader, ComingSoon } from "@/components/components_admin/AdminUI";

export default function payments() {
  return (
    <SettingsLayout>
      <PageHeader title="Legals" description="Terms, privacy policy and other legal documents." />
      <ComingSoon title="Nothing to configure yet" description="Legal documents will appear here." />
    </SettingsLayout>
  );
}
