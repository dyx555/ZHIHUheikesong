#include <cassert>
#include "display_command.h"

struct Screen {
  int plays = 0;
  bool visible = false;
  uint32_t deadline = 0;
  bool authorizeUntil(uint32_t until) { deadline = until; return true; }
  bool show(const Animation &) { ++plays; return visible = true; }
  bool hide() { visible = false; return true; }
};

int main() {
  DisplayState state;
  Screen screen;
  JsonDocument body;
  assert(!deserializeJson(body,R"({"character":"taitai","activity":"read","tx":"12345678-1234-1234-1234-123456789012","leaseMs":10000})"));
  uint32_t now = UINT32_MAX - 3000;
  auto apply = [&](const char *cmd, unsigned id, unsigned rev) {
    return state.apply(cmd,id,rev,body.as<JsonObjectConst>(),screen,now);
  };
  assert(!apply("grant",1,1));
  assert(apply("sync_state",2,2) && !screen.visible);
  assert(!apply("show",3,3));
  assert(apply("prepare",4,4) && !screen.visible);
  now += 100;
  assert(apply("grant",5,5) && screen.visible);
  assert(screen.deadline == uint32_t(UINT32_MAX - 3000 + 10000u));
  now += 9800;
  assert(apply("grant",5,5) && screen.plays == 1);
  now += 100;
  assert(state.tick(now,screen) && !screen.visible);
  assert(!apply("grant",6,6));
  assert(apply("prepare",7,7));
  now += 12000;
  assert(!apply("grant",8,8) && !screen.visible);
  assert(apply("prepare",9,9));
  assert(!apply("grant",10,8));
  assert(apply("revoke",11,11));
  assert(!apply("grant",12,12));
  assert(apply("prepare",13,13) && apply("grant",14,14));
  assert(apply("prepare",15,15) && apply("grant",16,16));
  assert(apply("revoke",17,17) && !screen.visible);
  JsonDocument signal;
  const JsonObjectConst empty = signal.to<JsonObject>();
  assert(state.apply("outfit_changed",18,17,empty,screen,now));
  assert(state.apply("outfit_changed",18,17,empty,screen,now));
  assert(state.apply("outfit_restore",19,17,empty,screen,now) && !screen.visible);
  assert(!apply("outfit_restore",20,17));
  state = DisplayState{};
  assert(!apply("grant",16,16) && !screen.visible);
}
