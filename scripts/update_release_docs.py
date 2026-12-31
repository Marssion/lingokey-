#!/usr/bin/env python3
"""
Automatically update CHANGELOG.md, README.md (latest release section),
and generate macos/dist/RELEASE_NOTES.md during GitHub Actions releases.
"""

from __future__ import annotations

import datetime
import os
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHANGELOG_PATH = ROOT / "CHANGELOG.md"
README_PATH = ROOT / "README.md"
RELEASE_NOTES_PATH = ROOT / "macos" / "dist" / "RELEASE_NOTES.md"

CHANGELOG_MARKER = "<!-- AUTO_CHANGELOG_START -->"
README_START = "<!-- LATEST_RELEASE_START -->"
README_END = "<!-- LATEST_RELEASE_END -->"


def run_git(args: list[str]) -> str:
    try:
        out = subprocess.check_output(
            ["git", *args],
            cwd=str(ROOT),
            stderr=subprocess.DEVNULL,
            text=True,
        )
        return out.strip()
    except Exception:
        return ""


def find_previous_tag(current_tag: str) -> str | None:
    raw = run_git(["tag", "--list", "v*", "--sort=-v:refname"])
    if not raw:
        return None
    tags = [t.strip() for t in raw.splitlines() if t.strip()]
    for tag in tags:
        if tag != current_tag:
            return tag
    return None


def collect_changes(current_tag: str, custom_notes: str) -> list[str]:
    bullets: list[str] = []
    if custom_notes.strip():
        for line in custom_notes.strip().splitlines():
            cleaned = line.strip().lstrip("-*•").strip()
            if cleaned:
                bullets.append(cleaned)
        if bullets:
            return bullets

    prev_tag = find_previous_tag(current_tag)
    log_range = f"{prev_tag}..HEAD" if prev_tag else "HEAD"
    raw = run_git(["log", log_range, "--no-merges", "--pretty=format:%s", "-n", "30"])
    seen: set[str] = set()
    for line in raw.splitlines():
        msg = line.strip()
        if not msg:
            continue
        lower = msg.lower()
        if "[skip ci]" in lower or lower.startswith("docs(release):"):
            continue
        if msg not in seen:
            seen.add(msg)
            bullets.append(msg)

    if not bullets:
        bullets.append("优化稳定性与构建流程，发布 Apple Silicon & Intel 通用 `.dmg` 安装包")
    return bullets[:15]


def update_changelog(tag: str, release_date: str, bullets: list[str]) -> None:
    bullet_lines = "\n".join(f"- {item}" for item in bullets)
    new_section = f"## [{tag}] - {release_date}\n\n{bullet_lines}\n"

    if CHANGELOG_PATH.exists():
        content = CHANGELOG_PATH.read_text(encoding="utf-8")
    else:
        content = f"# 更新日志 / Changelog\n\n{CHANGELOG_MARKER}\n"

    if CHANGELOG_MARKER not in content:
        content = f"{content.rstrip()}\n\n{CHANGELOG_MARKER}\n"

    # Replace existing entry for the exact same tag if re-running a release
    escaped_tag = re.escape(tag)
    existing_pattern = re.compile(
        rf"## \[{escaped_tag}\][^\n]*\n[\s\S]*?(?=\n## \[|\Z)",
        re.MULTILINE,
    )
    if existing_pattern.search(content):
        updated = existing_pattern.sub(new_section.rstrip("\n"), content, count=1)
    else:
        idx = content.index(CHANGELOG_MARKER) + len(CHANGELOG_MARKER)
        before = content[:idx]
        after = content[idx:].lstrip("\n")
        updated = f"{before}\n{new_section}\n{after}" if after else f"{before}\n{new_section}"

    CHANGELOG_PATH.write_text(updated.rstrip() + "\n", encoding="utf-8")


def update_readme(tag: str, version: str, release_date: str, repo: str, bullets: list[str]) -> None:
    if not README_PATH.exists():
        return
    content = README_PATH.read_text(encoding="utf-8")
    if README_START not in content or README_END not in content:
        return

    dmg_name = f"LingoKey-{version}-macOS-Universal.dmg"
    if repo:
        dmg_url = f"https://github.com/{repo}/releases/download/{tag}/{dmg_name}"
        download_line = f"> - 下载最新版：**[{dmg_name}]({dmg_url})**（双击后拖入 `Applications` 即可使用）"
    else:
        download_line = f"> - 前往本仓库右侧 **Releases** 下载 `{dmg_name}`，双击后拖入 `Applications` 即可使用。"

    preview_bullets = bullets[:3]
    summary_text = "；".join(preview_bullets)
    block = "\n".join(
        [
            README_START,
            f"> **最新版本：`{tag}`**（发布日期：{release_date}）· 支持 Apple Silicon & Intel（macOS 13+）",
            ">",
            download_line,
            f"> - 本次更新：{summary_text}",
            "> - [查看完整更新日志 (CHANGELOG.md)](./CHANGELOG.md)",
            README_END,
        ]
    )

    pattern = re.compile(
        re.escape(README_START) + r"[\s\S]*?" + re.escape(README_END),
        re.MULTILINE,
    )
    updated = pattern.sub(block, content, count=1)
    README_PATH.write_text(updated, encoding="utf-8")


def write_release_notes(tag: str, version: str, bullets: list[str]) -> None:
    RELEASE_NOTES_PATH.parent.mkdir(parents=True, exist_ok=True)
    bullet_lines = "\n".join(f"- {item}" for item in bullets)
    body = f"""## LingoKey {tag} for macOS (Apple Silicon & Intel Universal)

### 更新内容 / What's New
{bullet_lines}

### 安装步骤 / Installation
1. 下载下方 **`LingoKey-{version}-macOS-Universal.dmg`** 并双击打开。
2. 将 **`LingoKey.app`** 直接拖拽到右侧的 **`Applications`（应用程序）** 文件夹即可完成安装（如已安装旧版选择「替换」）。
3. 首次打开若提示“无法验证开发者”，请 **右键 `LingoKey.app` → 选择「打开」**（或在「系统设置 → 隐私与安全性」点击「仍要打开」）。
4. 首次启动会自动弹出欢迎向导，按引导选择辅助语言、开启辅助功能权限并配置大模型 Key 或本地 Ollama 即可开始使用。
"""
    RELEASE_NOTES_PATH.write_text(body, encoding="utf-8")


def main() -> None:
    raw_tag = os.environ.get("RELEASE_TAG", "v1.0.0").strip() or "v1.0.0"
    tag = raw_tag if raw_tag.startswith("v") else f"v{raw_tag}"
    version = os.environ.get("RELEASE_VERSION", tag.lstrip("v")).strip() or tag.lstrip("v")
    repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
    custom_notes = os.environ.get("CUSTOM_NOTES", "")
    release_date = os.environ.get(
        "RELEASE_DATE",
        datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d"),
    )

    bullets = collect_changes(tag, custom_notes)
    update_changelog(tag, release_date, bullets)
    update_readme(tag, version, release_date, repo, bullets)
    write_release_notes(tag, version, bullets)

    print(f"Updated CHANGELOG.md, README.md, and {RELEASE_NOTES_PATH.name} for {tag} ({len(bullets)} item(s))")


if __name__ == "__main__":
    main()
