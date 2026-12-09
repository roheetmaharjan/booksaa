import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isAssignableAccessLevel } from "@/constants/access-levels";
import { assertBusinessAccess } from "@/lib/settings-access";

/**
 * Loads the professional and checks the caller owns its business (or is an ADMIN).
 * Returns { professional } or { response } with the error to send.
 */
async function loadAuthorizedProfessional(params) {
  const { id } = await params;
  if (!id) return { response: NextResponse.json({ error: "Professional ID missing" }, { status: 400 }) };

  const professional = await prisma.professional.findUnique({ where: { id } });
  if (!professional) return { response: NextResponse.json({ error: "Professional not found" }, { status: 404 }) };

  try {
    await assertBusinessAccess(professional.vendorId);
  } catch (error) {
    return { response: NextResponse.json({ error: error.message }, { status: error.status || 403 }) };
  }
  return { professional };
}

export async function DELETE(req, { params }) {
  try {
    const { professional, response } = await loadAuthorizedProfessional(params);
    if (response) return response;

    const deletedProfessional = await prisma.professional.delete({
      where: { id: professional.id },
    });

    return NextResponse.json(deletedProfessional, { status: 200 });
  } catch (error) {
    console.error("Delete professional failed:", error);
    return NextResponse.json({ error: "Cannot delete professional" }, { status: 400 });
  }
}

export async function PATCH(req, { params }) {
  try {
    const { professional, response } = await loadAuthorizedProfessional(params);
    if (response) return response;

    const { name, email, roleId, status, phone, locationId, accessLevel } = await req.json();

    if (!name || !roleId || !status || !phone || !email) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    if (accessLevel !== undefined && !isAssignableAccessLevel(accessLevel)) {
      return NextResponse.json({ error: "Select a valid access level" }, { status: 400 });
    }

    if (locationId) {
      const location = await prisma.location.findFirst({
        where: { id: locationId, vendorId: professional.vendorId },
        select: { id: true },
      });
      if (!location) {
        return NextResponse.json({ error: "Location not found for this business" }, { status: 404 });
      }
    }

    const updatedProfessional = await prisma.professional.update({
      where: { id: professional.id },
      data: {
        name,
        roleId,
        status,
        email,
        phone,
        locationId: locationId || undefined,
        accessLevel,
      },
    });

    return NextResponse.json(updatedProfessional, { status: 200 });
  } catch (error) {
    console.error("Update fail: ", error);
    return NextResponse.json(
      { error: error.message || "Cannot Edit Professional" },
      { status: 400 }
    );
  }
}

export async function GET(req, { params }) {
  try {
    const { professional, response } = await loadAuthorizedProfessional(params);
    if (response) return response;
    return NextResponse.json(professional, { status: 200 });
  } catch (error) {
    console.error("Fetch professional failed:", error);
    return NextResponse.json(
      { error: "Failed to fetch professional" },
      { status: 500 }
    );
  }
}
