import { useState, useEffect } from "react";
import { API } from "../constants";

export function useServerStatus() {
  const [serverActive, setServerActive] = useState(false);
  const [serverLoading, setServerLoading] = useState(true);
  const [model, setModel] = useState(null);

  useEffect(() => {
    const checkStatus = async () => {
      try {
        const r = await fetch(`${API}/status`);
        if (r.ok) {
          const d = await r.json();
          setServerActive(true);
          setModel(d.model || null);
        } else {
          setServerActive(false);
        }
      } catch {
        setServerActive(false);
      } finally {
        setServerLoading(false);
      }
    };

    checkStatus();
    const interval = setInterval(checkStatus, 10000);
    return () => clearInterval(interval);
  }, []);

  return { serverActive, serverLoading, model };
}
