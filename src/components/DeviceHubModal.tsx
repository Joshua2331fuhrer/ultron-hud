import { useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Lightbulb,
  Lock,
  Settings2,
  Speaker,
  Thermometer,
  X,
} from "lucide-react";
import type { SmartDevice, ThemeId } from "../types/assistant";
import { THEMES } from "../types/assistant";

interface DeviceHubModalProps {
  open: boolean;
  devices: SmartDevice[];
  theme: ThemeId;
  onClose: () => void;
  onToggleDevice: (id: string) => void;
  onChangeDeviceValue: (id: string, value: number) => void;
  onSaveWebhook: (
    id: string,
    config: {
      webhookUrl: string;
      webhookMethod: "POST" | "PUT" | "PATCH";
      webhookAuthHeader: string;
      entityId: string;
    }
  ) => void;
  onTestWebhook: (device: SmartDevice) => Promise<{ ok: boolean; message: string }>;
}

function DeviceIcon({ kind }: { kind: SmartDevice["kind"] }) {
  switch (kind) {
    case "workstation":
      return <Cpu className="w-4 h-4" />;
    case "light":
      return <Lightbulb className="w-4 h-4" />;
    case "lock":
      return <Lock className="w-4 h-4" />;
    case "climate":
      return <Thermometer className="w-4 h-4" />;
    case "audio":
      return <Speaker className="w-4 h-4" />;
  }
}

export function DeviceHubModal({
  open,
  devices,
  theme,
  onClose,
  onToggleDevice,
  onChangeDeviceValue,
  onSaveWebhook,
  onTestWebhook,
}: DeviceHubModalProps) {
  const [editingDevice, setEditingDevice] = useState<SmartDevice | null>(null);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [webhookMethod, setWebhookMethod] = useState<"POST" | "PUT" | "PATCH">("POST");
  const [webhookAuthHeader, setWebhookAuthHeader] = useState("");
  const [entityId, setEntityId] = useState("");
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(
    null
  );
  const [testing, setTesting] = useState(false);

  if (!open) return null;

  const palette = THEMES[theme];

  const openEditor = (device: SmartDevice) => {
    setEditingDevice(device);
    setWebhookUrl(device.webhookUrl ?? "");
    setWebhookMethod(device.webhookMethod ?? "POST");
    setWebhookAuthHeader(device.webhookAuthHeader ?? "");
    setEntityId(device.entityId ?? "");
    setTestResult(null);
  };

  const handleSave = () => {
    if (!editingDevice) return;
    onSaveWebhook(editingDevice.id, {
      webhookUrl: webhookUrl.trim(),
      webhookMethod,
      webhookAuthHeader: webhookAuthHeader.trim(),
      entityId: entityId.trim(),
    });
    setEditingDevice(null);
  };

  const handleTest = async () => {
    if (!editingDevice) return;
    setTesting(true);
    setTestResult(null);
    const res = await onTestWebhook({
      ...editingDevice,
      webhookUrl: webhookUrl.trim(),
      webhookMethod,
      webhookAuthHeader: webhookAuthHeader.trim(),
      entityId: entityId.trim(),
    });
    setTestResult(res);
    setTesting(false);
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/55">
      <div className="w-full max-w-md h-full hud-panel border-l border-white/15 flex flex-col">
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Connected Device Hub
            </h2>
            <p className="text-xs text-slate-400">
              Toggle local nodes or bind Home Assistant / REST webhooks
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Connected Devices"
            className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Device List */}
        <div className="flex-1 overflow-y-auto hud-scrollbar p-4 space-y-3">
          {devices.map((device) => (
            <div
              key={device.id}
              className="rounded-xl p-4 bg-white/[0.04] border border-white/10 space-y-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 border border-white/10"
                    style={{
                      backgroundColor: device.active ? palette.glowRgba : "rgba(255,255,255,0.04)",
                      color: device.active ? palette.accentHex : "#94a3b8",
                    }}
                  >
                    <DeviceIcon kind={device.kind} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-medium text-white truncate">
                      {device.name}
                    </h3>
                    <p className="text-xs text-slate-400 truncate">
                      {device.room} · {device.active ? "Active" : "Standby"}
                      {device.webhookUrl ? " · Webhook linked" : ""}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditor(device)}
                    title="Configure REST / Home Assistant Webhook"
                    className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <Settings2 className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleDevice(device.id)}
                    aria-pressed={device.active}
                    className={`h-9 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      device.active
                        ? "text-slate-950 font-semibold"
                        : "bg-white/10 text-slate-200 hover:bg-white/15"
                    }`}
                    style={
                      device.active ? { backgroundColor: palette.accentHex } : undefined
                    }
                  >
                    {device.kind === "lock"
                      ? device.active
                        ? "Locked"
                        : "Unlocked"
                      : device.active
                        ? "On"
                        : "Off"}
                  </button>
                </div>
              </div>

              {typeof device.value === "number" && (
                <div className="flex items-center gap-3 pt-1">
                  <input
                    type="range"
                    min={device.kind === "climate" ? 60 : 0}
                    max={device.kind === "climate" ? 80 : 100}
                    value={device.value}
                    onChange={(e) =>
                      onChangeDeviceValue(device.id, Number(e.target.value))
                    }
                    className="flex-1 accent-cyan-400 cursor-pointer"
                  />
                  <span className="font-mono-hud text-xs text-slate-300 w-12 text-right">
                    {device.value}
                    {device.unit ?? "%"}
                  </span>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Webhook / Home Assistant Modal */}
        {editingDevice && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70">
            <div className="w-full max-w-md hud-panel-accent rounded-2xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold text-white">
                    Endpoint Configuration · {editingDevice.name}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Connect a Home Assistant service or custom REST webhook
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingDevice(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Webhook / Home Assistant Service URL
                  </label>
                  <input
                    type="url"
                    value={webhookUrl}
                    onChange={(e) => setWebhookUrl(e.target.value)}
                    placeholder="https://home.example.com/api/services/light/toggle"
                    className="w-full h-10 rounded-lg bg-white/5 border border-white/15 px-3 text-xs font-mono-hud text-white placeholder:text-slate-500 focus:outline-none focus:border-white/35"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      HTTP Method
                    </label>
                    <select
                      value={webhookMethod}
                      onChange={(e) =>
                        setWebhookMethod(e.target.value as "POST" | "PUT" | "PATCH")
                      }
                      className="w-full h-10 rounded-lg bg-[#0d1729] border border-white/15 px-2.5 text-xs font-mono-hud text-white focus:outline-none"
                    >
                      <option value="POST">POST</option>
                      <option value="PUT">PUT</option>
                      <option value="PATCH">PATCH</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs text-slate-300 mb-1">
                      Entity ID (Optional)
                    </label>
                    <input
                      type="text"
                      value={entityId}
                      onChange={(e) => setEntityId(e.target.value)}
                      placeholder="light.studio_key"
                      className="w-full h-10 rounded-lg bg-white/5 border border-white/15 px-3 text-xs font-mono-hud text-white placeholder:text-slate-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-300 mb-1">
                    Authorization Header (Optional)
                  </label>
                  <input
                    type="password"
                    value={webhookAuthHeader}
                    onChange={(e) => setWebhookAuthHeader(e.target.value)}
                    placeholder="Bearer eyJ0eXAi..."
                    className="w-full h-10 rounded-lg bg-white/5 border border-white/15 px-3 text-xs font-mono-hud text-white placeholder:text-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              {testResult && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs flex items-center gap-2 ${
                    testResult.ok
                      ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                      : "bg-rose-500/15 text-rose-300 border border-rose-400/30"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span className="truncate">{testResult.message}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={!webhookUrl.trim() || testing}
                  className="h-10 px-4 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white disabled:opacity-40 cursor-pointer"
                >
                  {testing ? "Testing..." : "Test Endpoint"}
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingDevice(null)}
                    className="h-10 px-4 rounded-lg text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    className="h-10 px-4 rounded-lg text-xs font-semibold text-slate-950 cursor-pointer"
                    style={{ backgroundColor: palette.accentHex }}
                  >
                    Save Endpoint
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
