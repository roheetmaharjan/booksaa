import { createHmac, timingSafeEqual } from "node:crypto";

export const ESEWA_SANDBOX_PAYMENT_URL = "https://rc-epay.esewa.com.np/api/epay/main/v2/form";
export const ESEWA_SANDBOX_STATUS_URL = "https://rc.esewa.com.np/api/epay/transaction/status/";
export const ESEWA_SIGNED_FIELD_NAMES = ["total_amount", "transaction_uuid", "product_code"];

export function signEsewaFields(fields, fieldNames, secretKey) {
  if (!secretKey) throw new Error("eSewa signing key is not configured.");
  const message = fieldNames.map((name) => {
    if (typeof fields[name] !== "string" || !fields[name]) {
      throw new Error(`Missing eSewa signed field: ${name}.`);
    }
    return `${name}=${fields[name]}`;
  }).join(",");

  return createHmac("sha256", secretKey).update(message).digest("base64");
}

export function buildEsewaPaymentFields({
  amount,
  transactionUuid,
  productCode,
  successUrl,
  failureUrl,
  secretKey,
}) {
  const totalAmount = amount.toFixed(2);
  const fields = {
    amount: totalAmount,
    tax_amount: "0",
    total_amount: totalAmount,
    transaction_uuid: transactionUuid,
    product_code: productCode,
    product_service_charge: "0",
    product_delivery_charge: "0",
    success_url: successUrl,
    failure_url: failureUrl,
    signed_field_names: ESEWA_SIGNED_FIELD_NAMES.join(","),
  };
  fields.signature = signEsewaFields(fields, ESEWA_SIGNED_FIELD_NAMES, secretKey);
  return fields;
}

export function verifyEsewaResponse(encodedResponse, secretKey) {
  if (typeof encodedResponse !== "string" || !encodedResponse) {
    throw new Error("Missing eSewa payment response.");
  }

  let response;
  try {
    response = JSON.parse(Buffer.from(encodedResponse.replaceAll(" ", "+"), "base64").toString("utf8"));
  } catch {
    throw new Error("Invalid eSewa payment response.");
  }
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    throw new Error("Invalid eSewa payment response.");
  }

  const fieldNames = typeof response.signed_field_names === "string"
    ? response.signed_field_names.split(",")
    : [];
  if (!fieldNames.length || fieldNames.some((name) => !/^[a-z_]+$/.test(name))) {
    throw new Error("Invalid eSewa response signature fields.");
  }

  const expected = Buffer.from(signEsewaFields(response, fieldNames, secretKey), "base64");
  const actual = Buffer.from(typeof response.signature === "string" ? response.signature : "", "base64");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw new Error("eSewa payment response signature is invalid.");
  }

  return response;
}
