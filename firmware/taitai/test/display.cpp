// Native regression against the firmware command handler and generated resource table.
#include <cassert>
#include "display_command.h"
struct Screen {
  int plays = 0, resource = 0;
  bool visible = false;
  bool show(const Animation &animation) { ++plays; resource = animation.resource; return visible = true; }
  bool hide() { visible = false; return true; }
};

int main() {
  DisplayState state;
  Screen screen;
  JsonDocument body;
  assert(!state.apply("show",2,1,body.as<JsonObjectConst>(),screen));
  assert(!deserializeJson(body,R"({"activity":"read","visible":false,"character":"taitai","space":"desktop","lease":null,"outfits":[]})"));
  auto apply = [&](const char *type, int id, int revision) {
    return state.apply(type,id,revision,body.as<JsonObjectConst>(),screen);
  };
  assert(apply("sync_state",3,2) && !screen.visible);
  assert(apply("show",4,2) && screen.resource == lookup("read")->resource);
  body["activity"] = "paint";
  assert(apply("play_animation",5,2) && screen.resource == lookup("paint")->resource);
  assert(apply("play_animation",5,2) && screen.plays == 2);
  assert(!apply("show",4,2) && !apply("show",6,1));
  assert(apply("hide",7,2) && !screen.visible);
  body["activity"] = "unknown";
  assert(!apply("play_animation",8,2) && !screen.visible);
  state = DisplayState{};
  assert(!apply("show",2,2));
}
