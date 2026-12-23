"""Build a local release from a fixed file list. No VCS or user profiles."""
import hashlib
from pathlib import Path
import subprocess
import sys
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
name = "Metro-Islands-1.1-rc2"
files = """
README.md
.gitignore
LICENSE
preview.png
dist/D.js
dist/Open-Historia-LICENSE.txt
dist/OpenCC-LICENSE.txt
dist/atlas.css
dist/atlas.js
dist/boot.js
dist/capital-ui.js
dist/compare.js
dist/contribution.js
dist/director.js
dist/dispatch.js
dist/finance.js
dist/handbook-data.js
dist/handbook.css
dist/handbook.js
dist/index.html
dist/islands.js
dist/junctions.js
dist/layers.js
dist/management.js
dist/map.js
dist/mesh.js
dist/names.js
dist/notebook.js
dist/objectives.js
dist/opencc-mini.js
dist/ops.css
dist/phasing.js
dist/pipeline.js
dist/planner.js
dist/planning.js
dist/platform.js
dist/poster.js
dist/pulse.js
dist/rail.js
dist/regions.js
dist/relay.js
dist/resilience.js
dist/service-plan.js
dist/settlement.js
dist/sim.js
dist/stations.js
dist/storage.js
dist/style.css
dist/surplus.js
dist/treasury.js
dist/ui.js
dist/ventures.js
dist/views.js
tests/browser.py
tests/pulse.py
tests/community.cjs
tests/engine.cjs
tests/smoke.cjs
tools/build.py
tools/handbook.cjs
tools/release.py
""".split()
for test in ("smoke", "community"):
    subprocess.run(["node", f"tests/{test}.cjs"], cwd=root, check=True)
subprocess.run([sys.executable, "tools/build.py"], cwd=root, check=True)
out = root / "release"
out.mkdir(exist_ok=True)
game = out / (name+".html")
game.write_bytes((root/"metro-islands.html").read_bytes())
src = out / (name+"-source.zip")
with ZipFile(src, "w") as archive:
    for filename in sorted(files):
        path = root / filename
        if path.resolve() != path or not path.is_file():
            raise ValueError(filename)
        entry = ZipInfo(name+"/"+filename, (2026, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED)
checksum = out / (name+"-SHA256.txt")
checksum.write_text("".join(hashlib.sha256(p.read_bytes()).hexdigest()+"  "+p.name+chr(10)
                            for p in (game, src)), encoding="ascii")
print("Built", game.name, src.name)
