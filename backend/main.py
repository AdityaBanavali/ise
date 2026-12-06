from collections import deque
from datetime import datetime
import time
from typing import Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field


class SensorPayload(BaseModel):
    motion: bool = False
    voltage: float = Field(default=0.0, ge=0.0)
    current: float = Field(default=0.0, ge=0.0)
    power: float = Field(default=0.0, ge=0.0)
    energy: float = Field(default=0.0, ge=0.0)


class RelayControlPayload(BaseModel):
    relay1: Optional[bool] = None
    relay2: Optional[bool] = None


app = FastAPI(title="AI-Powered Smart Energy Waste Management System")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

state: dict = {
    "motion": False,
    "voltage": 0.0,
    "current": 0.0,
    "power": 0.0,
    "energy": 0.0,
    "relay1": True,
    "relay2": False,
    "waste_alert": False,
    "ai_timeout_sec": 10,
}

power_history: deque[dict] = deque(maxlen=20)
waste_events: deque[dict] = deque(maxlen=50)

idle_high_power_since: Optional[float] = None
motion_transitions: deque[float] = deque(maxlen=20)
last_motion_state: bool = False
last_seen_epoch: Optional[float] = None


def _compute_adaptive_timeout(power_watts: float) -> int:
    """Adjust AI timeout between 6s and 20s based on load intensity and motion cadence."""
    base_timeout = 10
    if power_watts > 100.0:
        base_timeout = 8
    elif power_watts > 40.0:
        base_timeout = 10
    elif power_watts > 2.0:
        base_timeout = 12

    if len(motion_transitions) >= 4:
        recent_span = motion_transitions[-1] - motion_transitions[0]
        if recent_span > 0 and (len(motion_transitions) / recent_span) > 0.15:
            base_timeout = min(20, base_timeout + 4)

    return max(6, min(20, int(base_timeout)))


@app.get("/api/health")
def health_check() -> dict:
    return {"status": "ok"}


@app.post("/api/data")
def ingest_sensor_data(payload: SensorPayload) -> dict:
    global idle_high_power_since, last_motion_state, last_seen_epoch

    now = time.time()
    last_seen_epoch = now

    if payload.motion != last_motion_state:
        motion_transitions.append(now)
        last_motion_state = payload.motion

    state["motion"] = payload.motion
    state["voltage"] = round(payload.voltage, 2)
    state["current"] = round(payload.current, 3)
    state["power"] = round(payload.power, 2)
    state["energy"] = round(payload.energy, 4)
    state["ai_timeout_sec"] = _compute_adaptive_timeout(payload.power)

    previous_alert = state["waste_alert"]

    if payload.power > 2.0 and not payload.motion:
        if idle_high_power_since is None:
            idle_high_power_since = now
        elapsed = now - idle_high_power_since
        if elapsed > state["ai_timeout_sec"]:
            state["waste_alert"] = True
            if not previous_alert:
                waste_events.appendleft(
                    {
                        "timestamp": datetime.now().strftime("%H:%M:%S"),
                        "iso": datetime.now().isoformat(timespec="seconds"),
                        "power": state["power"],
                        "message": f"Idle draw {state['power']} W detected with room empty for >{state['ai_timeout_sec']}s",
                    }
                )
    else:
        idle_high_power_since = None
        state["waste_alert"] = False

    power_history.append(
        {
            "time": datetime.now().strftime("%H:%M:%S"),
            "power": state["power"],
            "motion": state["motion"],
            "waste_alert": state["waste_alert"],
        }
    )

    return {
        "relay1": state["relay1"],
        "relay2": state["relay2"],
    }


@app.get("/api/state")
def get_state() -> dict:
    now = time.time()
    idle_elapsed = 0
    if idle_high_power_since is not None:
        idle_elapsed = int(max(0.0, now - idle_high_power_since))

    return {
        **state,
        "history": list(power_history),
        "waste_events": list(waste_events),
        "idle_elapsed_sec": idle_elapsed,
        "last_updated": last_seen_epoch,
    }


@app.post("/api/control")
def control_relays(payload: RelayControlPayload) -> dict:
    if payload.relay1 is not None:
        state["relay1"] = payload.relay1
    if payload.relay2 is not None:
        state["relay2"] = payload.relay2

    return {
        "relay1": state["relay1"],
        "relay2": state["relay2"],
    }
