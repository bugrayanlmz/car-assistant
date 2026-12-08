import { useState, useEffect, useRef } from "react";
import { API } from "../constants";
import { getCurrentTime } from "../utils/helpers";
import { useServerStatus } from "./useServerStatus";

// Reads FastAPI's {"detail": ...} error body, falling back to the status code.
async function readError(response) {
  try {
    const body = await response.json();
    if (typeof body.detail === "string") return body.detail;
  } catch {
    // body was not JSON
  }
  return `Server error (HTTP ${response.status})`;
}

export function useRagAssistant() {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [vehicles, setVehicles] = useState([]);
  const [vehiclesLoading, setVehiclesLoading] = useState(false);
  const [activeVehicle, setActiveVehicle] = useState(null);
  const [loadingVehicleId, setLoadingVehicleId] = useState(null);
  const [vehicleError, setVehicleError] = useState(null);
  const streamAbortRef = useRef(null);

  const { serverActive, serverLoading, model } = useServerStatus();

  useEffect(() => {
    if (!serverActive) return;
    const fetchVehicles = async () => {
      setVehiclesLoading(true);
      try {
        const r = await fetch(`${API}/vehicles`);
        if (r.ok) {
          const d = await r.json();
          setVehicles(d.vehicles || []);
        }
      } catch (e) {
        console.error("Failed to fetch vehicle list:", e);
      } finally {
        setVehiclesLoading(false);
      }
    };
    fetchVehicles();
  }, [serverActive]);

  const selectVehicle = async (vehicle) => {
    if (activeVehicle?.id === vehicle.id) return;
    setLoadingVehicleId(vehicle.id);
    setVehicleError(null);
    try {
      const r = await fetch(`${API}/select_vehicle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vehicle_id: vehicle.id }),
      });
      if (!r.ok) {
        setVehicleError(await readError(r));
        return;
      }
      // Only switch (and clear the chat) once the new vehicle is really ready.
      streamAbortRef.current?.abort();
      setMessages([]);
      setLoading(false);
      setActiveVehicle(vehicle);
    } catch (e) {
      console.error("Failed to select vehicle:", e);
      setVehicleError("Cannot reach server.");
    } finally {
      setLoadingVehicleId(null);
    }
  };

  const askQuestion = async (question) => {
    if (!question.trim() || !activeVehicle) return;

    const newMessage = { id: Date.now(), role: "user", content: question, time: getCurrentTime() };
    const aiMessageId = Date.now() + 1;

    setMessages((m) => [...m, newMessage]);
    setLoading(true);

    let aiMessageCreated = false;
    const ensureAiMessage = () => {
      if (aiMessageCreated) return;
      aiMessageCreated = true;
      setLoading(false);
      setMessages((m) => [
        ...m,
        { id: aiMessageId, role: "ai", content: "", sources: [], time: getCurrentTime() },
      ]);
    };
    const appendToAiMessage = (text) => {
      ensureAiMessage();
      setMessages((m) => m.map((msg) =>
        msg.id === aiMessageId ? { ...msg, content: msg.content + text } : msg
      ));
    };

    const controller = new AbortController();
    streamAbortRef.current = controller;

    // Handles one complete SSE event. Returns true when the stream is finished.
    const handleEvent = (event) => {
      for (const line of event.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr) continue;
        if (dataStr === "[DONE]") return true;

        let parsed;
        try {
          parsed = JSON.parse(dataStr);
        } catch (err) {
          console.error("Stream parse error:", err, dataStr);
          continue;
        }

        if (parsed.type === "sources") {
          ensureAiMessage();
          setMessages((m) => m.map((msg) =>
            msg.id === aiMessageId ? { ...msg, sources: parsed.sources } : msg
          ));
        } else if (parsed.type === "chunk") {
          appendToAiMessage(parsed.content);
        } else if (parsed.type === "error") {
          appendToAiMessage("\n\nError: " + parsed.content);
        }
      }
      return false;
    };

    try {
      const r = await fetch(`${API}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, vehicle_id: activeVehicle.id }),
        signal: controller.signal,
      });

      if (!r.ok) {
        appendToAiMessage("Error: " + (await readError(r)));
        return;
      }

      const reader = r.body.getReader();
      const decoder = new TextDecoder("utf-8");
      // A network read can end in the middle of an event, so keep the
      // unfinished tail and only parse events once their "\n\n" has arrived.
      let buffer = "";
      let finished = false;

      while (!finished) {
        const { done, value } = await reader.read();
        buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });

        const events = buffer.split("\n\n");
        buffer = done ? "" : events.pop();

        for (const event of events) {
          if (handleEvent(event)) {
            finished = true;
            break;
          }
        }
        if (done) break;
      }
      if (finished) reader.cancel().catch(() => {});
    } catch (e) {
      if (e.name === "AbortError") return; // user switched vehicle mid-answer
      appendToAiMessage((aiMessageCreated ? "\n\n" : "") + "(Cannot reach server/Network error)");
    } finally {
      if (streamAbortRef.current === controller) {
        streamAbortRef.current = null;
        setLoading(false);
      }
    }
  };

  return {
    messages,
    loading,
    vehicles,
    vehiclesLoading,
    activeVehicle,
    loadingVehicleId,
    vehicleError,
    serverActive,
    serverLoading,
    model,
    selectVehicle,
    askQuestion,
    indexReady: !!activeVehicle,
  };
}
