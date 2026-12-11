import { UsersLayout } from "@/app/admin/layout";
import { PageHeader, ComingSoon } from "@/components/components_admin/AdminUI";

export default function CustomersList() {
  return (
    <UsersLayout>
      <PageHeader title="Customers" description="Customers who have booked with businesses on the platform." />
      <ComingSoon title="No customer list yet" description="Customer records will appear here." />
    </UsersLayout>
  );
}
