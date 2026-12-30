const assert = require("assert");
const http = require("http");

// Force deterministic dev test env before importing app modules
process.env.NODE_ENV = "test";
process.env.MOCK_ML_FALLBACK = "true";
process.env.ML_SERVICE_URL = "http://127.0.0.1:59999";

const app = require("../app");
const { validateTransactionFeatures, validateEmail } = require("../utils/validation");
const { parseAndValidateCsv } = require("../utils/csvParser");
const mlServiceClient = require("../services/mlServiceClient");

async function runTests() {
  console.log("Running Member 2 backend smoke tests...\n");

  // 1. Email validation
  assert.strictEqual(validateEmail("analyst@example.com"), true);
  assert.strictEqual(validateEmail("not-an-email"), false);
  console.log("PASS: email validation");

  // 2. Transaction feature validation
  const validPayload = {
    V1: -1.35,
    V2: 0.42,
    V3: 2.53,
    V4: 1.37,
    V10: 0.09,
    V14: -0.31,
    V17: 0.2,
    Amount: 149.62,
  };
  assert.strictEqual(validateTransactionFeatures(validPayload).valid, true);
  assert.strictEqual(
    validateTransactionFeatures({ ...validPayload, Amount: -5 }).valid,
    false
  );
  assert.strictEqual(
    validateTransactionFeatures({ ...validPayload, V14: "abc" }).valid,
    false
  );
  console.log("PASS: transaction feature validation");

  // 3. CSV parsing & validation
  const goodCsv = Buffer.from(
    "V1,V2,V3,V4,V10,V14,V17,Amount\n-1.2,0.5,1.1,0.3,-0.4,-1.8,0.2,120.5\n0.1,-0.3,0.4,0.8,0.2,0.1,-0.1,7500"
  );
  const parsed = parseAndValidateCsv(goodCsv);
  assert.strictEqual(parsed.length, 2);
  assert.strictEqual(parsed[1].Amount, 7500);

  let missingColCaught = false;
  try {
    parseAndValidateCsv(Buffer.from("V1,V2,Amount\n1,2,3"));
  } catch (err) {
    missingColCaught = err.statusCode === 400 && err.message.includes("missing required");
  }
  assert.strictEqual(missingColCaught, true);
  console.log("PASS: CSV parser and required column validation");

  // 4. ML service fallback honesty checks (FastAPI offline)
  const [overview, metrics, importance, health] = await Promise.all([
    mlServiceClient.getModelOverview(),
    mlServiceClient.getModelMetrics(),
    mlServiceClient.getFeatureImportance(),
    mlServiceClient.checkMlHealth(),
  ]);
  assert.strictEqual(overview.available, false);
  assert.strictEqual(overview.data, null);
  assert.strictEqual(metrics.available, false);
  assert.strictEqual(metrics.data, null);
  assert.strictEqual(importance.available, false);
  assert.strictEqual(importance.data, null);
  assert.strictEqual(health.connected, false);
  assert.strictEqual(health.mode, "mock-dev");

  const mockPred = await mlServiceClient.predictSingle(validPayload);
  assert.strictEqual(mockPred.isMock, true);
  assert.strictEqual(mockPred.modelSource, "mock-dev");
  assert.strictEqual(mockPred.fraudProbability, null);
  assert.ok(mockPred.warning.includes("TEMPORARY"));
  console.log("PASS: ML service fallback returns no invented metrics & labels mock clearly");

  // 5. HTTP checks against Express app
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();

  try {
    const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.strictEqual(healthRes.status, 200);
    const healthJson = await healthRes.json();
    assert.strictEqual(healthJson.status, "ok");

    const protectedRes = await fetch(`http://127.0.0.1:${port}/api/dashboard/stats`);
    assert.strictEqual(protectedRes.status, 401);

    const notFoundRes = await fetch(`http://127.0.0.1:${port}/api/does-not-exist`);
    assert.strictEqual(notFoundRes.status, 404);
    console.log("PASS: Express HTTP routes (/api/health 200, protected 401, unknown 404)");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }

  console.log("\nAll Member 2 backend smoke tests passed!");
}

runTests().catch((err) => {
  console.error("Smoke test failed:", err);
  process.exit(1);
});
