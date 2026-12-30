import { useEffect, useState, useCallback } from "react";
import { modelService } from "../services/modelService";

export function useModelStatus() {
  const [health, setHealth] = useState(null);
  const [checking, setChecking] = useState(true);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      const data = await modelService.getHealth();
      setHealth(data.mlService || null);
    } catch {
      setHealth({
        connected: false,
        mode: "disconnected",
        message: "Unable to reach backend ML status endpoint.",
      });
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { health, checking, refresh };
}
