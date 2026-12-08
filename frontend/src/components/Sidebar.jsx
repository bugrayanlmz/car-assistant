import { Car, Loader2 } from "lucide-react";

const spin = { animation: "spin 1s linear infinite" };

export default function Sidebar({
  vehicles,
  vehiclesLoading,
  activeVehicle,
  loadingVehicleId,
  vehicleError,
  onSelectVehicle,
}) {
  return (
    <aside className="sidebar">
      <div className="logo">
        <div className="logo-text"><span>Auto</span>Helper</div>
      </div>

      <div className="garage-section">
        <div className="section-label">Garage</div>

        {vehicles.length === 0 ? (
          <div className="garage-empty">
            {vehiclesLoading ? (
              <>
                <div className="garage-empty-icon"><Loader2 size={28} style={spin} /></div>
                <div className="garage-empty-text">Vehicle information is loading...</div>
              </>
            ) : (
              <>
                <div className="garage-empty-icon"><Car size={28} /></div>
                <div className="garage-empty-text">No vehicle found.</div>
              </>
            )}
          </div>
        ) : (
          <div className="vehicle-list">
            {vehicles.map((vehicle) => {
              const isActive = activeVehicle?.id === vehicle.id;
              return (
                <button
                  key={vehicle.id}
                  className={`vehicle-card ${isActive ? "active" : ""}`}
                  onClick={() => onSelectVehicle(vehicle)}
                  disabled={loadingVehicleId !== null}
                >
                  {loadingVehicleId === vehicle.id ? <Loader2 size={16} style={spin} /> : <Car size={16} />}
                  <span>{vehicle.name}</span>
                  {isActive && <span className="active-badge">Active</span>}
                </button>
              );
            })}
          </div>
        )}

        {vehicleError && <div className="vehicle-error">{vehicleError}</div>}
      </div>
    </aside>
  );
}
