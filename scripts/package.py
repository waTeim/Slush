"""Bundle editable source, leaving out local config, builds and submissions."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parent.parent
destination = root / "dist" / "SLUSH-V7-Kubernetes.zip"
destination.parent.mkdir(exist_ok=True)
names = [
    "index.html", "scripts/build.mjs", "scripts/playtest.mjs", ".gitattributes",
    "test/game.test.mjs", "test/headless.mjs",
    "README.md", "Makefile", "Dockerfile", "go.mod", "go.sum", "server/village.cjs", "local.mk.example",
    ".gitignore", ".dockerignore", "src/index.html", "src/favicon.svg",
    "server/inbox.css", "server/inbox.html",
    "values.yaml.example", "chart/.helmignore", "chart/Chart.yaml",
    "chart/values.yaml", "chart/README.md",
]
for pattern in [
    "server/*.go", "scripts/*.py", "scripts/*.sh", "tests/*.cjs",
    "src/play/*.js", "src/play/*.css", "src/play/*.png", "src/play/*.svg",
    "src/play/*.webp", "src/play/*.ogg", "k8s/*.yaml",
    "chart/templates/*.tpl", "chart/templates/*.yaml", "chart/templates/NOTES.txt",
    "chart/templates/tests/*.yaml",
]:
    names.extend(str(p.relative_to(root)) for p in root.glob(pattern)
                 if not p.name.startswith(".") and not p.is_symlink())

with ZipFile(destination, "w", ZIP_DEFLATED) as archive:
    for name in sorted(names):
        path = root / name
        if path.is_symlink() or not path.is_file():
            raise ValueError(name)
        archive.write(path, "slush-k8s/" + name)
with ZipFile(destination) as archive:
    assert archive.testzip() is None
    for name in names:
        assert archive.read("slush-k8s/" + name) == (root / name).read_bytes()
print(f"{destination} ({len(names)} files, {destination.stat().st_size:,} bytes)")
