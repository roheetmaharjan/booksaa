"use client";
import {
  GearIcon,
  StackIcon,
  CreditCardIcon,
  BellIcon,
  GavelIcon,
  EnvelopeIcon,
  FileTextIcon,
  PuzzlePieceIcon,
} from "@phosphor-icons/react";
import { AdminSectionNav } from "./AdminSectionNav";

// Menu items.
const items = [
  {
    title: "General",
    url: "/admin/settings",
    icon: GearIcon,
    exact: true,
  },
  {
    title: "Categories",
    url: "/admin/settings/categories",
    icon: StackIcon,
  },
  {
    title: "Payment",
    url: "/admin/settings/payments",
    icon: CreditCardIcon,
  },
  {
    title: "Notification",
    url: "/admin/settings/notification",
    icon: BellIcon,
  },
  {
    title: "Legal",
    url: "/admin/settings/legal",
    icon: GavelIcon,
  },
  {
    title: "Email Templates",
    url: "/admin/settings/emailtemplates",
    icon: EnvelopeIcon,
  },
  {
    title: "Plans",
    url: "/admin/settings/plans",
    icon: FileTextIcon,
  },
  {
    title: "Add-ons",
    url: "/admin/settings/addons",
    icon: PuzzlePieceIcon,
  },
];

export function SettingsSidebar({ startTransition }) {
  return <AdminSectionNav title="Settings" items={items} startTransition={startTransition} />;
}
