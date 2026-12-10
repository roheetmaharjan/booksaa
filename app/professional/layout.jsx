import { redirect } from "next/navigation";
import { getProfessionalSession } from "@/lib/professional-session";
import { getAccessLevel, hasPermission } from "@/constants/access-levels";
import { ProfessionalLayoutShell } from "@/components/professional_portal/ProfessionalLayoutShell";
import SignOutButton from "./SignOutButton";

export const metadata = { title: "Booksaa — Professional portal" };

/**
 * Professional portal frame. The professional is re-checked against the database on every
 * request (lib/professional-session.js); middleware already keeps other roles out.
 */
export default async function ProfessionalLayout({ children }) {
  let context;
  try {
    context = await getProfessionalSession();
  } catch (error) {
    if (error.status === 401) redirect("/auth/login?url=/professional");
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#062B3D] px-6">
        <section className="w-full max-w-[440px] rounded-2xl bg-white px-7 py-8 shadow-sm">
          <h1 className="mb-2 text-2xl font-bold text-slate-900">Can't open your portal</h1>
          <p role="alert" className="mb-6 text-sm text-slate-600">{error.message}</p>
          <SignOutButton />
        </section>
      </main>
    );
  }

  const { professional, permissions } = context;
  const viewer = {
    name: professional.name,
    businessName: professional.vendor.name,
    accessLevelName: professional.accessLevelRef?.name || getAccessLevel(professional.accessLevel)?.label || "Professionals",
    canViewTeam: hasPermission(permissions, "manageProfessionals", "view"),
    canViewAccessLevels: hasPermission(permissions, "manageAccessLevels", "view"),
  };

  return <ProfessionalLayoutShell viewer={viewer}>{children}</ProfessionalLayoutShell>;
}
