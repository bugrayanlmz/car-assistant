import { Wifi, WifiOff, Loader2 } from "lucide-react";

const badgeStyle = { display: "flex", alignItems: "center", gap: "5px" };

export default function ChatHeader({ serverActive, serverLoading, model, activeVehicle }) {
  const title = activeVehicle ? activeVehicle.name : "Vehicle Assistant";

  return (
    <div className="chat-header">
      <div className="chat-title">{title}</div>
      <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
        {serverLoading ? (
          <span className="model-badge" style={badgeStyle}>
            <Loader2 size={12} style={{ animation: "spin 1s linear infinite" }} /> Connecting…
          </span>
        ) : serverActive ? (
          <span className="model-badge" style={badgeStyle}>
            <Wifi size={12} /> {model || "Connected"}
          </span>
        ) : (
          <span className="model-badge" style={{ ...badgeStyle, color: "var(--danger)" }}>
            <WifiOff size={12} /> Disconnected
          </span>
        )}
      </div>
    </div>
  );
}
