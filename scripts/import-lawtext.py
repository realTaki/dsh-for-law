#!/usr/bin/env python3
"""Build the bundled Chinese legal-text seed from a pinned lawtext/laws commit."""

import argparse
from collections import Counter
from contextlib import ExitStack
from datetime import date
import gzip
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import subprocess
import tarfile
import tempfile


UPSTREAM = "https://github.com/lawtext/laws.git"
COMMIT = "d6732e7bb6dc50f4b05130b9e7b4a699dd2964e3"
TREE = "5fadf750442e78a65ad5898d3ffe16f7e1870265"
OUTPUT_DIR = Path(__file__).resolve().parents[1] / "corpus"
CATEGORY_COUNTS = {"司法解释": 896, "宪法": 7, "法律": 738, "监察法规": 3, "行政法规": 873}
STATUS_COUNTS = {"有效": 1532, "已修改": 424, "已废止": 278, "未知": 272, "尚未生效": 11}
HISTORICAL = {"已修改", "已废止"}
HISTORICAL_TITLE = re.compile(r"[（(](?:失效|已废止|废止|修订前|修改前|旧版)[）)]$")
ORIGINAL_CONSTITUTION = "2c909fdd678bf17901678bf59eb80037"  # 1982 text, not the 2018 consolidation.
BODY_IMAGE = re.compile(r"!\[([^\]\n]*)\]\(\.\./images/([0-9a-f]{32})/([a-zA-Z0-9_.-]+)\)")
TABLE_RULE = re.compile(r"[ \t]*\|?(?:[ \t]*:?-{2,}:?[ \t]*\|)+[ \t]*(?::?-{2,}:?[ \t]*)?\Z")
TWO_LINES = '<span class="two-lines"><span>外币</span><span>外币票据</span></span>'


def git(repo, *args):
    return subprocess.run(
        ["git", "--no-replace-objects", "-C", str(repo), *args],
        stdout=subprocess.PIPE,
        check=True,
    ).stdout


def source_files(repo):
    # Read only Git objects. Worktree contents and checkout filters cannot affect the seed.
    actual_commit = git(repo, "rev-parse", "--verify", f"{COMMIT}^{{commit}}").decode().strip()
    actual_tree = git(repo, "rev-parse", "--verify", f"{COMMIT}^{{tree}}").decode().strip()
    if (actual_commit, actual_tree) != (COMMIT, TREE):
        raise ValueError(f"upstream snapshot does not match {COMMIT} / {TREE}")
    return git(repo, "ls-tree", "-r", "-z", "--name-only", COMMIT, "content").decode().split("\x00")[:-1]


def collect_documents(repo, available):
    sources = set()
    for source in available:
        parts = PurePosixPath(source).parts
        if len(parts) < 3 or parts[1] not in CATEGORY_COUNTS or not source.endswith(".md"):
            continue
        if len(parts) == 3 and parts[2] == "_index.md":
            continue
        if len(parts) != 3 or not re.fullmatch(r"[0-9a-f]{32}\.md", parts[2]):
            raise ValueError(f"unreviewed Markdown in a legal section: {source}")
        sources.add(source)

    # Read archive entries in-place; don't extract the source website to disk.
    with subprocess.Popen(
        ["git", "--no-replace-objects", "-C", str(repo), "archive", "--format=tar", COMMIT, "content"],
        stdout=subprocess.PIPE,
    ) as archive:
        indexed = {}
        with tarfile.open(fileobj=archive.stdout, mode="r|") as stream:
            for entry in stream:
                if entry.name in sources:
                    if not entry.isfile() or entry.name in indexed:
                        raise ValueError(f"unexpected archive entry: {entry.name}")
                    indexed[entry.name] = stream.extractfile(entry).read().decode("utf-8")
        if archive.wait():
            raise ValueError("git archive failed")
    if indexed.keys() != sources:
        raise ValueError("source archive did not contain all tracked legal documents")
    return indexed


def front_matter(raw):
    # Narrow parser for the audited, single-line scalars in this snapshot; no general YAML.
    begin, metadata, body = raw.split("---\n", 2)
    if begin or not metadata or not body.strip():
        raise ValueError("expected a YAML front-matter block and a nonempty body")
    selected = {}
    for name in ("id", "title", "author", "status", "publication_date", "effective_date"):
        matches = re.findall(rf"^{name}: ([^\n]*)$", metadata, re.M)
        if len(matches) != 1:
            raise ValueError(f"expected exactly one scalar for {name}")
        value = matches[0]
        if name.endswith("_date"):
            match = re.fullmatch(r"'(\d{4}-\d{2}-\d{2})?'", value)
            if not match:
                raise ValueError(f"unexpected date scalar {name}: {value!r}")
            value = match[1]
            if value:
                date.fromisoformat(value)
        elif not value.strip() or value.startswith(("'", '"', "|", ">", "&", "*", "[", "{")):
            raise ValueError(f"unexpected scalar {name}: {value!r}")
        selected[name] = value
    official_url = f"https://flk.npc.gov.cn/detail?id={selected['id']}"
    if not metadata.endswith(f"urls:\n  - {official_url}\n"):
        raise ValueError("expected the matching upstream official database record URL")
    return selected, official_url, body


def legal_text(body, source, repo_paths):
    path = PurePosixPath(source)
    attachments = []

    def attachment(match):
        alt, document_id, filename = match.groups()
        if document_id != path.stem or filename in {".", ".."}:
            raise ValueError(f"unexpected image reference: {match[0]}")
        target = (path.parent / "images" / document_id / filename).as_posix()
        index = len(attachments) + 1
        attachments.append({"index": index, "sourcePath": target, "alt": alt, "availableUpstream": target in repo_paths})
        return f"〔图件{index}：未收录〕"

    body = BODY_IMAGE.sub(attachment, body)
    # Preserve both labels from this one upstream presentation construct.
    body = body.replace(TWO_LINES, "外币／外币票据")
    if re.search(r"!\[|\{\{|<[a-zA-Z/!]|(?<!\!)\[[^\]\n]+\]\(", body):
        raise ValueError("unreviewed image, link, HTML or Hugo markup in body")
    body = re.sub(r"(?m)^ {0,3}(?:#{1,6}[ \t]+|>[ \t]?)", "", body)
    body = re.sub(r"\*\*([^\n]*?)\*\*", r"\1", body)
    body = body.replace(r"\*", "*")  # Literal asterisks in a controlled-substance annex.
    body = body.replace("[^footnote-0]", "〔注1〕")
    body = re.sub(r"(?m) ↑[ \t]*$", "", body)  # Remove the back-link arrow, not the note.
    lines = []
    for line in body.split("\n"):
        line = line.rstrip(" \t")
        if line == "---":
            line = ""
        elif TABLE_RULE.fullmatch(line):
            continue  # Table rows/cells still use pipes to retain their boundaries.
        lines.append(line)
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip("\n \t")
    if not text:
        raise ValueError("body became empty after extraction")
    return text, attachments


def extract(source, raw, repo_paths):
    category = PurePosixPath(source).parent.name
    try:
        metadata, official_url, body = front_matter(raw)
        if metadata["id"] != PurePosixPath(source).stem or metadata["status"] not in STATUS_COUNTS:
            raise ValueError("unexpected source ID or status")
        text, attachments = legal_text(body, source, repo_paths)
        historical = (
            metadata["status"] in HISTORICAL
            or HISTORICAL_TITLE.search(metadata["title"])
            or metadata["id"] == ORIGINAL_CONSTITUTION
        )
        record = {
            "id": metadata["id"],
            "title": metadata["title"],
            "text": text,
            "sourcePath": source,
            "category": category,
            "issuer": metadata["author"],
            "status": metadata["status"],
            "versionStatus": "historical" if historical else "unverified",
            "officialUrl": official_url,
        }
        for target, field in (("publicationDate", "publication_date"), ("effectiveDate", "effective_date")):
            if metadata[field]:
                record[target] = metadata[field]
        if attachments:
            record["attachments"] = attachments
        return record
    except ValueError as error:
        raise ValueError(f"{source}: {error}") from error


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def write_seed(output_dir, records):
    categories = Counter(record["category"] for record in records)
    statuses = Counter(record["status"] for record in records)
    if categories != CATEGORY_COUNTS or statuses != STATUS_COUNTS:
        raise ValueError(f"unexpected corpus snapshot counts: {categories} / {statuses}")
    if len({record["id"] for record in records}) != len(records):
        raise ValueError("duplicate source IDs")

    attachment_documents = sum(bool(record.get("attachments")) for record in records)
    attachments = [attachment for record in records for attachment in record.get("attachments", ())]
    missing_attachments = sum(not attachment["availableUpstream"] for attachment in attachments)
    if (attachment_documents, len(attachments), missing_attachments) != (26, 41, 10):
        raise ValueError(f"unexpected image counts: {attachment_documents}, {len(attachments)}, {missing_attachments}")

    output_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix=".lawtext-", dir=output_dir) as stage_dir:
        seed = Path(stage_dir) / "laws.jsonl.gz"
        jsonl_hash = hashlib.sha256()
        jsonl_bytes = 0
        with seed.open("wb") as stream, gzip.GzipFile(filename="", fileobj=stream, mode="wb", mtime=0, compresslevel=9) as out:
            for record in records:
                line = (json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
                jsonl_hash.update(line)
                jsonl_bytes += len(line)
                out.write(line)
        manifest = {
            "schemaVersion": 1,
            "upstream": {"repository": UPSTREAM, "commit": COMMIT, "tree": TREE},
            "artifact": {
                "path": seed.name,
                "format": "UTF-8 JSON Lines (gzip)",
                "bytes": seed.stat().st_size,
                "sha256": sha256_file(seed),
                "jsonlBytes": jsonl_bytes,
                "jsonlSha256": jsonl_hash.hexdigest(),
            },
            "records": len(records),
            "countsByCategory": dict(sorted(categories.items())),
            "countsByStatus": dict(sorted(statuses.items())),
            "countsByVersionStatus": dict(sorted(Counter(record["versionStatus"] for record in records).items())),
            "documentsWithUnbundledImages": attachment_documents,
            "unbundledImageReferences": len(attachments),
            "imageReferencesMissingUpstream": missing_attachments,
        }
        summary = Path(stage_dir) / "manifest.json"
        summary.write_bytes((json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
        seed.replace(output_dir / seed.name)
        summary.replace(output_dir / summary.name)
    print(f"Imported {len(records)} documents to {output_dir / seed.name}; SHA-256 {manifest['artifact']['sha256']}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--upstream", type=Path, help="existing Git clone containing the pinned commit (offline)")
    parser.add_argument("--output-dir", type=Path, default=OUTPUT_DIR, help="destination for seed and manifest")
    args = parser.parse_args()
    with ExitStack() as stack:
        repo = args.upstream
        if repo is None:
            repo = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix="lawtext-")))
            git(repo, "init", "-q")
            git(repo, "fetch", "-q", "--depth=1", "--no-tags", UPSTREAM, COMMIT)
        available = set(source_files(repo))
        documents = collect_documents(repo, available)
        write_seed(args.output_dir.resolve(), [extract(path, documents[path], available) for path in sorted(documents)])


if __name__ == "__main__":
    main()
