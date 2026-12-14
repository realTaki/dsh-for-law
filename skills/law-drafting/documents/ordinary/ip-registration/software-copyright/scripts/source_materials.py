#!/usr/bin/env python3
"""Local software copyright draft: inventory -> approved plan -> DOCX -> readback.

Inventory and pagination are adapted from the MIT-licensed dsh-copyright-kit
(see ../UPSTREAM.md). This script does not run or upload any source files.
"""

import argparse
from bisect import bisect_right
from collections import Counter
from hashlib import sha256
import hmac
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys


LANGUAGES = {
    ext: lang
    for lang, extensions in {
        "JavaScript": "js mjs cjs jsx", "TypeScript": "ts tsx mts cts",
        "Python": "py pyw", "Java": "java", "Kotlin": "kt kts",
        "C": "c h", "C++": "cc cpp cxx hh hpp hxx", "C#": "cs", "Go": "go",
        "Rust": "rs", "Swift": "swift", "Objective-C": "m mm", "PHP": "php",
        "Ruby": "rb", "Lua": "lua", "Dart": "dart", "Scala": "scala",
        "Shell": "sh bash zsh", "PowerShell": "ps1", "SQL": "sql",
        "HTML": "html htm", "CSS": "css scss sass less", "Vue": "vue",
        "Svelte": "svelte", "Astro": "astro", "Protocol Buffers": "proto",
        "GraphQL": "graphql gql", "R": "r", "Elixir": "ex exs", "Erlang": "erl hrl",
        "Haskell": "hs", "Clojure": "clj cljs", "F#": "fs fsx", "Julia": "jl",
        "Perl": "pl pm", "Zig": "zig", "Solidity": "sol", "Visual Basic": "vb",
        "D": "d", "Assembly": "asm s", "GDScript": "gd",
        "Racket": "rkt", "OCaml": "ml mli", "Groovy": "groovy", "Tcl": "tcl",
        "Raku": "raku", "Pascal": "pas", "Fortran": "f f90 f95", "COBOL": "cob",
    }.items()
    for ext in extensions.split()
}
EXCLUDED_DIRS = set('''node_modules venv env dist build out target coverage vendor
    bower_components pods deriveddata __pycache__ tmp temp logs third_party
    third-party thirdparty dependencies deps generated'''.split())
GENERATED = ('.min.js', '.min.css', '.bundle.js', '.gen.ts', '.generated.ts',
             '_pb2.py', '.pb.go', '.g.dart', '.designer.cs')
SENSITIVE = re.compile(r'(^|[._-])(secret[s]?|credential[s]?|token[s]?|id_rsa|id_ed25519|private[_-]?key)([._-]|$)', re.I)
PRIVATE_KEY = re.compile(r'-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----')
INVALID_XML = re.compile(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]')
PHYSICAL_NEWLINE = re.compile(r'\r\n|\r|\n')
DIGEST = re.compile(r'[0-9a-f]{64}\Z')
MAX_FILE_BYTES = 1024 * 1024
MAX_SOURCE_BYTES = 32 * MAX_FILE_BYTES
MAX_PLAN_BYTES = 8 * MAX_FILE_BYTES
MAX_ENTRIES = 10_000
MAX_PAGES = 200
MAX_DEPTH = 32


def path_parts(value, allow_root=False):
    if allow_root and value == '.':
        return ()
    if not isinstance(value, str) or '\\' in value or ':' in value or not value.isprintable():
        raise ValueError('路径须为根目录内的相对路径，使用 / 分隔')
    parts = tuple(value.split('/'))
    if len(parts) > MAX_DEPTH or any(part in {'', '.', '..'} for part in parts):
        raise ValueError('路径不能包含空段、. 或 ..，也不能超过目录深度限制')
    return parts


def text_field(value):
    if (not isinstance(value, str) or not value.strip() or len(value) > 200
            or INVALID_XML.search(value) or any(char in value for char in '\r\n\t\u0085\u2028\u2029')):
        raise ValueError('软件名称、版本和版本依据必须是单行非空文字（最多 200 字符）')
    return value.strip()


def linked(info):
    return stat.S_ISLNK(info.st_mode) or bool(
        getattr(info, 'st_file_attributes', 0) & getattr(stat, 'FILE_ATTRIBUTE_REPARSE_POINT', 0)
    )


def blocked_parts(parts, is_dir):
    if any(part.startswith('.') for part in parts):
        return 'hidden'
    directories = parts if is_dir else parts[:-1]
    if any(part.lower() in EXCLUDED_DIRS for part in directories):
        return 'dependency-or-generated'
    if any(SENSITIVE.search(part) for part in parts):
        return 'sensitive-name'
    if not is_dir:
        name = parts[-1].lower()
        if name.endswith(GENERATED):
            return 'likely-generated'
        if PurePosixPath(name).suffix[1:] not in LANGUAGES:
            return 'unsupported-extension'
    return None


def inspect_path(root, parts):
    """Check each component, including links/junctions in explicitly named paths."""
    current = root
    info = current.lstat()
    if linked(info) or not stat.S_ISDIR(info.st_mode):
        return current, info, 'symlink' if linked(info) else 'not-regular'
    for index, part in enumerate(parts):
        current = current / part
        info = current.lstat()
        if linked(info):
            return current, info, 'symlink'
        if index < len(parts) - 1 and not stat.S_ISDIR(info.st_mode):
            return current, info, 'not-regular'
    return current, info, None


def fingerprint(info):
    # On Windows st_ctime is the creation time, and lstat() may report a stale
    # copy of it from the directory entry: on windows-latest about one freshly
    # written file in ten differed from fstat() by ~2 ms. It does not signal a
    # change; device, file ID, size and modification time do, and they agree.
    # Keep the POSIX metadata-change timestamp in the non-Windows check.
    if os.name == 'nt':
        return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns
    return info.st_dev, info.st_ino, info.st_size, info.st_mtime_ns, info.st_ctime_ns


def open_regular(root, parts, path):
    # On POSIX, pin each directory by descriptor so a swapped ancestor cannot
    # redirect a read. On other platforms use the surrounding lstat checks.
    flags = os.O_RDONLY | getattr(os, 'O_BINARY', 0) | getattr(os, 'O_NONBLOCK', 0) | getattr(os, 'O_NOFOLLOW', 0)
    if os.open not in os.supports_dir_fd or not hasattr(os, 'O_NOFOLLOW'):
        return os.open(path, flags)
    directory_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    descriptor = os.open(root.anchor, directory_flags)
    try:
        for name in (*root.parts[1:], *parts[:-1]):
            child = os.open(name, directory_flags, dir_fd=descriptor)
            os.close(descriptor)
            descriptor = child
        return os.open(parts[-1], flags, dir_fd=descriptor)
    finally:
        os.close(descriptor)


def read_source(root, parts):
    path, before, reason = inspect_path(root, parts)
    if reason:
        return None, None, reason
    if not stat.S_ISREG(before.st_mode):
        return None, None, 'not-regular'
    if before.st_size > MAX_FILE_BYTES:
        return None, None, 'file-too-large'
    with os.fdopen(open_regular(root, parts, path), 'rb') as stream:
        start = os.fstat(stream.fileno())
        if not stat.S_ISREG(start.st_mode) or fingerprint(before) != fingerprint(start):
            raise ValueError('清点或读回期间源文件发生变化')
        data = stream.read(MAX_FILE_BYTES + 1)
        after = os.fstat(stream.fileno())
    _, current, reason = inspect_path(root, parts)
    if reason or fingerprint(start) != fingerprint(after) or fingerprint(after) != fingerprint(current):
        raise ValueError('清点或读回期间源文件发生变化')
    if len(data) > MAX_FILE_BYTES:
        return None, None, 'file-too-large'
    try:
        text = data.decode('utf-8-sig')
    except UnicodeDecodeError:
        return None, None, 'invalid-text'
    if INVALID_XML.search(text):
        return None, None, 'invalid-text'
    if PRIVATE_KEY.search(text):
        return None, None, 'sensitive-content'
    if not text:
        return None, None, 'empty'
    rows = PHYSICAL_NEWLINE.split(text)
    if rows[-1] == '':
        rows.pop()
    if max(map(len, rows)) > 5000:
        return None, None, 'likely-generated'
    return data, rows, None


def inventory(root, includes, excludes):
    blocked = [path_parts(value) for value in excludes]
    files, skipped, visited = [], [], set()
    used = 0
    pending = list(reversed([path_parts(value, allow_root=True) for value in includes]))
    while pending:
        parts = pending.pop()
        if parts in visited:
            continue
        visited.add(parts)
        if len(visited) > MAX_ENTRIES:
            raise ValueError('清点项目过多，请缩小收录范围')
        relative = '/'.join(parts) or '.'
        if any(parts[:len(prefix)] == prefix for prefix in blocked):
            skipped.append({'path': relative, 'reason': 'excluded'})
            continue
        try:
            path_parts(relative, allow_root=True)
        except ValueError:
            skipped.append({'path': relative, 'reason': 'unsupported-path'})
            continue
        path, info, reason = inspect_path(root, parts)
        is_dir = stat.S_ISDIR(info.st_mode)
        if not reason and parts:
            reason = blocked_parts(parts, is_dir)
        if not reason and is_dir:
            if len(parts) >= MAX_DEPTH:
                skipped.append({'path': relative, 'reason': 'depth-limit'})
                continue
            with os.scandir(path) as children:
                # Bound even a single huge directory before sorting or reading files.
                names = []
                for entry in children:
                    names.append(entry.name)
                    if len(names) + len(pending) > MAX_ENTRIES:
                        raise ValueError('清点项目过多，请缩小收录范围')
            pending.extend(parts + (name,) for name in sorted(names, reverse=True))
            continue
        if not reason:
            data, lines, reason = read_source(root, parts)
        if reason:
            skipped.append({'path': relative, 'reason': reason})
            continue
        used += len(data)
        if used > MAX_SOURCE_BYTES:
            raise ValueError('选定源文件合计超过 32 MiB，请缩小收录范围')
        files.append({'path': relative, 'lines': len(lines), 'bytes': len(data),
                      'language': LANGUAGES[path.suffix.lower()[1:]], 'sha256': sha256(data).hexdigest()})
    return files, skipped


def page_map(files, lines_per_page, first, last):
    if type(lines_per_page) is not int or not 1 <= lines_per_page <= 50:
        raise ValueError('每计划页行数必须是 1–50 的整数')
    if ((first is None) != (last is None)
            or (first is not None and (type(first) is not int or type(last) is not int
                                      or min(first, last) < 1 or first + last > MAX_PAGES))):
        raise ValueError('前后页数必须成对提供，均大于 0，总计不超过 200')
    starts, total = [], 0
    for file in files:
        starts.append(total)
        total += file['lines']
    if not total:
        raise ValueError('没有可收录的源程序；请明确文件范围并检查排除项')
    length = lines_per_page
    if first is not None and total > (first + last) * length:
        windows = [(0, first * length), (total - last * length, total)]
    else:
        windows = [(0, total)]
    pages = []
    for begin, end in windows:
        for offset in range(begin, end, length):
            if len(pages) >= MAX_PAGES:
                raise ValueError('预计超过 200 页，请核对适用交存方式后明确前后节选页数或缩小范围')
            page_end = min(offset + length, end)
            segments = []
            index = bisect_right(starts, offset) - 1
            while offset < page_end:
                file = files[index]
                stop = min(starts[index] + file['lines'], page_end)
                segments.append({'path': file['path'], 'firstLine': offset - starts[index] + 1,
                                 'lastLine': stop - starts[index]})
                offset = stop
                index += 1
            pages.append(segments)
    return pages


def save_new(path, content, suffix):
    if path.suffix.lower() != suffix:
        raise ValueError(f'输出文件扩展名必须是 {suffix}')
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | getattr(os, 'O_BINARY', 0), 0o600), 'wb') as stream:
        stream.write(content)


def plan(args):
    root = args.root.resolve(strict=True)
    if not root.is_dir():
        raise ValueError('授权源目录不存在或不是目录')
    name, version, revision = map(text_field, (args.software_name, args.version, args.revision))
    files, skipped = inventory(root, args.include, args.exclude)
    pages = page_map(files, args.lines_per_page, args.first_pages, args.last_pages)
    totals = Counter()
    for file in files:
        totals[file['language']] += file['lines']
    selected = sum(s['lastLine'] - s['firstLine'] + 1 for page in pages for s in page)
    fields = {'inventoryLines': sum(totals.values()), 'selectedLines': selected, 'plannedPages': len(pages)}
    manifest = {'schema': 1, 'root': str(root), 'softwareName': name, 'version': version,
                'revision': revision, 'rules': {'linesPerPage': args.lines_per_page,
                                               'firstPages': args.first_pages, 'lastPages': args.last_pages},
                'files': files, 'pages': pages, 'skipped': skipped, 'languageLines': dict(totals), **fields}
    # Digest the exact on-disk bytes. The plan contains no source excerpts.
    content = (json.dumps(manifest, ensure_ascii=True, indent=2, sort_keys=True) + '\n').encode('utf-8')
    if len(content) > MAX_PLAN_BYTES:
        raise ValueError('计划文件过大，请缩小范围')
    save_new(args.output, content, '.json')
    return {'plan': str(args.output.absolute()), 'approvalSha256': sha256(content).hexdigest(),
            'skipped': len(skipped), **fields}


def locked_pages(plan_path, digest):
    with plan_path.open('rb') as stream:
        content = stream.read(MAX_PLAN_BYTES + 1)
    if len(content) > MAX_PLAN_BYTES or not DIGEST.fullmatch(digest) or not hmac.compare_digest(sha256(content).hexdigest(), digest):
        raise ValueError('确认摘要与计划不符；请核对最新计划并重新确认')
    manifest = json.loads(content)
    if manifest.get('schema') != 1:
        raise ValueError('不支持的计划版本')
    name, version = map(text_field, (manifest['softwareName'], manifest['version']))
    root = Path(manifest['root'])
    if not root.is_absolute() or root.resolve(strict=True) != root:
        raise ValueError('锁定的源目录已变化或不是实际路径')
    files = manifest['files']
    rules = manifest['rules']
    if not isinstance(files, list) or not 1 <= len(files) <= MAX_ENTRIES:
        raise ValueError('计划文件清单无效')
    used, seen = 0, set()
    selected_paths = {s['path'] for p in manifest['pages'] for s in p}
    lines_by_path = {}
    for file in files:
        relative = file['path']
        parts = path_parts(relative)
        if relative in seen or blocked_parts(parts, False):
            raise ValueError('锁定清单含重复或禁收路径')
        seen.add(relative)
        try:
            data, lines, reason = read_source(root, parts)
        except (OSError, ValueError):
            raise ValueError(f'锁定源文件不可读或已变化：{relative}') from None
        if (reason or len(data) != file['bytes'] or len(lines) != file['lines']
                or sha256(data).hexdigest() != file['sha256']):
            raise ValueError(f'锁定源文件已变化或不能再收录：{relative}；请重新清点并确认')
        used += len(data)
        if used > MAX_SOURCE_BYTES:
            raise ValueError('锁定源文件合计超过 32 MiB')
        if relative in selected_paths:
            lines_by_path[relative] = lines
    mapping = page_map(files, rules['linesPerPage'], rules['firstPages'], rules['lastPages'])
    if mapping != manifest['pages']:
        raise ValueError('计划中的分页与锁定的行数、选页规则不一致')
    pages = [[line for segment in page
              for line in lines_by_path[segment['path']][segment['firstLine'] - 1:segment['lastLine']]]
             for page in mapping]
    return name, version, pages


def parser_for_cli():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='mode', required=True)
    inventory_parser = commands.add_parser('plan', help='只清点与预排，不输出源码正文')
    inventory_parser.add_argument('--root', required=True, type=Path)
    inventory_parser.add_argument('--include', required=True, action='append')
    inventory_parser.add_argument('--exclude', default=[], action='append')
    inventory_parser.add_argument('--software-name', required=True)
    inventory_parser.add_argument('--version', required=True)
    inventory_parser.add_argument('--revision', required=True, help='用户确认的提交或快照标签；脚本不调用 Git')
    inventory_parser.add_argument('--lines-per-page', required=True, type=int)
    inventory_parser.add_argument('--first-pages', type=int)
    inventory_parser.add_argument('--last-pages', type=int)
    inventory_parser.add_argument('--output', required=True, type=Path)
    for mode, location in (('generate', '--output'), ('verify', '--document')):
        stage = commands.add_parser(mode)
        stage.add_argument('--plan', required=True, type=Path)
        stage.add_argument('--approved-sha256', required=True)
        stage.add_argument(location, required=True, type=Path)
    return parser


def main():
    args = parser_for_cli().parse_args()
    try:
        if args.mode == 'plan':
            report = plan(args)
        else:
            from source_docx import build_docx, verify_docx

            name, version, pages = locked_pages(args.plan, args.approved_sha256)
            if args.mode == 'generate':
                content = build_docx(name, version, pages)
                report = verify_docx(content, name, version, pages)
                save_new(args.output, content, '.docx')
                path = args.output
            else:
                path = args.document
                report = verify_docx(path.read_bytes(), name, version, pages)
            report['document'] = str(path.absolute())
        print(json.dumps(report, ensure_ascii=True))
        return 0
    except ModuleNotFoundError as error:
        print(f'软著材料处理失败：缺少 Python 模块 {error.name}；请使用带 python-docx 的 Python', file=sys.stderr)
    except (OSError, ValueError) as error:
        print(f'软著材料处理失败：{error}', file=sys.stderr)
    except (KeyError, TypeError, AttributeError):
        print('软著材料处理失败：计划或文档结构无效', file=sys.stderr)
    return 1


if __name__ == '__main__':
    sys.exit(main())
