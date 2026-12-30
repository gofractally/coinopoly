#!/usr/bin/env python3
"""Build Coinopoly, verify its release, and optionally check a provider set."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory


def providers(root, accounts, run):
    """Require all five exports from the intended network, including system services."""
    pinned = json.loads((root / "dependencies.lock").read_bytes())["interfaces"]
    with TemporaryDirectory() as tmp:
        for name in pinned:
            files = [accounts / (name + ".json"), accounts / "service" / (name + ".json")]
            owner = name.split("+", 1)[0]
            release = accounts / owner
            manifest = release / "psibase.json"
            if manifest.is_file():
                data = json.loads(manifest.read_bytes())
                for module, suffix in data["code"].items():
                    if data["account"] + suffix != name:
                        continue
                    source = Path(module)
                    if source.parent != Path("server") or source.suffix != ".wasm":
                        raise SystemExit(f"Invalid service module for @{name}")
                    files.append(release / source.with_suffix(".schema.json"))
            path = next((p for p in files if p.is_file()), None)
            if path is None:
                raise SystemExit(f"Missing @{name} schema under {accounts}")
            raw = json.loads(path.read_bytes())
            contract = raw.get("schema", raw)
            if contract.get("service") != name:
                raise SystemExit(f"Expected @{name} in {path}")
            (Path(tmp) / (name + ".json")).write_text(json.dumps(contract))
        report = run("deps", "check", root, "--source", tmp, "--report", "json",
                     stdout=subprocess.PIPE).stdout
        rows = json.loads(report)["rows"]
        if ({r["account"] for r in rows} != set(pinned)
                or any(r["status"] != "exact" for r in rows)):
            raise SystemExit("Provider schemas differ from dependencies.lock")
        print("Matched", len(rows), "provider schemas")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--sdk", type=Path, default=os.environ.get("PSIDK_HOME"),
                        help="Installed PsiSDK root holding psidk and ide/")
    parser.add_argument("--out", type=Path, help="New directory outside this checkout")
    parser.add_argument("--providers", type=Path, help="Provider directory with NAME.json or per-account release folders")
    parser.add_argument("--check-only", action="store_true", help="Check providers without a build")
    parser.add_argument("--clean", action="store_true", help="Bypass build caches")
    args = parser.parse_args()
    if args.check_only and not args.providers:
        parser.error("Pass --providers with --check-only")
    if not args.out and not args.check_only:
        parser.error("Pass --out for a build")
    root = Path(__file__).resolve().parents[1]
    program = "psidk.exe" if os.name == "nt" else "psidk"
    cli = (args.sdk.expanduser() / program if args.sdk else shutil.which(program))
    if not cli:
        parser.error("Install psidk or pass --sdk with its installation path")
    cli = Path(cli).resolve()
    sdk = cli.parent
    lock = json.loads((root / "pside.lock").read_bytes())
    kit = sdk / "ide/sdk/cargo.lock"
    if not kit.is_file() or json.loads(kit.read_bytes()) != lock:
        parser.error("This checkout requires the PsiSDK cargo profile " + lock["sdk"])

    def psidk(*command, **kwargs):
        return subprocess.run([cli, *command], cwd=root, check=True,
                              env={**os.environ, "PSIDK_HOME": str(sdk)}, **kwargs)

    if args.providers:
        providers(root, args.providers.expanduser().resolve(), psidk)
    if args.check_only:
        return
    out = args.out.expanduser().resolve()
    if out.exists() or root in out.parents or sdk in out.parents:
        parser.error("Choose a new output directory outside both the project and SDK")
    out.mkdir(parents=True)
    bundle = out / "Coinopoly.zip"
    psidk("build", root, "--release", *(["--clean"] if args.clean else []),
          "--out", out / "release", "--zip", bundle)
    data = psidk("verify", bundle, "--report", "json", stdout=subprocess.PIPE).stdout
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
