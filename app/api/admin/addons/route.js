import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function requireAdmin() {
  const session = await getCurrentSession();
  return session?.role === "ADMIN";
}

export async function GET() {
  if (!await requireAdmin()) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const addOns = await prisma.addOn.findMany({ orderBy: { name: "asc" } });
  return NextResponse.json({ addOns });
}

export async function POST(request) {
  if (!await requireAdmin()) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  try {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const key = String(body.key || name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
    const monthlyPrice = Number(body.monthlyPrice);
    if (!name || !key || !Number.isFinite(monthlyPrice) || monthlyPrice < 0) {
      return NextResponse.json({ error: "A name and a valid non-negative monthly price are required." }, { status: 400 });
    }
    const addOn = await prisma.addOn.create({
      data: {
        key,
        name,
        monthlyPrice: body.isFree ? 0 : monthlyPrice,
        isFree: !!body.isFree,
        featureAvailable: body.featureAvailable !== false,
        availableForPurchase: body.availableForPurchase !== false,
      },
    });
    return NextResponse.json({ addOn }, { status: 201 });
  } catch (error) {
    console.error("Failed to create add-on:", error);
    return NextResponse.json(
      { error: error.code === "P2002" ? "An add-on with this key already exists." : "Unable to create add-on." },
      { status: error.code === "P2002" ? 409 : 500 },
    );
  }
}
