# Bundled Chinese legal texts: provenance and limits

## Source and rights

The seed extracts Chinese legal texts from [`lawtext/laws`](https://github.com/lawtext/laws/tree/d6732e7bb6dc50f4b05130b9e7b4a699dd2964e3) at commit `d6732e7bb6dc50f4b05130b9e7b4a699dd2964e3` (tree `5fadf750442e78a65ad5898d3ffe16f7e1870265`, commit dated 2026-12-05). The [upstream README](https://github.com/lawtext/laws/blob/d6732e7bb6dc50f4b05130b9e7b4a699dd2964e3/README.md) credits the [National Database of Laws and Regulations (国家法律法规数据库)](https://flk.npc.gov.cn/search) and describes converting its DOCX files to Markdown with `markitdown` and applying formatting. Credit goes to both the official database and the `lawtext/laws` maintainers. This is a downstream text extraction, not an official publication or an endorsement by either source.

The pinned tree contains no standalone LICENSE/COPYING file, and its README does not grant a repository-wide redistribution license. This distribution is limited to official legal text and factual source metadata on the basis of [PRC Copyright Law, Article 5(1)](https://flk.npc.gov.cn/detail?id=ff808081752b7d430175e4766bab1557), which excludes laws, regulations, state-organ resolutions, decisions, orders and other legislative, administrative or judicial documents, and their official translations, from the application of that law. This is not a claim that the website, its code, its compilation or any editorial contributions are licensed for redistribution. No upstream theme, artwork, search interface, comments, editorial pages, DOCX files or website build files are bundled.

## Scope and omissions

- One record per upstream database-ID Markdown file in the five official-document categories `司法解释`, `宪法`, `法律`, `监察法规`, and `行政法规`. This includes decisions, amendments, notices, interpretations, and historical texts in those categories. Equal titles or overlapping texts are not deduplicated. This snapshot is not exhaustive, notably not for local law.
- The separate website sections `content/en/` (four translations outside this Chinese corpus) and `content/appendix/` (17 mixed supplemental pages, excluding the section index) are outside this import. The latter is not all editorial: it also includes items such as court conference minutes, a determination of criminal offense names and a controlled substances catalogue. These remain discoverable at the [pinned appendix](https://github.com/lawtext/laws/tree/d6732e7bb6dc50f4b05130b9e7b4a699dd2964e3/content/appendix); they were not screened for individual addition to this corpus. This exclusion does **not** remove textual annexes within the five imported categories.
- The importer keeps body text, including titles as printed in the body, recitals, amendment histories, tables (pipe-delimited cells), footnote wording and textual annexes, while removing the front-matter block, layout markup and footnote back-link arrows. One formatted two-row alternative is rendered `外币／外币票据` to preserve both labels. Upstream conversion defects, transcription artifacts, or missing material may remain; the importer does not silently try to reconstruct the original DOCX.
- The corpus is text-only. The source contains 41 image references across 26 records; these may be legally material diagrams, forms, signatures, or tables. None of the images is embedded or OCR-transcribed. Each reference leaves a `〔图件N：未收录〕` marker in the text and a numbered entry in `attachments`. For 10 references even the pinned upstream tree lacks the expected image. Check the official document for material absent from this seed (including where upstream links are broken).

## File and record contract

[`laws.jsonl.gz`](laws.jsonl.gz) contains UTF-8 JSON Lines, sorted by `sourcePath`, with one JSON object per line; [`manifest.json`](manifest.json) records the pinned source, totals, format and SHA-256 digests of both compressed and decompressed bytes.

| Field | Meaning |
| --- | --- |
| `id` | Stable upstream database ID (32 lowercase hexadecimal characters) |
| `title`, `text` | Upstream title and extracted document body |
| `sourcePath` | Exact repository-relative path at the pinned commit (not a local filename). Official record: `officialUrl`; mirror: `https://github.com/lawtext/laws/blob/<commit>/<sourcePath>` (URL-encode path segments). |
| `category`, `issuer` | One of the five source directory names and the upstream issuing body |
| `status` | Upstream label verbatim: `有效`, `已修改`, `已废止`, `未知` or `尚未生效` |
| `versionStatus` | `historical` for the status labels `已修改` and `已废止`, explicit historical title suffixes such as `（失效）`, and the original 1982 Constitution (as distinct from the 2018 consolidated text); `unverified` otherwise. Neither value is a current legal determination. |
| `publicationDate`, `effectiveDate` | Optional ISO dates reported by upstream; missing dates are omitted |
| `officialUrl` | Upstream link to the official database detail record |
| `attachments` | Optional array of `{index,sourcePath,alt,availableUpstream}` referring to the numbered image marker, expected Git path, upstream alt text (possibly empty), and existence at the pin |

Always verify the authoritative text, amendments, effective dates and present applicability against the official database before citing or relying on a record. For a historical dispute, check the version applicable to the relevant date.

## Reproduce

Use Python 3.9+ and Git. The importer does not need external Python packages, Hugo, a web browser, or the website; it fetches only the specified Git snapshot or reads it from a local clone. Run from the project root:

```sh
python3 scripts/import-lawtext.py
# Or, offline, with an existing Git clone containing the pinned commit:
python3 scripts/import-lawtext.py --upstream /path/to/lawtext/laws
# Use --output-dir /path/to/check to write a comparison copy.
```

The importer verifies both Git object IDs and the expected corpus counts. JSONL is sorted and UTF-8 encoded with LF terminators. Gzip carries no timestamp or filename; for comparison across zlib versions use `artifact.jsonlSha256` as compressed encoding can vary.
