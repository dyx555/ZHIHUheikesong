#pragma once
#include <Arduino.h>

#include "display_command.h"

// UART adapter contract. Replace this implementation only after confirming the panel protocol.
class MockScreenDriver {
public:
  const char *name = "mock";
  bool visible = false;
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
