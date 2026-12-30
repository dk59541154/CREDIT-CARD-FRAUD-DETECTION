import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
        configure: (proxy) => {
          proxy.on("error", (err, _req, res) => {
            if (!res.headersSent) {
              res.writeHead(503, { "Content-Type": "application/json" });
            }
            res.end(
              JSON.stringify({
                success: false,
                message:
                  "Cannot connect to the Node.js backend at http://localhost:5000. Make sure MongoDB is configured and run 'npm run dev' inside backend/.",
                error: err.code || err.message,
              })
            );
          });
        },
      },
    },
  },
});
