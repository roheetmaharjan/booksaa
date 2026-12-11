"use client";
import { useSession } from "@/lib/auth-client";
import { PageHeader } from "@/components/components_admin/AdminUI";

export default function AdminPage() {
  const { data: session } = useSession();

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title={`Welcome to admin page, ${session?.user?.name || ""}`.trim()}
        description="Manage accounts, businesses, settings and more from the menu above."
      />
    </div>
  );
}
