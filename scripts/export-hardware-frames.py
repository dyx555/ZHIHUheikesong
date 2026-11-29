"""Prepare black-background PNG sequences for import into a panel vendor's tool."""
import argparse
import json
import math
from pathlib import Path
from PIL import Image, ImageOps

root = Path(__file__).resolve().parents[1]
assets = root / "resources/taitai"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--width", type=int, required=True)
parser.add_argument("--height", type=int, required=True)
parser.add_argument("--fps", type=int, choices=range(1, 61))
parser.add_argument("--rotate", type=int, choices=[0, 90, 180, 270], default=0, help="degrees counterclockwise")
parser.add_argument("--mirror", action="store_true", help="horizontal reflection after rotation")
args = parser.parse_args()
if not (0 < args.width <= 4096 and 0 < args.height <= 4096):
    parser.error("dimensions must be 1–4096 pixels")
catalog = json.loads((assets / "character.json").read_text(encoding="utf-8"))
mapping = json.loads((root / "firmware/taitai/animations.json").read_text(encoding="utf-8"))
args.output.mkdir(parents=True, exist_ok=True)
if any(args.output.iterdir()):
    parser.error("choose an empty output directory")
resources = {}
for row in mapping.values():
    resource, asset = row["resource"], row["asset"]
    if resource in resources:
        if resources[resource]["asset"] != asset:
            raise ValueError(f"conflicting assets for resource {resource}")
        continue
    animation = catalog["animations"][asset]
    frames, original_fps = animation["frames"], animation["fps"]
    fps = args.fps or original_fps
    count = math.ceil(len(frames) * fps / original_fps)
    target = args.output / str(resource)
    target.mkdir()
    for i in range(count):
        path = frames[min(len(frames)-1, i*original_fps//fps)]
        image = Image.open(assets / path).convert("RGBA")
        if prop := animation.get("prop"):
            layer = Image.open(assets / prop["path"]).convert("RGBA")
            w = round(image.width * prop["width"] / 100)
            layer = layer.resize((w, round(layer.height*w/layer.width)), Image.Resampling.LANCZOS)
            x = round(image.width * prop["x"]/100 - w/2)
            y = round(image.height * prop["y"]/100 - layer.height/2)
            image.alpha_composite(layer, (x,y))
        image = image.rotate(args.rotate, expand=True)
        if args.mirror:
            image = ImageOps.mirror(image)
        image = ImageOps.contain(image, (args.width, args.height), Image.Resampling.LANCZOS)
        canvas = Image.new("RGB", (args.width,args.height), "black")
        canvas.paste(image, ((canvas.width-image.width)//2,(canvas.height-image.height)//2), image)
        canvas.save(target / f"{i:04}.png")
    resources[resource] = {"asset": asset, "fps": fps, "frames": count}
(args.output / "manifest.json").write_text(json.dumps({"resources": resources, "activities": mapping}, indent=2))
