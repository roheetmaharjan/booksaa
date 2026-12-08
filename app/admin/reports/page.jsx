import { PageHeader, ComingSoon } from "@/components/components_admin/AdminUI";

export default function reports() {
  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader title="Reports" description="Platform-wide reporting and analytics." />
      <ComingSoon title="Reports coming soon" />
    </div>
  );
}
