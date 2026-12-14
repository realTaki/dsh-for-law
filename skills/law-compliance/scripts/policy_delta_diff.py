#!/usr/bin/env python3
"""Zero-dependency deterministic clause-level policy/regulation diff & threshold delta scanner.

Splits old and new policy/regulation texts by statutory or Markdown headings
(第X条 / 一、 / ## / 1.1), matches clauses, detects Added / Removed / Modified items,
and highlights numeric / deadline / obligation-modality shifts (e.g. 日/月/年/%/万元/应当/不得).

Usage:
    python3 policy_delta_diff.py --old old.md --new new.md [--output diff.md] [--json]
"""
from __future__ import annotations

import argparse
import difflib
import json
import re
import sys
from pathlib import Path

HEADING_RE = re.compile(
    r"^(?:"
    r"(#{1,4}\s+.+)"
    r"|(第[一二三四五六七八九十百千万0-9]+条[　\s]*.*)"
    r"|([一二三四五六七八九十]+、.+)"
    r"|(\d+(?:\.\d+)*[\.、]\s*\S.+)"
    r")$"
)

THRESHOLD_RE = re.compile(
    r"(?:\d+(?:\.\d+)?\s*(?:个?工作日|日|天|周|个?月|年|小时|%|％|倍|万元|元|人|次))"
    r"|(?:应当|必须|不得|严禁|禁止|可以|有权|免予|豁免)"
)


def parse_clauses(text: str) -> list[tuple[str, str]]:
    clauses: list[tuple[str, list[str]]] = []
    current_key = "导言/总则"
    current_lines: list[str] = []

    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if HEADING_RE.match(line):
            if current_lines:
                clauses.append((current_key, current_lines))
            # Normalize key (article number or heading title)
            m_art = re.match(r"^(第[一二三四五六七八九十百千万0-9]+条)", line)
            current_key = m_art.group(1) if m_art else re.sub(r"^#+\s*", "", line)[:48]
            current_lines = [line]
        else:
            current_lines.append(line)

    if current_lines:
        clauses.append((current_key, current_lines))

    # Deduplicate keys preserving order
    seen: dict[str, int] = {}
    out: list[tuple[str, str]] = []
    for k, lines in clauses:
        cnt = seen.get(k, 0) + 1
        seen[k] = cnt
        uniq_k = k if cnt == 1 else f"{k}#{cnt}"
        out.append((uniq_k, "\n".join(lines)))
    return out


def extract_thresholds(text: str) -> list[str]:
    return sorted(set(THRESHOLD_RE.findall(text)))


def compute_diff(old_text: str, new_text: str) -> dict:
    old_clauses = parse_clauses(old_text)
    new_clauses = parse_clauses(new_text)
    old_map = dict(old_clauses)
    new_map = dict(new_clauses)

    added, removed, modified, unchanged = [], [], [], []

    for k, old_body in old_clauses:
        if k not in new_map:
            removed.append({"clause": k, "old_text": old_body})
        else:
            new_body = new_map[k]
            if old_body == new_body:
                unchanged.append(k)
            else:
                ratio = round(difflib.SequenceMatcher(None, old_body, new_body).ratio(), 3)
                old_th = set(extract_thresholds(old_body))
                new_th = set(extract_thresholds(new_body))
                modified.append({
                    "clause": k,
                    "similarity": ratio,
                    "threshold_removed": sorted(old_th - new_th),
                    "threshold_added": sorted(new_th - old_th),
                    "old_text": old_body,
                    "new_text": new_body,
                })

    for k, new_body in new_clauses:
        if k not in old_map:
            added.append({"clause": k, "new_text": new_body})

    return {
        "summary": {
            "old_clauses": len(old_clauses),
            "new_clauses": len(new_clauses),
            "added": len(added),
            "removed": len(removed),
            "modified": len(modified),
            "unchanged": len(unchanged),
        },
        "added": added,
        "removed": removed,
        "modified": modified,
    }


def render_markdown(diff: dict, old_name: str, new_name: str) -> str:
    s = diff["summary"]
    lines = [
        "# 新旧制度/政策逐条差异比对底稿",
        "",
        f"- **旧版文件**：`{old_name}`（{s['old_clauses']} 条/节）",
        f"- **新版文件**：`{new_name}`（{s['new_clauses']} 条/节）",
        f"- **变更统计**：新增 **{s['added']}**｜删除 **{s['removed']}**｜修订 **{s['modified']}**｜未变 **{s['unchanged']}**",
        "",
        "## 一、修订条款与关键阈值变化",
        "",
        "| 条款/章节 | 相似度 | 数值/义务词变化（旧 → 新） | 变更摘要（待人工补充业务与SOP影响） |",
        "| --- | ---: | --- | --- |",
    ]
    if diff["modified"]:
        for item in diff["modified"]:
            rem = "、".join(item["threshold_removed"]) or "无"
            add = "、".join(item["threshold_added"]) or "无"
            th_str = f"{rem} → {add}"
            old_snip = item["old_text"].replace("\n", " ")[:60].replace("|", "｜")
            new_snip = item["new_text"].replace("\n", " ")[:60].replace("|", "｜")
            lines.append(f"| {item['clause']} | {item['similarity']} | {th_str} | 旧：{old_snip}… / 新：{new_snip}… |")
    else:
        lines.append("| 无 | - | - | 未检测到同名条款修订 |")

    lines.extend(["", "## 二、新增条款", ""])
    if diff["added"]:
        for item in diff["added"]:
            snip = item["new_text"].replace("\n", " ")[:120]
            lines.append(f"- **{item['clause']}**：{snip}")
    else:
        lines.append("- 无新增条款。")

    lines.extend(["", "## 三、删除或重命名条款", ""])
    if diff["removed"]:
        for item in diff["removed"]:
            snip = item["old_text"].replace("\n", " ")[:120]
            lines.append(f"- **{item['clause']}**：{snip}")
    else:
        lines.append("- 无删除条款。")

    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Deterministic Policy/Regulation Clause Diff Tool")
    parser.add_argument("--old", required=True, help="Old policy/regulation text or Markdown file")
    parser.add_argument("--new", required=True, help="New policy/regulation text or Markdown file")
    parser.add_argument("--output", help="Optional output file path")
    parser.add_argument("--json", action="store_true", help="Output JSON")
    args = parser.parse_args()

    old_p, new_p = Path(args.old), Path(args.new)
    diff = compute_diff(
        old_p.read_text(encoding="utf-8", errors="replace"),
        new_p.read_text(encoding="utf-8", errors="replace"),
    )
    rendered = json.dumps(diff, ensure_ascii=False, indent=2) if args.json else render_markdown(diff, old_p.name, new_p.name)
    if args.output:
        Path(args.output).write_text(rendered, encoding="utf-8")
        print(f"Wrote diff report to {args.output}")
    else:
        print(rendered)
    return 0


if __name__ == "__main__":
    sys.exit(main())
