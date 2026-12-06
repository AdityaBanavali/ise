const MAX_HISTORY = 20;
const MAX_WASTE_EVENTS = 50;

function createInitialStore() {
  return {
    state: {
      motion: false,
      voltage: 0.0,
      current: 0.0,
      power: 0.0,
      energy: 0.0,
      relay1: false,
      relay2: false,
      waste_alert: false,
      ai_timeout_sec: 30,
      history: [],
    },
    meta: {
      idleHighPowerSince: null,
      lastMotionState: false,
      motionTransitions: [],
      wasteEvents: [],
      lastUpdated: null,
    },
  };
}

function getStore() {
  if (!globalThis.__smartEnergyStore) {
    globalThis.__smartEnergyStore = createInitialStore();
  }
  return globalThis.__smartEnergyStore;
}

function formatClock(date) {
  return date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function computeAdaptiveTimeout(powerWatts, motionTransitions, now) {
  let timeout = 30;
  if (powerWatts > 120) {
    timeout = 20;
  } else if (powerWatts > 60) {
    timeout = 25;
  }

  const recentTransitions = motionTransitions.filter((ts) => now - ts <= 120000);
  if (recentTransitions.length >= 4) {
    timeout = Math.min(40, timeout + 5);
  }

  return timeout;
}

export function ingestSensorData(payload) {
  const store = getStore();
  const { state, meta } = store;
  const now = Date.now();
  const timestampDate = new Date(now);

  const motion = Boolean(payload?.motion);
  const voltage = Math.max(0, Number(payload?.voltage) || 0);
  const current = Math.max(0, Number(payload?.current) || 0);
  const power = Math.max(0, Number(payload?.power) || 0);
  const energy = Math.max(0, Number(payload?.energy) || 0);

  if (motion !== meta.lastMotionState) {
    meta.motionTransitions.push(now);
    if (meta.motionTransitions.length > 20) {
      meta.motionTransitions.shift();
    }
    meta.lastMotionState = motion;
  }

  state.motion = motion;
  state.voltage = Number(voltage.toFixed(2));
  state.current = Number(current.toFixed(3));
  state.power = Number(power.toFixed(2));
  state.energy = Number(energy.toFixed(4));
  state.ai_timeout_sec = computeAdaptiveTimeout(
    state.power,
    meta.motionTransitions,
    now
  );

  const previousAlert = state.waste_alert;

  if (state.power > 2.0 && state.motion === false) {
    if (meta.idleHighPowerSince === null) {
      meta.idleHighPowerSince = now;
    }
    const elapsedSec = (now - meta.idleHighPowerSince) / 1000;
    if (elapsedSec > state.ai_timeout_sec) {
      state.waste_alert = true;
      if (!previousAlert) {
        meta.wasteEvents.unshift({
          timestamp: formatClock(timestampDate),
          iso: timestampDate.toISOString(),
          power: state.power,
          message: `Idle load ${state.power} W detected with room empty for >${state.ai_timeout_sec}s`,
        });
        if (meta.wasteEvents.length > MAX_WASTE_EVENTS) {
          meta.wasteEvents.pop();
        }
      }
    } else {
      state.waste_alert = false;
    }
  } else {
    meta.idleHighPowerSince = null;
    state.waste_alert = false;
  }

  state.history.push({
    time: formatClock(timestampDate),
    power: state.power,
    motion: state.motion,
    waste_alert: state.waste_alert,
  });
  if (state.history.length > MAX_HISTORY) {
    state.history.shift();
  }

  meta.lastUpdated = now;

  return {
    relay1: state.relay1,
    relay2: state.relay2,
  };
}

export function getStateSnapshot() {
  const { state, meta } = getStore();
  const now = Date.now();
  const idleElapsedSec =
    meta.idleHighPowerSince !== null
      ? Math.max(0, Math.floor((now - meta.idleHighPowerSince) / 1000))
      : 0;

  return {
    ...state,
    history: [...state.history],
    waste_events: [...meta.wasteEvents],
    idle_elapsed_sec: idleElapsedSec,
    last_updated: meta.lastUpdated,
  };
}

export function setRelayControl(payload) {
  const { state } = getStore();

  if (typeof payload?.relay1 === "boolean") {
    state.relay1 = payload.relay1;
  }
  if (typeof payload?.relay2 === "boolean") {
    state.relay2 = payload.relay2;
  }

  return {
    relay1: state.relay1,
    relay2: state.relay2,
  };
}
