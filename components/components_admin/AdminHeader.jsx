"use client";
import { useState } from "react";
import Image from "next/image";
import { SquaresFourIcon, GearIcon, UsersIcon, ChartBarIcon, QuestionIcon } from "@phosphor-icons/react";
import { signOut } from "@/lib/auth-client";
import { usePathname, useRouter } from "next/navigation";
import { ClipboardList, LogOut, Menu } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const navItems = [
  { title: "Dashboard", href: "/admin", icon: SquaresFourIcon, exact: true },
  // "Accounts" covers users, businesses and customers.
  { title: "Accounts", href: "/admin/users", icon: UsersIcon, match: ["/admin/users", "/admin/businesses", "/admin/customers"] },
  { title: "Forms", href: "/admin/forms", icon: ClipboardList },
  { title: "Demo Requests", href: "/admin/demo-requests", icon: ClipboardList },
  { title: "Settings", href: "/admin/settings", icon: GearIcon },
  { title: "Reports", href: "/admin/reports", icon: ChartBarIcon },
  { title: "Support", href: "/admin/support", icon: QuestionIcon },
];

function isItemActive(item, pathname) {
  if (!pathname) return false;
  if (item.exact) return pathname === item.href;
  const prefixes = item.match || [item.href];
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export default function AdminHeader({ startTransition }) {
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleNav = (href) => (e) => {
    e.preventDefault();
    setMobileOpen(false);
    if (startTransition) {
      startTransition(() => {
        router.push(href);
      });
    } else {
      router.push(href);
    }
  };

  const handleSignOut = () => signOut({ callbackUrl: "/auth/login" });

  return (
    <header className="fixed top-0 z-20 h-14 w-full border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="flex h-full items-center justify-between gap-4 px-4 lg:px-6">
        <div className="flex shrink-0 items-center">
          <Image src="/logo.png" width="120" height="100" alt="Bookaroo" className="h-auto w-[110px]" />
        </div>

        <nav className="hidden flex-1 items-center justify-center gap-1 lg:flex">
          {navItems.map((item) => {
            const active = isItemActive(item, pathname);
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                onClick={handleNav(item.href)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-slate-600 hover:bg-slate-100 hover:text-foreground"
                )}
              >
                <Icon size={18} weight={active ? "fill" : "regular"} className="h-[18px] w-[18px]" />
                {item.title}
              </button>
            );
          })}
        </nav>

        <div className="hidden lg:flex">
          <Button variant="ghost" size="sm" onClick={handleSignOut} className="text-slate-600">
            <LogOut />
            Sign Out
          </Button>
        </div>

        <div className="flex lg:hidden">
          <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setMobileOpen(true)}>
            <Menu className="!h-5 !w-5" />
          </Button>
        </div>
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="right" className="flex w-72 flex-col gap-0 p-0">
          <SheetHeader className="border-b px-4 py-4 text-left">
            <SheetTitle className="text-base">Admin menu</SheetTitle>
          </SheetHeader>
          <nav className="flex-1 space-y-1 overflow-y-auto p-3">
            {navItems.map((item) => {
              const active = isItemActive(item, pathname);
              const Icon = item.icon;
              return (
                <button
                  key={item.title}
                  onClick={handleNav(item.href)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium transition-colors",
                    active
                      ? "bg-primary/10 text-primary"
                      : "text-slate-600 hover:bg-slate-100 hover:text-foreground"
                  )}
                >
                  <Icon size={18} weight={active ? "fill" : "regular"} className="h-[18px] w-[18px]" />
                  {item.title}
                </button>
              );
            })}
          </nav>
          <div className="border-t p-3">
            <Button variant="outline" className="w-full" onClick={handleSignOut}>
              <LogOut />
              Sign Out
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </header>
  );
}
