"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Brain,
  Clock,
  Cpu,
  Fan,
  Gauge,
  Link2,
  PlugZap,
  Power,
  Radio,
  ShieldAlert,
  Unplug,
  UserCheck,
  UserX,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";

const DEFAULT_NODE_URL = "http://192.168.4.1";
const NODE_URL_STORAGE_KEY = "smart_energy_node_url";

const INITIAL_STATE = {
  motion: false,
  voltage: 0.0,
  current: 0.0,
  power: 0.0,
  energy: 0.0,
  relay1: false,
  relay2: false,
  waste_alert: false,
  ai_timeout_sec: 30,
  idle_elapsed_sec: 0,
  history: [],
  waste_events: [],
};

function resolveNodeBaseUrl(rawInput) {
  const trimmed = (rawInput || "").trim();
  if (!trimmed || trimmed.toLowerCase() === "local") {
    return "";
  }
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `http://${trimmed}`;
  return withProtocol.replace(/\/+$/, "");
}

function MetricCard({ title, value, unit, icon: Icon, accentClass, subtitle }) {
  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg shadow-black/20 transition hover:border-slate-700">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            {title}
          </p>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight text-slate-50 tabular-nums">
              {value}
            </span>
            <span className="text-sm font-medium text-slate-400">{unit}</span>
          </div>
          {subtitle ? (
            <p className="mt-1.5 text-xs text-slate-500">{subtitle}</p>
          ) : null}
        </div>
        <div className={`rounded-xl p-2.5 ${accentClass}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

function RelaySwitch({ label, description, icon: Icon, enabled, disabled, onToggle }) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-3.5">
      <div className="flex items-center gap-3">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-lg border ${
            enabled
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
              : "border-slate-800 bg-slate-900 text-slate-500"
          }`}
        >
          <Icon className={`h-5 w-5 ${enabled ? "animate-pulse" : ""}`} />
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-100">{label}</p>
          <p className="text-xs text-slate-400">{description}</p>
        </div>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={disabled}
        onClick={onToggle}
        className={`relative inline-flex h-7 w-13 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-cyan-500/50 disabled:cursor-not-allowed disabled:opacity-50 ${
          enabled
            ? "border-emerald-400/50 bg-emerald-500"
            : "border-slate-700 bg-slate-800"
        }`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
            enabled ? "translate-x-7" : "translate-x-1"
          }`}
        />
      </button>
    </div>
  );
}

function PowerChart({ history, wasteAlert }) {
  const width = 680;
  const height = 250;
  const pad = { top: 20, right: 20, bottom: 34, left: 48 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { maxVal, points, areaPath, linePath, ticks } = useMemo(() => {
    if (!history || history.length === 0) {
      return {
        maxVal: 100,
        points: [],
        areaPath: "",
        linePath: "",
        ticks: [0, 25, 50, 75, 100],
      };
    }

    const normalized = history.map((item, idx) => {
      if (typeof item === "number") {
        return {
          power: item,
          time: `#${idx + 1}`,
          motion: false,
          waste: false,
        };
      }
      return {
        power: Number(item?.power) || 0,
        time: item?.time || `#${idx + 1}`,
        motion: Boolean(item?.motion),
        waste: Boolean(item?.waste_alert),
      };
    });

    const rawMax = Math.max(...normalized.map((d) => d.power), 10);
    const roundedMax = Math.ceil((rawMax * 1.15) / 10) * 10;

    const coords = normalized.map((item, idx) => {
      const x =
        normalized.length === 1
          ? pad.left + plotW / 2
          : pad.left + (idx / (normalized.length - 1)) * plotW;
      const y = pad.top + plotH - (item.power / roundedMax) * plotH;
      return {
        x,
        y,
        power: item.power,
        time: item.time,
        motion: item.motion,
        waste: item.waste,
      };
    });

    const line = coords
      .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(" ");

    const baselineY = pad.top + plotH;
    const area =
      coords.length > 0
        ? `${line} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY} L ${coords[0].x.toFixed(1)} ${baselineY} Z`
        : "";

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(roundedMax * f));

    return {
      maxVal: roundedMax,
      points: coords,
      areaPath: area,
      linePath: line,
      ticks: yTicks,
    };
  }, [history, plotH, plotW, pad.left, pad.top]);

  const thresholdY = pad.top + plotH - Math.min(1, 2.0 / maxVal) * plotH;
  const strokeColor = wasteAlert ? "#f43f5e" : "#22d3ee";

  return (
    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg shadow-black/20">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
            <Activity className="h-4 w-4 text-cyan-400" />
            Live Power Consumption (W)
          </h2>
          <p className="text-xs text-slate-400">
            Last {history.length || 0} of 20 telemetry samples from PZEM-004T
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-cyan-400" />
            Normal
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
            Waste Anomaly
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block w-4 border-t border-dashed border-amber-400" />
            2.0 W Threshold
          </span>
        </div>
      </div>

      {points.length === 0 ? (
        <div className="flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/50 text-center">
          <Activity className="mb-2 h-8 w-8 text-slate-600" />
          <p className="text-sm font-medium text-slate-400">
            Waiting for power telemetry...
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Connect to an ESP32 node or enable Simulation Mode in the top bar.
          </p>
        </div>
      ) : (
        <div className="w-full overflow-hidden">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="h-64 w-full"
            role="img"
            aria-label="Live Power Consumption Chart"
          >
            <defs>
              <linearGradient id="powerAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={strokeColor} stopOpacity="0.35" />
                <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {ticks.map((tick) => {
              const y = pad.top + plotH - (tick / maxVal) * plotH;
              return (
                <g key={tick}>
                  <line
                    x1={pad.left}
                    y1={y}
                    x2={width - pad.right}
                    y2={y}
                    stroke="#1e293b"
                    strokeWidth="1"
                  />
                  <text
                    x={pad.left - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-slate-500 text-[11px]"
                  >
                    {tick}W
                  </text>
                </g>
              );
            })}

            <line
              x1={pad.left}
              y1={thresholdY}
              x2={width - pad.right}
              y2={thresholdY}
              stroke="#fbbf24"
              strokeWidth="1.2"
              strokeDasharray="4 4"
              opacity="0.7"
            />

            {areaPath ? <path d={areaPath} fill="url(#powerAreaGrad)" /> : null}
            {linePath ? (
              <path
                d={linePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}

            {points.map((pt, idx) => (
              <g key={`${pt.time}-${idx}`}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={idx === points.length - 1 ? 5 : 3.2}
                  fill={pt.waste ? "#f43f5e" : "#22d3ee"}
                  stroke="#0f172a"
                  strokeWidth="1.5"
                >
                  <title>{`${pt.time} — ${pt.power} W (${pt.motion ? "Occupied" : "Empty"})`}</title>
                </circle>
                {(idx === 0 ||
                  idx === points.length - 1 ||
                  idx % Math.max(1, Math.floor(points.length / 4)) === 0) && (
                  <text
                    x={pt.x}
                    y={height - 10}
                    textAnchor="middle"
                    className="fill-slate-500 text-[10px]"
                  >
                    {pt.time}
                  </text>
                )}
              </g>
            ))}
          </svg>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  const [sensorState, setSensorState] = useState(INITIAL_STATE);
  const [nodeInput, setNodeInput] = useState(DEFAULT_NODE_URL);
  const [nodeConnected, setNodeConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("disconnected");
  const [simulationMode, setSimulationMode] = useState(false);
  const [pendingRelay, setPendingRelay] = useState(false);
  const [simMotionOverride, setSimMotionOverride] = useState(null);
  const [clientWasteLogs, setClientWasteLogs] = useState([]);

  const simTickRef = useRef(0);
  const simEnergyRef = useRef(0.142);
  const relayStateRef = useRef({ relay1: false, relay2: false });
  const prevWasteAlertRef = useRef(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(NODE_URL_STORAGE_KEY);
      if (saved !== null) {
        setNodeInput(saved);
      }
    } catch {
      // Ignore storage access restrictions
    }
  }, []);

  useEffect(() => {
    relayStateRef.current = {
      relay1: sensorState.relay1,
      relay2: sensorState.relay2,
    };
  }, [sensorState.relay1, sensorState.relay2]);

  const resolvedNodeUrl = useMemo(() => resolveNodeBaseUrl(nodeInput), [nodeInput]);
  const isLocalMode = resolvedNodeUrl === "";
  const activeApiBase = simulationMode ? "" : nodeConnected ? resolvedNodeUrl : "";
  const shouldPoll = simulationMode || nodeConnected || isLocalMode;

  const handleNodeInputChange = (event) => {
    const value = event.target.value;
    setNodeInput(value);
    try {
      window.localStorage.setItem(NODE_URL_STORAGE_KEY, value);
    } catch {
      // Ignore storage access restrictions
    }
  };

  const fetchState = useCallback(
    async (baseOverride) => {
      const base = baseOverride !== undefined ? baseOverride : activeApiBase;
      try {
        const response = await fetch(`${base}/api/state`, { cache: "no-store" });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        setSensorState(data);
        setConnectionStatus("connected");

        if (data.waste_alert && !prevWasteAlertRef.current) {
          const hasBackendEvent =
            Array.isArray(data.waste_events) && data.waste_events.length > 0;
          if (!hasBackendEvent) {
            setClientWasteLogs((prev) => [
              {
                timestamp: new Date().toLocaleTimeString("en-GB", { hour12: false }),
                power: data.power,
                message: `Energy waste detected (${data.power} W with no motion)`,
              },
              ...prev.slice(0, 29),
            ]);
          }
        }
        prevWasteAlertRef.current = Boolean(data.waste_alert);
      } catch {
        setConnectionStatus("offline");
      }
    },
    [activeApiBase]
  );

  useEffect(() => {
    if (!shouldPoll) {
      setConnectionStatus("disconnected");
      return undefined;
    }

    setConnectionStatus("connecting");
    const initialTimer = setTimeout(() => fetchState(activeApiBase), 0);
    const pollInterval = setInterval(() => fetchState(activeApiBase), 2000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(pollInterval);
    };
  }, [shouldPoll, activeApiBase, fetchState]);

  const handleToggleNodeConnection = () => {
    if (nodeConnected) {
      setNodeConnected(false);
      if (!simulationMode && !isLocalMode) {
        setConnectionStatus("disconnected");
      }
      return;
    }

    try {
      window.localStorage.setItem(NODE_URL_STORAGE_KEY, nodeInput);
    } catch {
      // Ignore storage access restrictions
    }
    setNodeConnected(true);
    if (!simulationMode) {
      setConnectionStatus("connecting");
      fetchState(resolvedNodeUrl);
    }
  };

  const handleToggleSimulation = async () => {
    const nextSim = !simulationMode;
    setSimulationMode(nextSim);

    if (nextSim && !relayStateRef.current.relay1 && !relayStateRef.current.relay2) {
      try {
        const res = await fetch("/api/control", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ relay1: true, relay2: false }),
        });
        if (res.ok) {
          const updated = await res.json();
          relayStateRef.current = updated;
          setSensorState((prev) => ({ ...prev, ...updated }));
        }
      } catch {
        setConnectionStatus("offline");
      }
    }
  };

  useEffect(() => {
    if (!simulationMode) {
      return undefined;
    }

    const pushSimulatedTelemetry = async () => {
      simTickRef.current += 1;
      const tick = simTickRef.current;

      // Occupied for 4 ticks (8s), then empty for 18 ticks (36s) so >30s AI timeout triggers
      const autoMotion = tick % 22 < 4;
      const motion = simMotionOverride !== null ? simMotionOverride : autoMotion;

      const { relay1, relay2 } = relayStateRef.current;
      const voltage = Number((230 + (Math.random() * 3.6 - 1.8)).toFixed(2));

      let basePower = 0.4;
      if (relay1) basePower += 44 + Math.random() * 5.5;
      if (relay2) basePower += 68 + Math.random() * 7.5;
      const power = Number(basePower.toFixed(2));
      const current = Number((power / voltage).toFixed(3));

      simEnergyRef.current = Number(
        (simEnergyRef.current + (power * 2) / 3600000).toFixed(4)
      );

      try {
        const res = await fetch("/api/data", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            motion,
            voltage,
            current,
            power,
            energy: simEnergyRef.current,
          }),
        });
        if (res.ok) {
          await fetchState("");
        }
      } catch {
        setConnectionStatus("offline");
      }
    };

    const initialSim = setTimeout(pushSimulatedTelemetry, 0);
    const simInterval = setInterval(pushSimulatedTelemetry, 2000);
    return () => {
      clearTimeout(initialSim);
      clearInterval(simInterval);
    };
  }, [simulationMode, simMotionOverride, fetchState]);

  const sendRelayControl = async (nextRelays) => {
    setPendingRelay(true);
    setSensorState((prev) => ({ ...prev, ...nextRelays }));

    try {
      const res = await fetch(`${activeApiBase}/api/control`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextRelays),
      });
      if (res.ok) {
        const updated = await res.json();
        setSensorState((prev) => ({ ...prev, ...updated }));
      }
    } catch {
      setConnectionStatus("offline");
    } finally {
      setPendingRelay(false);
    }
  };

  const handleToggleRelay = (relayKey) => {
    sendRelayControl({
      relay1: relayKey === "relay1" ? !sensorState.relay1 : sensorState.relay1,
      relay2: relayKey === "relay2" ? !sensorState.relay2 : sensorState.relay2,
    });
  };

  const wasteLogEntries =
    sensorState.waste_events && sensorState.waste_events.length > 0
      ? sensorState.waste_events
      : clientWasteLogs;

  const idleProgress = Math.min(
    100,
    Math.round(
      ((sensorState.idle_elapsed_sec || 0) /
        Math.max(1, sensorState.ai_timeout_sec || 30)) *
        100
    )
  );

  const statusBadge = useMemo(() => {
    if (connectionStatus === "connected") {
      return {
        style: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
        label: simulationMode
          ? "Simulating (Local API)"
          : activeApiBase
            ? `Connected (${activeApiBase})`
            : "Connected (Local API)",
        online: true,
      };
    }
    if (connectionStatus === "connecting") {
      return {
        style: "border-amber-500/30 bg-amber-500/10 text-amber-300",
        label: "Connecting...",
        online: false,
      };
    }
    if (connectionStatus === "offline") {
      return {
        style: "border-rose-500/30 bg-rose-500/10 text-rose-300",
        label: activeApiBase ? "Node Unreachable" : "API Offline",
        online: false,
      };
    }
    return {
      style: "border-slate-700 bg-slate-900 text-slate-400",
      label: "Disconnected",
      online: false,
    };
  }, [connectionStatus, simulationMode, activeApiBase]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-50 sm:text-lg">
                Smart Energy Waste Management
              </h1>
              <p className="text-xs text-slate-400">
                ESP32 + PZEM-004T + PIR AI Anomaly Telemetry
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium ${statusBadge.style}`}
            >
              {statusBadge.online ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span>{statusBadge.label}</span>
            </div>

            <div className="flex items-center rounded-full border border-slate-800 bg-slate-900/90 p-1">
              <input
                type="text"
                value={nodeInput}
                onChange={handleNodeInputChange}
                placeholder="http://192.168.4.1 or local"
                aria-label="ESP32 Node URL"
                className="w-40 bg-transparent px-2.5 py-1 text-xs text-slate-200 placeholder-slate-500 focus:outline-none sm:w-44"
              />
              <button
                type="button"
                onClick={handleToggleNodeConnection}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  nodeConnected
                    ? "bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                    : "bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                }`}
              >
                {nodeConnected ? (
                  <>
                    <Unplug className="h-3.5 w-3.5" />
                    <span>Disconnect</span>
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Connect</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={handleToggleSimulation}
              className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                simulationMode
                  ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-300 shadow-sm shadow-cyan-500/20"
                  : "border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600"
              }`}
            >
              <Radio
                className={`h-3.5 w-3.5 ${
                  simulationMode ? "animate-pulse text-cyan-400" : "text-slate-400"
                }`}
              />
              <span>Simulation Mode: {simulationMode ? "ON" : "OFF"}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {sensorState.waste_alert ? (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-rose-500/50 bg-rose-950/60 px-5 py-4 text-rose-100 shadow-lg shadow-rose-950/30">
            <div className="flex items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
                <ShieldAlert className="h-6 w-6 animate-pulse" />
              </div>
              <div>
                <p className="text-sm font-bold uppercase tracking-wide text-rose-300">
                  Energy Waste Alert Active
                </p>
                <p className="text-sm text-rose-100/90">
                  Drawing{" "}
                  <span className="font-semibold tabular-nums">
                    {sensorState.power} W
                  </span>{" "}
                  while room is empty for more than{" "}
                  <span className="font-semibold">
                    {sensorState.ai_timeout_sec}s
                  </span>
                  . Turn off idle loads below.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => sendRelayControl({ relay1: false, relay2: false })}
              className="cursor-pointer rounded-xl border border-rose-400/50 bg-rose-500 px-4 py-2 text-xs font-semibold text-white transition hover:bg-rose-400"
            >
              Cut All Loads
            </button>
          </div>
        ) : null}

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            title="Voltage"
            value={Number(sensorState.voltage).toFixed(1)}
            unit="V"
            icon={Zap}
            accentClass="bg-amber-500/15 text-amber-400 border border-amber-500/20"
            subtitle="AC RMS line potential"
          />
          <MetricCard
            title="Current"
            value={Number(sensorState.current).toFixed(3)}
            unit="A"
            icon={Gauge}
            accentClass="bg-cyan-500/15 text-cyan-400 border border-cyan-500/20"
            subtitle="Instantaneous load draw"
          />
          <MetricCard
            title="Active Power"
            value={Number(sensorState.power).toFixed(1)}
            unit="W"
            icon={PlugZap}
            accentClass={
              sensorState.waste_alert
                ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/20"
            }
            subtitle={
              sensorState.power > 2.0 ? "Above 2.0 W active threshold" : "Standby / idle"
            }
          />
          <MetricCard
            title="Total Energy"
            value={Number(sensorState.energy).toFixed(4)}
            unit="kWh"
            icon={BatteryCharging}
            accentClass="bg-violet-500/15 text-violet-400 border border-violet-500/20"
            subtitle="Cumulative meter reading"
          />
        </section>

        <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <PowerChart
              history={sensorState.history || []}
              wasteAlert={sensorState.waste_alert}
            />
          </div>

          <div className="space-y-5 rounded-2xl border border-slate-800 bg-slate-900/80 p-5 shadow-lg shadow-black/20">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
                <Brain className="h-4 w-4 text-violet-400" />
                Occupancy & Relay Control
              </h2>
              <p className="text-xs text-slate-400">
                PIR sensing, AI timeout, and manual overrides
              </p>
            </div>

            <div
              className={`flex items-center justify-between rounded-xl border px-4 py-3.5 ${
                sensorState.motion
                  ? "border-emerald-500/30 bg-emerald-500/10"
                  : "border-amber-500/30 bg-amber-500/10"
              }`}
            >
              <div className="flex items-center gap-3">
                {sensorState.motion ? (
                  <UserCheck className="h-5 w-5 text-emerald-400" />
                ) : (
                  <UserX className="h-5 w-5 text-amber-400" />
                )}
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    PIR Motion Status
                  </p>
                  <p
                    className={`text-sm font-bold ${
                      sensorState.motion ? "text-emerald-300" : "text-amber-300"
                    }`}
                  >
                    {sensorState.motion ? "Occupied" : "Empty"}
                  </p>
                </div>
              </div>

              {simulationMode ? (
                <button
                  type="button"
                  onClick={() =>
                    setSimMotionOverride((prev) =>
                      prev === null ? !sensorState.motion : prev ? false : null
                    )
                  }
                  className="cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-slate-500"
                  title="Cycle simulated PIR override (Auto / Occupied / Empty)"
                >
                  {simMotionOverride === null
                    ? "PIR: Auto"
                    : simMotionOverride
                      ? "PIR: Forced On"
                      : "PIR: Forced Off"}
                </button>
              ) : null}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-xs font-medium text-slate-400">
                  <Clock className="h-3.5 w-3.5 text-cyan-400" />
                  AI Adaptive Timeout
                </span>
                <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-bold text-cyan-300 tabular-nums">
                  {sensorState.ai_timeout_sec}s
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full transition-all duration-500 ${
                    sensorState.waste_alert
                      ? "bg-rose-500"
                      : idleProgress > 0
                        ? "bg-amber-400"
                        : "bg-emerald-500"
                  }`}
                  style={{ width: `${idleProgress}%` }}
                />
              </div>
              <div className="mt-2 flex justify-between text-[11px] text-slate-500">
                <span>Idle timer: {sensorState.idle_elapsed_sec || 0}s</span>
                <span>Threshold: &gt; 2.0 W empty</span>
              </div>
            </div>

            <div className="space-y-3">
              <RelaySwitch
                label="Relay 1 (DC Fan)"
                description="GPIO controlled cooling load"
                icon={Fan}
                enabled={Boolean(sensorState.relay1)}
                disabled={pendingRelay}
                onToggle={() => handleToggleRelay("relay1")}
              />
              <RelaySwitch
                label="Relay 2 (Load 2)"
                description="Auxiliary appliance channel"
                icon={Power}
                enabled={Boolean(sensorState.relay2)}
                disabled={pendingRelay}
                onToggle={() => handleToggleRelay("relay2")}
              />
            </div>
          </div>
        </section>

        <section
          className={`rounded-2xl border p-5 shadow-lg shadow-black/20 ${
            sensorState.waste_alert
              ? "border-rose-500/40 bg-rose-950/20"
              : "border-slate-800 bg-slate-900/80"
          }`}
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
              <AlertTriangle
                className={`h-4 w-4 ${
                  sensorState.waste_alert ? "text-rose-400" : "text-amber-400"
                }`}
              />
              Waste Alert Log
            </h2>
            <span className="text-xs text-slate-400">
              {wasteLogEntries.length} recorded event
              {wasteLogEntries.length === 1 ? "" : "s"}
            </span>
          </div>

          {wasteLogEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-4 py-6 text-center text-xs text-slate-500">
              No energy waste events recorded yet. Events appear here when power
              exceeds 2.0 W while the room remains empty beyond the AI adaptive
              timeout.
            </div>
          ) : (
            <ul className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {wasteLogEntries.map((entry, idx) => (
                <li
                  key={`${entry.iso || entry.timestamp}-${idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/20 bg-slate-950/70 px-4 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    <span className="font-mono font-semibold text-rose-300">
                      {entry.timestamp}
                    </span>
                    <span className="text-slate-300">{entry.message}</span>
                  </div>
                  <span className="rounded-md bg-rose-500/10 px-2 py-0.5 font-mono text-rose-300">
                    {entry.power} W
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
