import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { toMinorCurrencyUnits } from "@/lib/booking-deposit";
import { ESEWA_SANDBOX_STATUS_URL } from "@/lib/esewa";

export async function POST(request, { params }) {
  try {
    const { slug } = await params;
    const body = await request.json();
    const transactionUuid = typeof body.transactionUuid === "string" ? body.transactionUuid : "";
    if (!transactionUuid) {
      return NextResponse.json({ success: false, message: "eSewa transaction UUID is required." }, { status: 400 });
    }

    const booking = await prisma.bookings.findUnique({
      where: { esewaTransactionUuid: transactionUuid },
      include: { service: { select: { vendorId: true } } },
    });
    if (!booking) {
      return NextResponse.json({ success: false, message: "eSewa payment booking not found." }, { status: 404 });
    }
    const vendor = await prisma.vendors.findFirst({
      where: { id: booking.service.vendorId, slug },
      select: { id: true, esewaProductCode: true },
    });
    if (!vendor?.esewaProductCode) {
      return NextResponse.json({ success: false, message: "eSewa sandbox is not configured for this business." }, { status: 503 });
    }

    const statusUrl = new URL(ESEWA_SANDBOX_STATUS_URL);
    statusUrl.searchParams.set("product_code", vendor.esewaProductCode);
    statusUrl.searchParams.set("total_amount", Number(booking.depositAmount).toFixed(2));
    statusUrl.searchParams.set("transaction_uuid", transactionUuid);
    let statusResponse;
    try {
      statusResponse = await fetch(statusUrl, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      return NextResponse.json({ success: false, message: "Unable to reach eSewa to verify the payment status. If funds were deducted, contact the business." }, { status: 502 });
    }
    let transactionStatus;
    try {
      transactionStatus = await statusResponse.json();
    } catch {
      return NextResponse.json({ success: false, message: "Unable to verify the eSewa payment status. If funds were deducted, contact the business." }, { status: 502 });
    }
    if (!statusResponse.ok || !transactionStatus || typeof transactionStatus !== "object" || Array.isArray(transactionStatus)) {
      return NextResponse.json({ success: false, message: "Unable to verify the eSewa payment status. If funds were deducted, contact the business." }, { status: 502 });
    }
    if (transactionStatus.status === "COMPLETE") {
      const amountMatches = Number.isFinite(Number(transactionStatus.total_amount))
        && toMinorCurrencyUnits(Number(transactionStatus.total_amount), "NPR") === toMinorCurrencyUnits(Number(booking.depositAmount), "NPR");
      const responseMatches = transactionStatus.product_code === vendor.esewaProductCode
        && transactionStatus.transaction_uuid === transactionUuid
        && amountMatches;
      if (!responseMatches) {
        return NextResponse.json({ success: false, message: "eSewa reported a payment that could not be matched to this booking. Contact the business immediately." }, { status: 502 });
      }
      return NextResponse.json({ success: true, paymentComplete: true });
    }

    await prisma.bookings.updateMany({
      where: { id: booking.id, status: "PENDING_PAYMENT" },
      data: { status: "PAYMENT_EXPIRED", paymentStatus: "FAILED" },
    });
    return NextResponse.json({ success: true, paymentComplete: false });
  } catch (error) {
    console.error("eSewa payment failure callback failed:", error);
    return NextResponse.json(
      { success: false, message: error.message || "Unable to verify the eSewa payment status." },
      { status: error.status || 500 },
    );
  }
}
