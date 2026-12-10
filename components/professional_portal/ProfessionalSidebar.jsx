"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, ClipboardList, Home, Scissors, ShieldCheck, UserRound, Users } from "lucide-react";
import { SignOutIcon } from "@phosphor-icons/react";
import { signOut } from "@/lib/auth-client";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

const MY_WORK = [
  { title: "Dashboard", url: "/professional", icon: Home },
  { title: "My Bookings", url: "/professional/bookings", icon: ClipboardList },
  { title: "Schedule", url: "/professional/schedule", icon: CalendarDays },
  { title: "My Services", url: "/professional/services", icon: Scissors },
  { title: "Profile", url: "/professional/profile", icon: UserRound },
];

function NavItem({ item, pathname }) {
  const isActive = item.url === "/professional" ? pathname === item.url : pathname.startsWith(item.url);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild tooltip={item.title} isActive={isActive} className="h-10 px-3 data-[active=true]:bg-primary data-[active=true]:text-[#062B3D]">
        <Link href={item.url}>
          <item.icon />
          <span>{item.title}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

/**
 * Navigation for professionals: their own work, plus Team and Access Levels when their access
 * level allows viewing them. Separate from the business owner's sidebar.
 */
export function ProfessionalSidebar({ viewer }) {
  const pathname = usePathname();
  const manageItems = [
    viewer.canViewTeam && { title: "Team", url: "/professional/team", icon: Users },
    viewer.canViewAccessLevels && { title: "Access Levels", url: "/professional/access-levels", icon: ShieldCheck },
  ].filter(Boolean);
  const initial = viewer.name?.trim().charAt(0).toUpperCase() || "P";

  return (
    <Sidebar collapsible="icon" className="top-0 !border-r-0">
      <SidebarHeader className="p-4">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-white text-sm font-semibold text-[#062B3D]">
            {viewer.businessName?.trim().charAt(0).toUpperCase() || "B"}
          </span>
          <div className="min-w-0 group-data-[collapsible=icon]:hidden">
            <p className="truncate text-sm font-semibold text-white">{viewer.businessName}</p>
            <p className="truncate text-xs text-slate-300">Professional portal</p>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="py-3">
        <SidebarGroup>
          <SidebarGroupLabel>My work</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {MY_WORK.map((item) => <NavItem key={item.url} item={item} pathname={pathname} />)}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
        {manageItems.length > 0 && (
          <SidebarGroup>
            <SidebarGroupLabel>Manage</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {manageItems.map((item) => <NavItem key={item.url} item={item} pathname={pathname} />)}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>

      <SidebarFooter className="p-2 sidebar-footer">
        <SidebarMenu>
          <SidebarMenuItem>
            <div className="flex items-center gap-2 px-2 py-1 group-data-[collapsible=icon]:hidden">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-800">{initial}</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">{viewer.name}</p>
                <p className="truncate text-xs text-slate-300">{viewer.accessLevelName}</p>
              </div>
            </div>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Log out" className="h-10 px-3" onClick={() => signOut({ callbackUrl: "/auth/login" })}>
              <SignOutIcon />
              <span>Log out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
