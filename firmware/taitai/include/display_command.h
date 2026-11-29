#pragma once
#include <ArduinoJson.h>
#include <stdint.h>
#include <string.h>

struct Animation { const char *activity; uint16_t resource; bool loop; };
static const Animation animations[] = {
#include "animations.h"
};
inline const Animation *lookup(const char *id) {
  for (const auto &animation : animations)
    if (id && strcmp(animation.activity, id) == 0) return &animation;
  return nullptr;
}

struct DisplayState {
  uint32_t lastCommand = 0, version = 0;
  bool lastOk = false;
  const Animation *selected = nullptr;

  template<class Driver>
  bool apply(const char *type, uint32_t id, uint32_t revision, JsonObjectConst payload, Driver &screen) {
    if (lastCommand && id == lastCommand) return lastOk;
    if (!id || id < lastCommand || revision < version) return false;
    bool ok = false;
    if (strcmp(type, "sync_state") == 0) {
      const auto *next = lookup(payload["activity"] | "");
      ok = revision > 0 && next && payload["visible"].is<bool>() && !payload["visible"].as<bool>() &&
        payload["character"] == "taitai" && payload["space"] == "desktop" &&
        payload["lease"].isNull() && payload["outfits"].is<JsonArrayConst>() && screen.hide();
      if (ok) { selected = next; version = revision; }
    } else if (selected && revision == version) {
      if (strcmp(type, "hide") == 0) ok = screen.hide();
      else if (strcmp(type, "show") == 0) ok = screen.show(*selected);
      else if (strcmp(type, "play_animation") == 0) {
        const auto *next = lookup(payload["activity"] | "");
        if (next && screen.show(*next)) { selected = next; ok = true; }
      }
    }
    lastCommand = id;
    lastOk = ok;
    return ok;
  }
};
