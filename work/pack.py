"""Create a source snapshot from the same reviewed list used in CI, without Git history."""
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
files = json.loads(subprocess.check_output(
    ["node", "work/check-public.cjs", "--files"], cwd=root
))
output = root / "outputs" / "Ritm-source.zip"
output.parent.mkdir(exist_ok=True)
with ZipFile(output, "w", ZIP_DEFLATED) as archive:
    for name in files:
        archive.write(root / name, name)
with ZipFile(output) as archive:
    if archive.testzip() or archive.namelist() != files:
        raise RuntimeError("Archive verification failed")
print(output, len(files))
