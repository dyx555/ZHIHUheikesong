#include <Arduino.h>
#include <WiFi.h>
#include <WebSocketsClient.h>
#include <ArduinoJson.h>
#include <esp_system.h>
#include <mbedtls/md.h>
#include "screen.h"
#if __has_include("taitai_config.h")
#include "taitai_config.h"
#else
#include "config.example.h"
#endif

WebSocketsClient socketClient;
TaitaiScreenDriver screen;
String session, nonce;
uint32_t outgoing, lastBeat, lastServer, lastReceipt;
bool configured;
DisplayState display;

bool hexString(const String &s, size_t length) {
  if (s.length() != length) return false;
  for (char c : s) if (!(c >= '0' && c <= '9') && !(c >= 'a' && c <= 'f')) return false;
  return true;
}
String hexBytes(const uint8_t *src, size_t size) {
  const char *digits = "0123456789abcdef";
  String result;
  result.reserve(size * 2);
  for (size_t i = 0; i < size; ++i) { result += digits[src[i] >> 4]; result += digits[src[i] & 15]; }
  return result;
}
String signature(const char *direction, const String &type, uint32_t id, uint32_t version, const String &body) {
  String input = String(direction) + "\n" + nonce + "\n1\n" + type + "\n" + String(id) + "\n" + session + "\n" + String(version) + "\n" + body;
  uint8_t digest[32];
  const auto *md = mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
  if (mbedtls_md_hmac(md, (const uint8_t*)TAITAI_KEY, strlen(TAITAI_KEY),
      (const uint8_t*)input.c_str(), input.length(), digest)) return "";
  return hexBytes(digest, sizeof(digest));
}
void sendFrame(const char *type, uint32_t version, JsonDocument &payload) {
  String body, bytes;
  serializeJson(payload, body);
  JsonDocument f;
  f["v"] = 1; f["type"] = type; f["id"] = ++outgoing; f["session"] = session;
  f["stateVersion"] = version; f["body"] = body;
  f["mac"] = signature("esp", type, outgoing, version, body);
  serializeJson(f, bytes);
  socketClient.sendTXT(bytes);
}
void blackout() {
  screen.hide(); display = DisplayState{};
  session = ""; nonce = ""; outgoing = lastReceipt = 0;
}
void drop() {
  blackout();
  socketClient.disconnect();
}
void ack(uint32_t id, uint32_t version, bool ok) {
  JsonDocument reply;
  reply["replyTo"] = id; reply["ok"] = ok;
  sendFrame("ack", version, reply);
}
void receive(uint8_t *data, size_t size) {
  JsonDocument f, payload;
  if (size > 4096 || deserializeJson(f, data, size) || (!f["v"].is<int>() || f["v"].as<int>() != 1) || !f["id"].is<uint32_t>() ||
      !f["stateVersion"].is<uint32_t>() || !f["type"].is<const char*>() || !f["body"].is<const char*>()) return drop();
  String type = f["type"].as<String>(), incoming = f["session"] | "", body = f["body"].as<String>();
  uint32_t id = f["id"], version = f["stateVersion"];
  if (!id || !hexString(incoming,32) || body.length() > 2048 || deserializeJson(payload,body) || !payload.is<JsonObject>()) return drop();
  if (session.isEmpty() && type == "hello" && id == 1 && version == 0) {
    if (!screen.hide()) return drop();
    session = incoming;
    uint8_t random[16]; esp_fill_random(random,sizeof(random)); nonce = hexBytes(random,sizeof(random));
    JsonDocument hello; hello["protocol"] = 2; hello["boundedBlackout"] = screen.boundedBlackout;
    hello["device"] = TAITAI_DEVICE; hello["nonce"] = nonce;
    sendFrame("hello",0,hello);
    return;
  }
  String expected = signature("pc",type,id,version,body);
  if (session.isEmpty() || incoming != session || expected.length() != 64 || expected != (f["mac"] | "")) return drop();
  if (type == "heartbeat") {
    uint32_t reply = payload["replyTo"] | 0u;
    if (reply > lastReceipt && reply <= outgoing) { lastReceipt = reply; lastServer = millis(); }
    return;
  }
  const bool fresh = id > display.lastCommand;
  bool ok = display.apply(type.c_str(),id,version,payload.as<JsonObjectConst>(),screen,millis());
  if (ok) ok = display.tick(millis(), screen) && (type != "grant" || display.leased);
  if (fresh && ok) {
    lastServer = millis();
    if (isOutfitSignal(type.c_str())) Serial.printf("[taitai] %s\n", type.c_str());
  }
  ack(id,version,ok);
  if (!ok) {
    JsonDocument error; error["code"] = "invalid_command"; sendFrame("error",version,error);
    drop();
  }
}
void onSocket(WStype_t event, uint8_t *data, size_t size) {
  if (event == WStype_CONNECTED) { blackout(); lastServer = millis(); }
  else if (event == WStype_DISCONNECTED) blackout();
  else if (event == WStype_TEXT) receive(data,size);
  else if (event == WStype_BIN || event == WStype_FRAGMENT_TEXT_START || event == WStype_FRAGMENT_BIN_START) drop();
}
void setup() {
  Serial.begin(115200);
  screen.begin();
  blackout();
  IPAddress host;
  configured = strlen(TAITAI_SSID) && hexString(TAITAI_KEY,64) && host.fromString(TAITAI_HOST) &&
    (host[0] == 10 || (host[0] == 192 && host[1] == 168) || (host[0] == 172 && host[1] >= 16 && host[1] <= 31));
  if (!configured) { Serial.println("Configure private LAN and pairing first."); return; }
  WiFi.mode(WIFI_STA); WiFi.persistent(false); WiFi.setAutoReconnect(true);
  WiFi.begin(TAITAI_SSID,TAITAI_PASSWORD);
  socketClient.begin(host,TAITAI_PORT,"/taitai");
  socketClient.setExtraHeaders(""); // Native handshake has no browser Origin.
  socketClient.onEvent(onSocket); socketClient.setReconnectInterval(2500);
}
void loop() {
  if (!display.tick(millis(), screen)) drop();
  if (session.isEmpty() && screen.visible) screen.hide();
  if (!configured) { delay(50); return; }
  static uint32_t lastWifiAttempt = 0;
  if (WiFi.status() != WL_CONNECTED) {
    if (!session.isEmpty() || screen.visible) drop();
    if (millis()-lastWifiAttempt > 10000) { lastWifiAttempt = millis(); WiFi.reconnect(); }
  } else {
    socketClient.loop();
    if (socketClient.isConnected() && millis()-lastServer > 15000) drop();
    if (display.selected && millis()-lastBeat >= 4000) {
      lastBeat = millis();
      JsonDocument report; report["driver"] = screen.name; report["visible"] = screen.visible;
      sendFrame("heartbeat",display.version,report);
    }
  }
  delay(2);
}

