#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <PZEM004Tv30.h>
#include <WiFi.h>

// ================= 1. WIFI & SERVER CONFIG =================
const char *WIFI_SSID = "YOUR_WIFI_NAME";
const char *WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
// Replace with your laptop's local IPv4 address (run 'ipconfig' in Windows CMD)
const char *SERVER_URL = "http://192.168.1.100:8000/api/data";

// ================= 2. PIN DEFINITIONS ======================
#define PIR_PIN 27
#define PZEM_RX_PIN 18 // Connects to PZEM-004T TX
#define PZEM_TX_PIN 19 // Connects to PZEM-004T RX
#define RELAY_1_PIN 26 // DC Fan
#define RELAY_2_PIN 25 // Load 2 / Indicator LED
#define BUZZER_PIN 33

// Most 2-channel relay modules are Active-LOW
#define RELAY_ON LOW
#define RELAY_OFF HIGH

// ================= 3. GLOBAL OBJECTS & STATE ===============
PZEM004Tv30 pzem(Serial2, PZEM_RX_PIN, PZEM_TX_PIN);

bool relay1State = false;
bool relay2State = false;
int aiTimeoutSec = 30; // Default idle timeout in seconds
unsigned long lastMotionTime = 0;
unsigned long lastSendTime = 0;
const unsigned long SEND_INTERVAL = 2000; // Send data every 2 seconds

void setup() {
  Serial.begin(115200);

  pinMode(PIR_PIN, INPUT);
  pinMode(RELAY_1_PIN, OUTPUT);
  pinMode(RELAY_2_PIN, OUTPUT);
  pinMode(BUZZER_PIN, OUTPUT);

  digitalWrite(RELAY_1_PIN, RELAY_OFF);
  digitalWrite(RELAY_2_PIN, RELAY_OFF);
  digitalWrite(BUZZER_PIN, LOW);

  // Connect to Wi-Fi
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to Wi-Fi");
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected! IP: " + WiFi.localIP().toString());
  lastMotionTime = millis();
}

void loop() {
  // 1. Read PIR Motion Sensor
  bool motion = (digitalRead(PIR_PIN) == HIGH);
  if (motion) {
    lastMotionTime = millis();
  }

  // 2. Read PZEM-004T (fallback to 0.0 if AC side is disconnected)
  float voltage = pzem.voltage();
  float current = pzem.current();
  float power = pzem.power();
  float energy = pzem.energy();

  if (isnan(voltage))
    voltage = 0.0;
  if (isnan(current))
    current = 0.0;
  if (isnan(power))
    power = 0.0;
  if (isnan(energy))
    energy = 0.0;

  // 3. Check for local energy waste (power > 2W with no motion past timeout)
  bool wasteAlert = false;
  if (power > 2.0 && !motion &&
      (millis() - lastMotionTime > (unsigned long)aiTimeoutSec * 1000)) {
    wasteAlert = true;
    // Short warning beep
    digitalWrite(BUZZER_PIN, HIGH);
    delay(150);
    digitalWrite(BUZZER_PIN, LOW);
  }

  // 4. Send data to FastAPI Backend every 2 seconds
  if (millis() - lastSendTime >= SEND_INTERVAL) {
    lastSendTime = millis();

    if (WiFi.status() == WL_CONNECTED) {
      HTTPClient http;
      http.begin(SERVER_URL);
      http.addHeader("Content-Type", "application/json");

      // Build JSON payload matching FastAPI /api/data
      StaticJsonDocument<256> doc;
      doc["motion"] = motion;
      doc["voltage"] = voltage;
      doc["current"] = current;
      doc["power"] = power;
      doc["energy"] = energy;
      doc["relay1"] = relay1State;
      doc["relay2"] = relay2State;
      doc["waste_alert"] = wasteAlert;
      doc["ai_timeout_sec"] = aiTimeoutSec;

      String requestBody;
      serializeJson(doc, requestBody);

      int httpResponseCode = http.POST(requestBody);

      if (httpResponseCode > 0) {
        String response = http.getString();
        Serial.println("Server Response: " + response);

        // Parse relay commands returned by dashboard
        StaticJsonDocument<128> resDoc;
        DeserializationError err = deserializeJson(resDoc, response);
        if (!err) {
          if (resDoc.containsKey("relay1"))
            relay1State = resDoc["relay1"];
          if (resDoc.containsKey("relay2"))
            relay2State = resDoc["relay2"];

          digitalWrite(RELAY_1_PIN, relay1State ? RELAY_ON : RELAY_OFF);
          digitalWrite(RELAY_2_PIN, relay2State ? RELAY_ON : RELAY_OFF);
        }
      } else {
        Serial.print("HTTP Error: ");
        Serial.println(httpResponseCode);
      }
      http.end();
    } else {
      Serial.println("Wi-Fi disconnected. Reconnecting...");
      WiFi.reconnect();
    }
  }
}