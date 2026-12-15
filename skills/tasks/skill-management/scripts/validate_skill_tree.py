#!/usr/bin/env python3
"""Deterministic validation gate for the dsh-for-law skills tree.

Checks:
1. SKILL.md files match the exact bundledSkills list in plugins/skills/index.js.
2. Registered SKILL.md frontmatter matches the strict name + description format.
3. Every relative Markdown link in skills/ resolves to an existing file within skills/.
4. No leftover external dead paths (~/.claude/plugins/, {baseDir}, /ns:cmd) or local user paths (/Users/...).
5. Every .py script under skills/ compiles cleanly on current Python (3.9+ baseline).
"""

from __future__ import annotations

import pathlib
import py_compile
import re
import sys
from urllib.parse import unquote

REPO_ROOT = pathlib.Path(__file__).resolve().parents[4]
SKILLS_ROOT = REPO_ROOT / "skills"
PLUGIN_INDEX = REPO_ROOT / "plugins" / "skills" / "index.js"

FRONTMATTER_RE = re.compile(
    r"^---\r?\nname: ([a-z0-9-]+)\r?\ndescription: ([^\r\n]+)\r?\n---\r?\n([\s\S]+)$"
)
FENCE_RE = re.compile(r"(?m)^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?^ {0,3}\1[ \t]*$")
INLINE_LINK_RE = re.compile(r"\]\([ \t]*(?:<([^>\n]+)>|([^\s)]+))")
REF_LINK_RE = re.compile(r"(?m)^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^>\n]+)>|([^\s]+))")
DEAD_PATH_PATTERNS = [
    (re.compile(r"~/.claude/plugins/"), "leftover Claude Code config path (~/.claude/plugins/)"),
    (re.compile(r"\{baseDir\}"), "leftover ClawHub placeholder ({baseDir})"),
    (re.compile(r"(?<![A-Za-z0-9_.:/])/[a-z][a-z0-9-]+:[a-z][a-z0-9-]+"), "leftover external slash command (/ns:cmd)"),
    (re.compile(r"/Users/[A-Za-z0-9._-]+/"), "hardcoded local macOS user path (/Users/...)"),
]


def load_registered_skills() -> list[str]:
    text = PLUGIN_INDEX.read_text(encoding="utf-8")
    match = re.search(r"const\s+bundledSkills\s*=\s*\[([\s\S]*?)\];", text)
    if not match:
        raise RuntimeError(f"Could not locate bundledSkills in {PLUGIN_INDEX}")
    return re.findall(r"['\"]([a-z0-9-]+)['\"]", match.group(1))


def strip_fences(text: str) -> str:
    return FENCE_RE.sub("", text)


def main() -> int:
    errors: list[str] = []
    warnings: list[str] = []

    registered = load_registered_skills()
    expected_entries = sorted(f"{name}/SKILL.md" for name in registered)
    found_entries = sorted(
        str(p.relative_to(SKILLS_ROOT).as_posix()) for p in SKILLS_ROOT.rglob("SKILL.md")
    )
    if found_entries != expected_entries:
        errors.append(
            f"SKILL.md inventory mismatch.\n  expected: {expected_entries}\n  found:    {found_entries}"
        )

    for name in registered:
        entry_path = SKILLS_ROOT / name / "SKILL.md"
        if not entry_path.is_file():
            errors.append(f"Missing registered entry: {entry_path.relative_to(REPO_ROOT)}")
            continue
        text = entry_path.read_text(encoding="utf-8")
        m = FRONTMATTER_RE.match(text)
        if not m:
            errors.append(f"Invalid frontmatter in {entry_path.relative_to(REPO_ROOT)}")
        elif m.group(1) != name or not m.group(2).strip() or not m.group(3).strip():
            errors.append(f"Frontmatter name/description/body check failed in {name}/SKILL.md")

    links_checked = 0
    for md_path in sorted(SKILLS_ROOT.rglob("*.md")):
        rel = md_path.relative_to(SKILLS_ROOT).as_posix()
        text = md_path.read_text(encoding="utf-8")
        prose = strip_fences(text)

        for pattern in (INLINE_LINK_RE, REF_LINK_RE):
            for lm in pattern.finditer(prose):
                href = lm.group(1) or lm.group(2)
                if re.match(r"^(?:[a-z][\w+.-]*:|//|#)", href, re.I):
                    continue
                dest = unquote(href.split("?", 1)[0].split("#", 1)[0])
                if pathlib.Path(dest).is_absolute():
                    errors.append(f"{rel}: link must be document-relative: {href}")
                    continue
                target = (md_path.parent / dest).resolve()
                if not target.is_file():
                    errors.append(f"{rel}: broken link -> {href}")
                elif SKILLS_ROOT.resolve() not in target.parents:
                    errors.append(f"{rel}: link escapes skills/ -> {href}")
                links_checked += 1

        # Skip self-documentation of dead patterns in import-skill.md
        if rel != "tasks/skill-management/import-skill.md":
            for dp_re, reason in DEAD_PATH_PATTERNS:
                if dp_re.search(prose):
                    warnings.append(f"{rel}: {reason}")

    py_checked = 0
    for py_path in sorted(SKILLS_ROOT.rglob("*.py")):
        try:
            py_compile.compile(str(py_path), doraise=True)
            py_checked += 1
        except py_compile.PyCompileError as exc:
            errors.append(f"Python syntax error in {py_path.relative_to(REPO_ROOT)}: {exc}")

    # Count paired .md + Word (.docx/.doc) templates across skills/
    docx_count = sum(1 for _ in SKILLS_ROOT.rglob("*.docx"))
    doc_count = sum(1 for _ in SKILLS_ROOT.rglob("*.doc"))

    print(
        f"Checked {len(registered)} registered entries, {links_checked} relative links, "
        f"{py_checked} Python scripts, {docx_count + doc_count} Word templates "
        f"({docx_count} .docx + {doc_count} .doc)."
    )
    if warnings:
        print(f"Warnings ({len(warnings)}):")
        for w in warnings:
            print(f"  [WARN] {w}")
    if errors:
        print(f"Errors ({len(errors)}):", file=sys.stderr)
        for e in errors:
            print(f"  [ERR]  {e}", file=sys.stderr)
        return 1
    print("PASS: skills tree validation succeeded.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
