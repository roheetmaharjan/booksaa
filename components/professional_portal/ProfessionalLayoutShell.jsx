"use client";

import { ProfessionalSidebar } from "@/components/professional_portal/ProfessionalSidebar";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";

/** Same frame as the business dashboard, with the professional's own navigation. */
export function ProfessionalLayoutShell({ viewer, children }) {
  return (
    <SidebarProvider
      defaultOpen
      className="min-h-screen overflow-hidden bg-[#062B3D]"
      style={{
        "--sidebar-width": "16rem",
        "--sidebar-width-mobile": "18rem",
        "--sidebar-width-icon": "4rem",
      }}
    >
      <ProfessionalSidebar viewer={viewer} />
      <SidebarInset className="content-area overflow-y-auto rounded-xl border bg-white shadow-lg">
        <div className="flex items-center gap-2 border-b px-4 py-2 md:hidden">
          <SidebarTrigger />
          <span className="text-sm font-medium">{viewer.businessName}</span>
        </div>
        {children}
      </SidebarInset>
    </SidebarProvider>
  );
}

/** Page heading used across the portal. */
export function PortalPage({ title, description, actions, children }) {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </div>
  );
}
