"use client";

import { SearchIcon, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { TableCell, TableRow } from "@/components/ui/table";

/* Shared, presentation-only building blocks for the /admin area. */

export function PageHeader({ title, description, actions, className }) {
  return (
    <div className={cn("mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function TableCard({ toolbar, footer, children, className }) {
  return (
    <Card className={cn("overflow-hidden bg-white shadow-sm", className)}>
      {toolbar && (
        <div className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          {toolbar}
        </div>
      )}
      {children}
      {footer && <div className="border-t px-4 py-3 text-sm text-muted-foreground">{footer}</div>}
    </Card>
  );
}

export function SearchInput({ value, onChange, placeholder = "Search...", className }) {
  return (
    <div className={cn("relative w-full sm:max-w-xs", className)}>
      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        className="h-9 bg-white pl-9"
      />
    </div>
  );
}

/* Table header row styling shared by every admin table. */
export const tableHeadRowClass = "bg-muted/40 hover:bg-muted/40";
export const tableHeadClass = "h-11 whitespace-nowrap px-4 text-xs font-medium uppercase tracking-wide";
export const tableCellClass = "px-4 py-3";

export function TableLoadingRows({ columns, rows = 4 }) {
  return Array.from({ length: rows }).map((_, r) => (
    <TableRow key={`loading-${r}`} className="hover:bg-transparent">
      {Array.from({ length: columns }).map((__, c) => (
        <TableCell key={c} className={tableCellClass}>
          <Skeleton className="h-4 w-full max-w-[160px]" />
        </TableCell>
      ))}
    </TableRow>
  ));
}

export function TableEmptyRow({ columns, icon: Icon, title, description }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell colSpan={columns} className="h-40 text-center">
        <div className="flex flex-col items-center justify-center gap-1">
          {Icon && (
            <span className="mb-2 flex h-10 w-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Icon className="h-5 w-5" />
            </span>
          )}
          <p className="font-medium text-foreground">{title}</p>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
      </TableCell>
    </TableRow>
  );
}

const STATUS_STYLES = {
  ACTIVE: { label: "Active", className: "border-emerald-200 bg-emerald-50 text-emerald-700" },
  TRIAL_ACTIVE: { label: "Trial Active", className: "border-blue-200 bg-blue-50 text-blue-700" },
  TRIAL_EXPIRING: { label: "Trial Expiring", className: "border-amber-200 bg-amber-50 text-amber-700" },
  TRIAL_EXPIRED: { label: "Trial Expired", className: "border-red-200 bg-red-50 text-red-700" },
  INACTIVE: { label: "Inactive", className: "border-slate-200 bg-slate-100 text-slate-600" },
};

/* Renders a status pill. `fallback` controls what unknown statuses render as. */
export function StatusBadge({ status, fallback = "INACTIVE", className }) {
  const style = STATUS_STYLES[status] || (fallback ? STATUS_STYLES[fallback] : null);
  if (!style) return null;
  return (
    <Badge variant="outline" className={cn("gap-1.5 whitespace-nowrap font-medium shadow-none", style.className, className)}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {style.label}
    </Badge>
  );
}

export function Initials({ name, className }) {
  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-lg border bg-primary/10 font-semibold uppercase text-primary",
        className
      )}
    >
      {name?.trim()?.charAt(0) || "?"}
    </span>
  );
}

/* Label / value pair used on detail cards. */
export function DetailItem({ label, children, className }) {
  return (
    <div className={cn("grid gap-1 py-3 sm:grid-cols-[180px_1fr] sm:gap-4", className)}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-foreground">{children}</dd>
    </div>
  );
}

export function DetailList({ children, className }) {
  return <dl className={cn("divide-y", className)}>{children}</dl>;
}

export function Stat({ label, children }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <div className="mt-1 truncate text-sm font-medium text-foreground">{children}</div>
    </div>
  );
}

export function PageLoader({ label = "Loading..." }) {
  return (
    <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      {label}
    </div>
  );
}

/* Horizontally scrollable wrapper so long TabsLists never break the layout on mobile. */
export function ScrollTabs({ children, className }) {
  return (
    <div className={cn("-mx-1 max-w-full overflow-x-auto px-1 pb-1 [scrollbar-width:thin]", className)}>
      {children}
    </div>
  );
}

export function ComingSoon({ title = "Coming soon", description }) {
  return (
    <Card className="flex flex-col items-center justify-center gap-1 border-dashed bg-white px-6 py-14 text-center shadow-none">
      <p className="font-medium text-foreground">{title}</p>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </Card>
  );
}
