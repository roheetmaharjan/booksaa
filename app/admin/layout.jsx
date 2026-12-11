"use client";
import Loading from "@/components/common/Loading";
import AdminHeader from "@/components/components_admin/AdminHeader";
import { useTransition } from "react";
import { UsersSidebar } from "@/components/components_admin/UsersSidebar";
import { SettingsSidebar } from "@/components/components_admin/SettingsSidebar";

export default function AdminLayout({ children }) {
  const [isPending, startTransition] = useTransition();
  return (
    <div className="min-h-screen bg-slate-50/70">
      <AdminHeader startTransition={startTransition} />
      <main className="mt-14 min-h-[calc(100vh-3.5rem)] min-w-0">
        {isPending ? <Loading /> : children}
      </main>
    </div>
  );
}

/* Shared shell for admin sections that have their own secondary navigation. */
function SectionShell({ sidebar: Sidebar, children }) {
  const [isPending, startTransition] = useTransition();
  return (
    <div className="flex min-h-[calc(100vh-3.5rem)] flex-col md:flex-row">
      <Sidebar startTransition={startTransition} />
      <div className="min-w-0 flex-1">
        {isPending ? (
          <Loading />
        ) : (
          <div className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">{children}</div>
        )}
      </div>
    </div>
  );
}

export function UsersLayout({ children }) {
  return <SectionShell sidebar={UsersSidebar}>{children}</SectionShell>;
}

export function SettingsLayout({ children }) {
  return <SectionShell sidebar={SettingsSidebar}>{children}</SectionShell>;
}
