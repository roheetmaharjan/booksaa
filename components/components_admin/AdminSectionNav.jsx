"use client";

import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

/*
 * Light, responsive section navigation for /admin sub-areas.
 * Desktop: sticky vertical sidebar. Mobile: horizontally scrollable pill bar.
 */
export function AdminSectionNav({ title, items, startTransition }) {
  const router = useRouter();
  const pathname = usePathname();

  const handleNav = (href) => (e) => {
    e.preventDefault();
    if (startTransition) {
      startTransition(() => router.push(href));
    } else {
      router.push(href);
    }
  };

  const isActive = (url, exact) =>
    exact ? pathname === url : pathname === url || pathname?.startsWith(`${url}/`);

  return (
    <>
      {/* Mobile / tablet */}
      <nav
        aria-label={title}
        className="sticky top-14 z-10 border-b bg-white/95 backdrop-blur md:hidden"
      >
        <div className="flex gap-1 overflow-x-auto px-4 py-2 [scrollbar-width:none]">
          {items.map((item) => {
            const active = isActive(item.url, item.exact);
            return (
              <button
                key={item.url}
                onClick={handleNav(item.url)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <item.icon size={16} weight={active ? "fill" : "regular"} />
                {item.title}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Desktop */}
      <aside className="hidden w-60 shrink-0 border-r bg-white md:block">
        <nav aria-label={title} className="sticky top-14 max-h-[calc(100vh-3.5rem)] overflow-y-auto p-3">
          <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {title}
          </p>
          <ul className="space-y-0.5">
            {items.map((item) => {
              const active = isActive(item.url, item.exact);
              return (
                <li key={item.url}>
                  <button
                    onClick={handleNav(item.url)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors",
                      active
                        ? "bg-primary/10 text-primary"
                        : "text-slate-600 hover:bg-slate-100 hover:text-foreground"
                    )}
                  >
                    <item.icon size={18} weight={active ? "fill" : "regular"} />
                    <span className="truncate">{item.title}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      </aside>
    </>
  );
}
