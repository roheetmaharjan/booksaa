"use client";

import { SearchIcon, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

/* Shared, presentation-only building blocks for the /admin area. */

// Table building blocks are shared with the business dashboard.
export {
  TableCard,
  TableLoadingRows,
  TableEmptyRow,
  StatusBadge,
  tableHeadRowClass,
  tableHeadClass,
  tableCellClass,
  dataTableClass,
  tableFrameClass,
  TableFrame,
} from "@/components/common/DataTable";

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
