"use client";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TableCell, TableRow } from "@/components/ui/table";

/*
 * Shared styling for every shadcn <Table> in the app (admin + business dashboard),
 * so all tables look the same: muted uppercase header, roomy cells, bordered frame.
 */

/* Per-element classes, for tables that set classes on each cell. */
export const tableHeadRowClass = "bg-muted/40 hover:bg-muted/40";
export const tableHeadClass = "h-11 whitespace-nowrap px-4 text-xs font-medium uppercase tracking-wide";
export const tableCellClass = "px-4 py-3";

/* One class for <Table> that applies the same look to all of its header and body cells. */
export const dataTableClass = cn(
  "[&_thead_tr]:bg-muted/40 [&_thead_tr:hover]:bg-muted/40",
  "[&_th]:h-11 [&_th]:whitespace-nowrap [&_th]:px-4 [&_th]:text-xs [&_th]:font-medium [&_th]:uppercase [&_th]:tracking-wide",
  "[&_td]:px-4 [&_td]:py-3"
);

/* Bordered, rounded frame that clips and horizontally scrolls the table. */
export const tableFrameClass = "overflow-hidden rounded-xl border bg-white";

export function TableFrame({ className, children }) {
  return <div className={cn(tableFrameClass, className)}>{children}</div>;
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
  PENDING: { label: "Pending Activation", className: "border-amber-200 bg-amber-50 text-amber-700" },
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

/* Shared tone for free-form status badges (e.g. bookings, customers). */
export const softBadgeClass = "whitespace-nowrap font-medium shadow-none";
