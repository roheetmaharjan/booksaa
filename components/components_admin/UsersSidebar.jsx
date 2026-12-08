"use client";
import { UsersIcon, StorefrontIcon, UsersFourIcon } from "@phosphor-icons/react";
import { AdminSectionNav } from "./AdminSectionNav";

// Menu items.
const items = [
  {
    title: "Users",
    url: "/admin/users",
    icon: UsersIcon,
  },
  {
    title: "Businesses",
    url: "/admin/businesses",
    icon: StorefrontIcon,
  },
  {
    title: "Customers",
    url: "/admin/customers",
    icon: UsersFourIcon,
  },
];

export function UsersSidebar({ startTransition }) {
  return <AdminSectionNav title="Accounts" items={items} startTransition={startTransition} />;
}
