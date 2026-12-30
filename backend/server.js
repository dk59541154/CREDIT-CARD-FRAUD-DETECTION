const app = require("./app");
const connectDatabase = require("./config/db");
const env = require("./config/env");

async function startServer() {
  try {
    await connectDatabase();

    app.listen(env.port, () => {
      console.log(
        `[Server] Running on http://localhost:${env.port} (${env.nodeEnv})`
      );
      console.log(`[Server] ML Service target: ${env.mlServiceUrl}`);
      console.log(
        `[Server] Temporary MOCK_ML_FALLBACK: ${env.mockMlFallback ? "ENABLED (dev only)" : "DISABLED"}`
      );
    });
  } catch (error) {
    console.error("[Server] Failed to start:", error.message);
    process.exit(1);
  }
}

startServer();
