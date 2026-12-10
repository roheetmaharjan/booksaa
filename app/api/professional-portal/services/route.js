import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getPortalContext, portalErrorResponse } from "@/lib/professional-portal";

/** Services assigned to the signed-in professional, with the business currency for prices. */
export async function GET() {
  try {
    const { professional, currencyCode } = await getPortalContext();
    const services = await prisma.service.findMany({
      where: { professionals: { some: { id: professional.id } } },
      select: {
        id: true,
        name: true,
        description: true,
        duration: true,
        price: true,
        color: true,
        location: { select: { name: true, address: true } },
      },
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ currencyCode, services });
  } catch (error) {
    return portalErrorResponse(error, "Unable to load your services.");
  }
}
