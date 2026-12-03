import test from "node:test";
import assert from "node:assert/strict";
import { buildEsewaPaymentFields, signEsewaFields, verifyEsewaResponse } from "../../lib/esewa.js";

const TEST_SECRET = "test-only-secret";

test("generates an HMAC-SHA256 signature from ordered eSewa fields", () => {
  const signature = signEsewaFields({
    total_amount: "110",
    transaction_uuid: "ab14a8f2b02c3",
    product_code: "EPAYTEST",
  }, ["total_amount", "transaction_uuid", "product_code"], TEST_SECRET);

  assert.equal(signature, "o1Uzt+xM4sxwgv4GwdJrpHxTKB0yUHa7rtCkGrdEL24=");
});

test("builds a sandbox ePay form with a signed transaction", () => {
  const fields = buildEsewaPaymentFields({
    amount: 125.5,
    transactionUuid: "test-transaction-123",
    productCode: "EPAYTEST",
    successUrl: "https://bookaroo.test/success",
    failureUrl: "https://bookaroo.test/failure",
    secretKey: TEST_SECRET,
  });

  assert.equal(fields.total_amount, "125.50");
  assert.equal(fields.signed_field_names, "total_amount,transaction_uuid,product_code");
  assert.equal(
    fields.signature,
    signEsewaFields(fields, ["total_amount", "transaction_uuid", "product_code"], TEST_SECRET),
  );
});

test("verifies the signed eSewa response and rejects tampering", () => {
  const response = {
    transaction_code: "0LD5CEH",
    status: "COMPLETE",
    total_amount: "100.0",
    transaction_uuid: "test-transaction-123",
    product_code: "EPAYTEST",
    signed_field_names: "transaction_code,status,total_amount,transaction_uuid,product_code,signed_field_names",
  };
  response.signature = signEsewaFields(
    response,
    response.signed_field_names.split(","),
    TEST_SECRET,
  );
  const encoded = Buffer.from(JSON.stringify(response)).toString("base64");

  assert.deepEqual(verifyEsewaResponse(encoded, TEST_SECRET), response);
  const tampered = Buffer.from(JSON.stringify({ ...response, total_amount: "1.0" })).toString("base64");
  assert.throws(() => verifyEsewaResponse(tampered, TEST_SECRET), /signature is invalid/);
});
