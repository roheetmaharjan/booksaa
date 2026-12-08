import { PageHeader, ComingSoon } from "@/components/components_admin/AdminUI";

export default function support() {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="Support" description="Help requests from businesses and customers." />
      <ComingSoon title="Support coming soon" />
    </div>
  );
}
