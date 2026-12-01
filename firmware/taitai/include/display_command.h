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
inline bool isOutfitSignal(const char *type) {
  return !strcmp(type, "outfit_changed") || !strcmp(type, "outfit_restore");
}

struct DisplayState {
  static constexpr uint32_t leaseMs = 10000;
  uint32_t lastCommand = 0, version = 0, preparedAt = 0, issuedAt = 0;
  bool lastOk = false, leased = false;
  char transaction[37] = {};
  const Animation *selected = nullptr, *playing = nullptr;

  template<class Driver> bool tick(uint32_t now, Driver &screen) {
    if (transaction[0] && now - preparedAt >= leaseMs) transaction[0] = 0;
    if ((!leased && screen.visible) || (leased && now - issuedAt >= leaseMs)) {
      if (!screen.hide()) return false;
      leased = false;
      playing = nullptr;
    }
    return true;
  }

  template<class Driver>
  bool apply(const char *type, uint32_t id, uint32_t revision, JsonObjectConst payload, Driver &screen, uint32_t now) {
    if (!tick(now, screen)) return false;
    if (lastCommand && id == lastCommand) return lastOk;
    if (!id || id < lastCommand || !revision || revision < version) return false;
    const char *tx = payload["tx"] | "";
    const auto *next = lookup(payload["activity"] | "");
    bool ok = false;
    if (!strcmp(type, "sync_state") && next && payload["character"] == "taitai") {
      ok = leased ? (playing == next || screen.show(*next)) : screen.hide();
      if (ok) { selected = next; playing = leased ? next : nullptr; }
    } else if (selected && isOutfitSignal(type)) {
      ok = payload.size() == 0;
    } else if (selected && strlen(tx) == 36) {
      if (!strcmp(type, "prepare") && payload["leaseMs"] == leaseMs) {
        strcpy(transaction, tx);
        preparedAt = now;
        ok = true;
      } else if (!strcmp(type, "grant") && transaction[0] && !strcmp(transaction, tx) && next) {
        transaction[0] = 0;
        const auto *clip = leased ? next : lookup("travel_return");
        ok = clip && screen.authorizeUntil(preparedAt + leaseMs) && (playing == clip || screen.show(*clip));
        if (ok) { selected = next; playing = clip; leased = true; issuedAt = preparedAt; }
      } else if (!strcmp(type, "revoke")) {
        transaction[0] = 0;
        ok = screen.hide();
        if (ok) { leased = false; playing = nullptr; }
      }
    }
    lastCommand = id;
    version = revision;
    lastOk = ok;
    return ok;
  }
};
