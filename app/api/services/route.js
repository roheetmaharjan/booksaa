import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentSession } from "@/lib/auth";

export async function GET() {
  try {
    const session = await getCurrentSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let where;
    if (session.role === "ADMIN") {
      where = {};
    } else if (session.role === "VENDOR") {
      const vendor = await prisma.vendors.findUnique({ where: { userId: session.id }, select: { id: true } });
      if (!vendor) return NextResponse.json({ error: "Business not found for this account." }, { status: 404 });
      where = { vendorId: vendor.id };
    } else {
      return NextResponse.json({ error: "You do not have permission to list services." }, { status: 403 });
    }

    const results = await prisma.service.findMany({ where });
    return NextResponse.json(results, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("Error Fetching data", err);
    return NextResponse.json({ error: "Error fetching" }, { status: 500 });
  }
}
