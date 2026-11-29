#pragma once
#include <Arduino.h>

#include "display_command.h"

// UART adapter contract. Replace this implementation only after confirming the panel protocol.
class MockScreenDriver {
public:
  const char *name = "mock";
  static constexpr bool boundedBlackout = true;
  bool visible = false;
  void begin() {}
  bool authorizeUntil(uint32_t /* absolute millis deadline */) { return true; }
  bool outfit(JsonArrayConst ids) {
    if (ids.isNull()) return false;
    Serial.print("[mock] outfits="); serializeJson(ids, Serial); Serial.println();
    return true;
  }
  bool hide() {
    visible = false;
    Serial.println("[mock] black");
    return true;
  }
  bool show(const Animation &animation) {
    visible = true;
    Serial.printf("[mock] resource=%u loop=%d\n", animation.resource, animation.loop);
    return true;
  }
};

// A product adapter supplies TaitaiScreenDriver with the same ACK-based interface.
#if __has_include("taitai_screen_driver.h")
#include "taitai_screen_driver.h"
#else
using TaitaiScreenDriver = MockScreenDriver;
#endif
