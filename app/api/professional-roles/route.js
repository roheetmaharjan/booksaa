import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getProfessionalSession, PROFESSIONAL_ROLE } from "@/lib/professional-session";
import { hasPermission } from "@/constants/access-levels";

// Professional roles (job titles such as "Stylist"). Note: these are shared by every business
// (ProfessionalRole has no vendorId); see documentation/PROFESSIONAL_PORTAL_PLAN.md section 9.

/** Owners and platform admins, or staff with Manage Professionals in `mode`. */
async function authorize(mode) {
  const session = await getCurrentSession();
  if (!session) return { status: 401, error: "Unauthorized" };
  if (["ADMIN", "VENDOR"].includes(session.role)) return null;
  if (session.role === PROFESSIONAL_ROLE) {
    try {
      const { permissions } = await getProfessionalSession();
      if (hasPermission(permissions, "manageProfessionals", mode)) return null;
      return { status: 403, error: "Your access level doesn't allow this." };
    } catch (error) {
      return { status: error.status || 403, error: error.message };
    }
  }
  return { status: 401, error: "Unauthorized" };
}

export async function GET() {
  try {
    const denied = await authorize("view");
    if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });

    const roles = await prisma.professionalRole.findMany({
      orderBy: { name: "asc" },
    });
    return NextResponse.json(roles);
  } catch (err) {
    console.error(err);
    return NextResponse.json({ error: "Failed to fetch roles" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    const denied = await authorize("modify");
    if (denied) return NextResponse.json({ error: denied.error }, { status: denied.status });

    const { name } = await req.json();
    const roleName = String(name || "").trim();

    if (!roleName) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    const role = await prisma.professionalRole.create({
      data: { name: roleName },
    });

    return NextResponse.json(role, { status: 201 });
  } catch (error) {
    if (error?.code === "P2002") {
      return NextResponse.json({ error: "Role already exists" }, { status: 409 });
    }

    console.error(error);
    return NextResponse.json({ error: "Failed to create role" }, { status: 500 });
  }
}
