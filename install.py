#!/usr/bin/env python3
"""Fresh Linux installation. stdout is a single JSON record, never service logs."""
import argparse
import hashlib
import http.client
import json
import os
from pathlib import Path
import platform
import re
import socket
import subprocess
import sys
import urllib.request

REVISION = "e193af2da795066799fb8368551cef3be9f3fefe"
SHA256 = "a5ea9cd6888da7c30e5b55bedaa9070230db7b9635349e10334420257f5d99b3"
LOCAL = "http://localhost:8787"
DOCKER = ["docker", "--host", "unix:///var/run/docker.sock"]
COMPOSE = DOCKER + ["compose", "--env-file", ".env", "-f", "compose.yaml", "-p", "felis"]
LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"


def fail(code):
    print(json.dumps({"status": "error", "code": code}))
    sys.exit(1)


class Parser(argparse.ArgumentParser):
    def error(self, message):
        # argparse normally repeats raw arguments on stderr.
        fail("invalid_arguments")


def options():
    parser = Parser(allow_abbrev=False)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true")
    mode.add_argument("--check", action="store_true")
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--channel", choices=["stable", "nightly"], default="stable")
    source.add_argument("--version")
    parser.add_argument("--origin", default=LOCAL)
    parser.add_argument("--trust-proxy", default="none")
    parser.add_argument("--directory", type=Path, default=Path.home() / "felis")
    args = parser.parse_args()
    if args.version is not None and not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", args.version):
        fail("invalid_version")
    if args.origin != LOCAL:
        match = re.fullmatch(rf"https://{LABEL}(?:\.{LABEL})*\.[a-z]{{2,63}}(?::([1-9][0-9]{{0,4}}))?", args.origin)
        if not match or int(match[1] or 443) > 65535 or len(args.origin.split(":")[1]) > 255:
            fail("invalid_origin")
    if not re.fullmatch(r"none|cloudflare|x-forwarded-for:[1-9]", args.trust_proxy):
        fail("invalid_proxy")
    if args.origin == LOCAL and args.trust_proxy != "none":
        fail("invalid_proxy")
    if not args.directory.is_absolute() or ".." in args.directory.parts:
        fail("invalid_directory")
    return args


def run(code, command, cwd="/", timeout=30):
    # Ignore ambient Compose overrides, remote Docker contexts and stdin.
    env = {k: os.environ[k] for k in ("PATH", "HOME") if k in os.environ}
    try:
        return subprocess.run(command, cwd=cwd, env=env, stdin=subprocess.DEVNULL,
                              capture_output=True, check=True, timeout=timeout,
                              text=True).stdout.strip()
    except (OSError, subprocess.SubprocessError, UnicodeError):
        fail(code)


def has_existing_data(volumes, networks):
    return any(v.startswith(("felis_", "felis-computer-", "felis-project-")) for v in volumes) or any(
        n in ("felis-computers", "felis_default") or n.startswith("felis-project-") for n in networks
    )


def check_empty():
    if run("docker", DOCKER + ["ps", "-aq", "--filter", "label=com.docker.compose.project=felis"]):
        fail("existing_project")
    volumes = run("docker", DOCKER + ["volume", "ls", "-q"]).splitlines()
    networks = run("docker", DOCKER + ["network", "ls", "--format", "{{.Name}}"]).splitlines()
    if has_existing_data(volumes, networks):
        fail("existing_data")
    try:
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 8787))
    except OSError:
        fail("port_busy")


def preflight(directory):
    if sys.platform != "linux" or platform.machine() not in ("x86_64", "aarch64"):
        fail("unsupported_host")
    if directory.exists() or directory.is_symlink() or not os.access(directory.parent, os.W_OK | os.X_OK):
        fail("directory_unavailable")
    info = run("docker", DOCKER + ["info", "--format", "{{.OSType}} {{.NCPU}} {{.MemTotal}}"])
    if not re.fullmatch(r"linux [0-9]+ [0-9]+", info):
        fail("docker")
    if "--wait-timeout" not in run("compose", DOCKER + ["compose", "up", "--help"]):
        fail("compose")
    check_empty()
    return {"cpus": int(info.split()[1]), "memory_bytes": int(info.split()[2])}


def manifest():
    url = f"https://raw.githubusercontent.com/thx-42/felis/{REVISION}/compose.yaml"
    try:
        with urllib.request.urlopen(url, timeout=30) as response:
            data = response.read(65536)
    except (OSError, http.client.HTTPException):
        fail("download")
    if hashlib.sha256(data).hexdigest() != SHA256:
        fail("checksum")
    return data


def write_config(directory, settings, data):
    os.umask(0o077)
    try:
        directory.mkdir()
        with (directory / "compose.yaml").open("xb") as file:
            file.write(data)
        with (directory / ".env").open("x") as file:
            for key, value in settings.items():
                file.write(f"{key}={value}\n")
    except OSError:
        fail("write")


def install(directory, settings):
    write_config(directory, settings, manifest())
    run("config", COMPOSE + ["config", "--quiet"], directory)
    run("pull", COMPOSE + ["pull"], directory, 1800)
    check_empty()
    run("startup", COMPOSE + ["up", "-d", "--wait", "--wait-timeout", "120",
                             "felis", "spawner"], directory, 180)
    running = run("health", COMPOSE + ["ps", "--status", "running", "--services"], directory)
    if not {"felis", "spawner"}.issubset(running.splitlines()):
        fail("health")


def main():
    args = options()
    settings = {
        "FELIS_TAG": args.version or ("nightly" if args.channel == "nightly" else "latest"),
        "FELIS_ORIGIN": args.origin,
        "FELIS_TRUST_PROXY": args.trust_proxy,
    }
    result = {"status": "plan", "directory": str(args.directory), "settings": settings,
              "listen": "127.0.0.1:8787", "docker_socket": "/var/run/docker.sock"}
    if args.apply or args.check:
        result["host"] = preflight(args.directory)
        result["status"] = "checked"
    if args.apply:
        install(args.directory, settings)
        result["status"] = "owner_setup_required"
    print(json.dumps(result))


if __name__ == "__main__":
    main()
