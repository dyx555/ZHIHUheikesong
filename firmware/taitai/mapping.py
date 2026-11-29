"""Generate the device lookup table from the same manifest as Electron."""
Import("env")
import json
import re
from pathlib import Path

project = Path(env.subst("$PROJECT_DIR"))
mapping = json.loads((project / "animations.json").read_text())
rows = []
for activity, row in mapping.items():
    assert re.fullmatch(r"[a-z_]{1,32}", activity)
    assert type(row["resource"]) is int and 0 <= row["resource"] <= 65535
    assert type(row["loop"]) is bool
    rows.append('{"%s", %d, %s},' % (activity, row["resource"], str(row["loop"]).lower()))
target = Path(env.subst("$BUILD_DIR")) / "generated"
target.mkdir(parents=True, exist_ok=True)
header = target / "animations.h"
content = "\n".join(rows)
if not header.exists() or header.read_text() != content:
    header.write_text(content)
env.Append(CPPPATH=[str(target)])
