import { useState, useRef, useEffect } from "react";
import { useRagAssistant } from "./hooks/useRagAssistant";
import Sidebar from "./components/Sidebar";
import ChatHeader from "./components/ChatHeader";
import Message from "./components/Message";
import ThinkingBubble from "./components/ThinkingBubble";
import InputArea from "./components/InputArea";
import EmptyState from "./components/EmptyState";

export default function App() {
  const [inputVal, setInputVal] = useState("");
  const messagesEndRef = useRef(null);

  const {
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
    indexReady,
  } = useRagAssistant();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    if (!inputVal.trim() || loading || !indexReady) return;
    askQuestion(inputVal);
    setInputVal("");
  };

  const handleSuggestion = (text) => {
    if (!indexReady || loading) return;
    askQuestion(text);
  };

  return (
    <div className="app">
      <Sidebar
        vehicles={vehicles}
        vehiclesLoading={vehiclesLoading}
        activeVehicle={activeVehicle}
        loadingVehicleId={loadingVehicleId}
        vehicleError={vehicleError}
        onSelectVehicle={selectVehicle}
      />

      <main className="chat-area">
        <ChatHeader
          serverActive={serverActive}
          serverLoading={serverLoading}
          model={model}
          activeVehicle={activeVehicle}
        />

        <div className="messages">
          {messages.length === 0 && (
            <EmptyState indexReady={indexReady} onSuggestion={handleSuggestion} />
          )}
          {messages.map((msg) => (
            <Message key={msg.id} msg={msg} />
          ))}
          {loading && <ThinkingBubble />}
          <div ref={messagesEndRef} />
        </div>

        <InputArea
          value={inputVal}
          onChange={setInputVal}
          onSend={handleSend}
          disabled={loading}
          indexReady={indexReady}
        />
      </main>
    </div>
  );
}
