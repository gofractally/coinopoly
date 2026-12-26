#!/usr/bin/env python3
"""Build and verify Coinopoly from a standalone checkout with the pinned PsiDE SDK."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import zipfile


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sdk", type=Path, default=os.environ.get("PSIDE_SDK"),
                        help="Prepared PsiDE SDK folder (default PSIDE_SDK)")
    parser.add_argument("--out", required=True, type=Path, help="New directory outside this checkout")
    parser.add_argument("--clean", action="store_true", help="Bypass PsiDE build caches")
    args = parser.parse_args()
    if not args.sdk:
        parser.error("Pass --sdk or set PSIDE_SDK to the prepared PsiDE SDK directory")
    root = Path(__file__).resolve().parents[1]
    sdk, out = args.sdk.expanduser().resolve(), args.out.expanduser().resolve()
    if out.exists() or root in out.parents or sdk in out.parents:
        parser.error("Choose a new output directory outside both the project and SDK")
    lock = json.loads((root / "pside.lock").read_bytes())
    kit = sdk / "sdk" / "cargo.lock"
    if not kit.is_file() or json.loads(kit.read_bytes()) != lock:
        parser.error("This checkout requires the service-v1 PsiDE SDK with fingerprint " + lock["sdk"])
    program = "clpsi.exe" if os.name == "nt" else "clpsi"
    cli = shutil.which(program, path=str(sdk / "bin")) or shutil.which(program)
    if not cli:
        parser.error("Install clpsi or use a prepared SDK containing bin/clpsi")
    out.mkdir(parents=True)
    release = out / "release"
    bundle = out / "Coinopoly.zip"

    def pside(*command, **kwargs):
        return subprocess.run([cli, "pside", *command, "--sdk", sdk], cwd=out, check=True, **kwargs)

    pside("deps", "check", root)
    pside("build", root, *(["--clean"] if args.clean else []), "--out", release)
    with zipfile.ZipFile(bundle, "x") as z:
        for path in sorted(release.rglob("*")):
            if path.is_symlink():
                raise SystemExit("Unexpected symbolic link in release")
            if path.is_file():
                entry = zipfile.ZipInfo(path.relative_to(release).as_posix())
                entry.compress_type = zipfile.ZIP_DEFLATED
                z.writestr(entry, path.read_bytes())
    data = pside("verify", bundle, "--report", "json", stdout=subprocess.PIPE).stdout
    (out / "verification.json").write_bytes(data)
    report = json.loads(data)
    if not (report.get("ok") and report.get("locked") and report.get("status") == "verified"
            and report.get("sdk") == lock["sdk"] and report.get("account") == "oply"
            and not report.get("errors") and report.get("files")
            and all(row["status"] == "match" for row in report["files"])):
        raise SystemExit("Release verification failed. See verification.json")
    print("Verified", bundle, report["bundle"])


if __name__ == "__main__":
    main()
