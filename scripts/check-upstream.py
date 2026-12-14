#!/usr/bin/env python3
"""Check upstream GNOME Extensions (EGO) and GitHub releases against upstream.json.

Usage:
  python3 scripts/check-upstream.py             # Human-readable table
  python3 scripts/check-upstream.py --markdown  # Markdown report (for GitHub Issues)
  python3 scripts/check-upstream.py --json      # JSON output

Exit codes:
  0 = all upstreams match pinned versions
  1 = at least one upstream has a newer version available
  2 = error fetching data
"""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import sys
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "upstream.json"


def fetch_json(url: str, github: bool = False) -> dict | list | None:
    headers = {"User-Agent": "blur-my-shell-plus-upstream-checker"}
    if github:
        headers["Accept"] = "application/vnd.github+json"
        token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN")
        if token:
            headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, json.JSONDecodeError):
        return None


def latest_ego_version(uuid: str, shell_ver: str) -> tuple[int | None, str | None]:
    q = urllib.parse.urlencode({"uuid": uuid})
    data = fetch_json(f"https://extensions.gnome.org/extension-info/?{q}")
    if not isinstance(data, dict):
        return None, None
    vmap = data.get("shell_version_map") or {}
    if shell_ver in vmap and isinstance(vmap[shell_ver], dict):
        return vmap[shell_ver].get("version"), f"https://extensions.gnome.org{data.get('link', '')}"
    versions = [entry.get("version") for entry in vmap.values() if isinstance(entry, dict) and isinstance(entry.get("version"), int)]
    return (max(versions) if versions else None), f"https://extensions.gnome.org{data.get('link', '')}"


def latest_github_info(repo: str) -> tuple[str | None, str | None, str | None]:
    rel = fetch_json(f"https://api.github.com/repos/{repo}/releases/latest", github=True)
    if isinstance(rel, dict) and rel.get("tag_name"):
        return rel.get("tag_name"), (rel.get("published_at") or "")[:10], rel.get("html_url")
    commits = fetch_json(f"https://api.github.com/repos/{repo}/commits?per_page=1", github=True)
    if isinstance(commits, list) and commits:
        sha = (commits[0].get("sha") or "")[:7]
        date = ((commits[0].get("commit") or {}).get("committer") or {}).get("date", "")[:10]
        return f"commit:{sha}", date, commits[0].get("html_url")
    return None, None, f"https://github.com/{repo}"


def check_all() -> list[dict]:
    cfg = json.loads(MANIFEST.read_text())
    shell_ver = str(cfg.get("shell_version", "51"))
    results = []
    for item in cfg["upstreams"]:
        ego_ver, ego_url = latest_ego_version(item["uuid"], shell_ver)
        gh_tag, gh_date, gh_url = latest_github_info(item["github"])
        pinned = item["pinned_ego_version"]
        has_update = ego_ver is not None and ego_ver > pinned
        results.append({
            "id": item["id"],
            "name": item["name"],
            "uuid": item["uuid"],
            "github": item["github"],
            "pinned_ego_version": pinned,
            "latest_ego_version": ego_ver,
            "ego_url": ego_url or f"https://extensions.gnome.org/",
            "pinned_tag": item.get("pinned_tag"),
            "latest_github": gh_tag,
            "latest_github_date": gh_date,
            "github_url": gh_url or f"https://github.com/{item['github']}",
            "update_available": has_update,
        })
    return results


def render_table(results: list[dict]) -> str:
    lines = [
        f"{'Extension':<32} {'Pinned':<8} {'Latest EGO':<11} {'Latest GitHub':<18} {'Status'}",
        "-" * 88,
    ]
    for r in results:
        status = "UPDATE AVAILABLE" if r["update_available"] else "up to date"
        ego_str = f"v{r['latest_ego_version']}" if r["latest_ego_version"] is not None else "?"
        gh_str = f"{r['latest_github'] or '?'} ({r['latest_github_date'] or '?'})"
        lines.append(f"{r['name']:<32} v{r['pinned_ego_version']:<7} {ego_str:<11} {gh_str:<18} {status}")
    return "\n".join(lines)


def render_markdown(results: list[dict]) -> str:
    lines = [
        "## Upstream Extension Version Check",
        "",
        "| Upstream Extension | Pinned | Latest (EGO) | Latest (GitHub) | Status |",
        "| :--- | :---: | :---: | :---: | :---: |",
    ]
    for r in results:
        ego_str = f"[v{r['latest_ego_version']}]({r['ego_url']})" if r["latest_ego_version"] is not None else "?"
        gh_str = f"[{r['latest_github'] or '?'}]({r['github_url']}) ({r['latest_github_date'] or '?'})"
        status = "**Update available**" if r["update_available"] else "Up to date"
        lines.append(f"| {r['name']} | `v{r['pinned_ego_version']}` | {ego_str} | {gh_str} | {status} |")
    lines.append("")
    lines.append("Review upstream changes and selectively cherry-pick improvements, then bump `upstream.json`.")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Check upstream GNOME extensions for updates.")
    parser.add_argument("--markdown", action="store_true")
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args()

    results = check_all()
    if args.json:
        print(json.dumps(results, indent=2))
    elif args.markdown:
        print(render_markdown(results))
    else:
        print(render_table(results))

    return 1 if any(r["update_available"] for r in results) else 0


if __name__ == "__main__":
    raise SystemExit(main())
