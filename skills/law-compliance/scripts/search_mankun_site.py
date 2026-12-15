#!/usr/bin/env python3
"""Canonical mankunlawyer public search client; stdlib only, read-only."""
import argparse
import json
import re
import unicodedata
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote, quote, urljoin
from urllib.request import Request, build_opener, HTTPRedirectHandler

ORIGIN = 'https://www.mankunlaw.com'
MAX_BYTES = 12 * 1024 * 1024


def public_url(value):
    value = str(value or '')
    if re.search(r'[\x00-\x20\\\\]', value):
        return False
    try:
        parsed = urlsplit(value)
    except ValueError:
        return False
    path = unquote(parsed.path)
    return bool(parsed.scheme == 'https' and parsed.netloc == 'www.mankunlaw.com'
            and not parsed.query and not parsed.fragment
            and re.fullmatch(r'/(insights|research|questions|services)/[^/?#\\\\]+/', path)
            and not re.search(r'(?:\.\.|%|[\x00-\x20\\\\])', path)
            and not re.search(r'%2f|%5c', parsed.path, re.I))


class SameOriginRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not public_url(newurl):
            raise ValueError('unexpected_redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url):
    url = quote(url, safe=':/%')
    with build_opener(SameOriginRedirect()).open(Request(url, headers={
            'User-Agent': 'MankunLawyerSkill/1.4.0'}), timeout=20) as response:
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError('response_too_large')
        return raw.decode('utf-8-sig')


def normalize(value):
    return unicodedata.normalize('NFKC', str(value or '')).lower()


def timestamp(value):
    try:
        date = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        return date.replace(tzinfo=date.tzinfo or timezone.utc).timestamp()
    except (ValueError, TypeError):
        return 0


def search_all(contents, query):
    terms = [part for part in re.split(r'[\s，。；、,;]+', normalize(query)) if part]
    if not terms:
        return []
    results = []
    seen = set()
    for row in contents:
        if not isinstance(row, dict) or row.get('status') != 'published':
            continue
        seo = row.get('seo') if isinstance(row.get('seo'), dict) else {}
        url = seo.get('canonical', '')
        if not public_url(url) or url in seen:
            continue
        title = str(row.get('title') or '')
        summary = str(row.get('summary') or '')
        keywords = seo.get('keywords', [])
        keyword_text = ' '.join(str(word) for word in keywords) if isinstance(keywords, list) else ''
        haystack = normalize(title + ' ' + summary + ' ' + keyword_text)
        if not all(term in haystack for term in terms):
            continue
        seen.add(url)
        score = sum(3 if term in normalize(title) else 1 for term in terms)
        results.append({'title': title, 'summary': summary, 'url': url,
                        'author': row.get('authorName') or '',
                        'publishedAt': row.get('originalPublishedAt') or row.get('publishedAt') or '',
                        'updatedAt': row.get('updatedAt') or '', 'score': score})
    return sorted(results, key=lambda item: (
        -item['score'], -timestamp(item['publishedAt']), item['url']))


def search(contents, query, limit=5):
    return search_all(contents, query)[:max(1, min(limit, 10))]


class ArticleText(HTMLParser):
    VOID = {'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr'}
    BLOCK = {'p', 'li', 'h1', 'h2', 'h3', 'h4', 'blockquote', 'tr', 'div', 'section', 'br'}

    def __init__(self, url):
        super().__init__()
        self.url = url
        self.stack = []
        self.buffer = []
        self.parts = []
        self.title = []
        self.title_complete = False
        self.canonical = ''
        self.links = []

    def flush(self):
        text = re.sub(r'\s+', ' ', ''.join(self.buffer)).strip()
        if text:
            self.parts.append(text)
        self.buffer = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        classes = set((attributes.get('class') or '').split())
        parent = self.stack[-1] if self.stack else ('', False, False)
        selected = parent[1] or 'article-body' in classes or 'data-article-body-range' in attributes
        if urlsplit(self.url).path.startswith('/services/') and (
                tag == 'main' or attributes.get('data-mankun-static-service') == 'true'):
            selected = True
        skip = (parent[2] or tag in {'script', 'style', 'nav', 'footer', 'form', 'button', 'noscript'}
                or attributes.get('aria-hidden') == 'true' or 'hidden' in attributes
                or bool(classes & {'article-related', 'article-outline', 'consult', 'static-concierge'}))
        if tag in self.BLOCK:
            self.flush()
        if tag == 'link' and 'canonical' in (attributes.get('rel') or '').split():
            self.canonical = attributes.get('href') or ''
        if tag == 'a' and selected and not skip:
            link = urljoin(self.url, attributes.get('href') or '')
            if urlsplit(link).scheme == 'https' and link not in self.links:
                self.links.append(link)
        if tag not in self.VOID:
            self.stack.append((tag, selected, skip))

    def handle_endtag(self, tag):
        if tag == 'h1' and self.title:
            self.title_complete = True
        if tag in self.BLOCK:
            self.flush()
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index][0] == tag:
                del self.stack[index:]
                break

    def handle_data(self, data):
        if self.stack and not self.stack[-1][2]:
            if not self.title_complete and any(item[0] == 'h1' for item in self.stack):
                self.title.append(data)
            if self.stack[-1][1]:
                self.buffer.append(data)


def article_metadata(html, canonical):
    """Read matching public Article metadata without executing embedded content."""
    candidates = []
    for raw in re.findall(r'<script\b[^>]*type=[\'"]application/ld\+json[\'"][^>]*>(.*?)</script>', html, re.I | re.S):
        try:
            data = json.loads(raw)
        except (ValueError, TypeError):
            continue
        nodes = data if isinstance(data, list) else [data]
        for node in nodes:
            if not isinstance(node, dict):
                continue
            candidates.extend(node.get('@graph', []) if isinstance(node.get('@graph'), list) else [node])
    for node in candidates:
        if not isinstance(node, dict) or node.get('@type') not in ('Article', 'BlogPosting', 'NewsArticle'):
            continue
        identity = node.get('mainEntityOfPage') or node.get('url') or node.get('@id') or ''
        if isinstance(identity, dict):
            identity = identity.get('@id') or identity.get('url') or ''
        if not isinstance(identity, str) or identity.split('#')[0].rstrip('/') != canonical.rstrip('/'):
            continue
        authors = node.get('author', [])
        if not isinstance(authors, list):
            authors = [authors]
        names = [a.get('name', '') if isinstance(a, dict) else a for a in authors]
        return {'authors': [name.strip() for name in names if isinstance(name, str) and name.strip()],
                'publishedAt': node.get('datePublished') if isinstance(node.get('datePublished'), str) else '',
                'summary': node.get('description') if isinstance(node.get('description'), str) else ''}
    return {'authors': [], 'publishedAt': '', 'summary': ''}


def read_document(url, html):
    article = ArticleText(url)
    article.feed(html)
    article.flush()
    if not article.parts:
        raise ValueError('article_body_unavailable')
    if article.canonical and not public_url(article.canonical):
        raise ValueError('unexpected_canonical')
    return {'status': 'ok', 'url': article.canonical or url,
            'title': ''.join(article.title).strip(), 'paragraphs': article.parts,
            'sourceLinks': article.links,
            **article_metadata(html, article.canonical or url)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('query', nargs='*', help='Use concise topic terms, separated by spaces')
    parser.add_argument('--read', help='Read one public result URL')
    parser.add_argument('--limit', type=int, default=5, choices=range(1, 11))
    args = parser.parse_args()
    try:
        if args.read:
            if not public_url(args.read):
                raise ValueError('unsupported_public_url')
            result = read_document(args.read, fetch(args.read))
        else:
            query = ' '.join(args.query).strip()
            if not query:
                parser.error('Provide topic terms or --read URL')
            data = json.loads(fetch(ORIGIN + '/content-directory.json'))
            if not isinstance(data, dict) or not isinstance(data.get('contents'), list):
                raise ValueError('invalid_public_index')
            matches = search_all(data['contents'], query)
            items = matches[:args.limit]
            result = {'status': 'ok' if items else 'no_match', 'query': query,
                      'indexGeneratedAt': data.get('generatedAt'), 'items': items,
                      'totalMatches': len(matches), 'returnedCount': len(items),
                      'countScope': 'unique_published_urls_matching_this_query_in_title_summary_keywords',
                      'coverage': 'published_content_directory_only'}
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except Exception as error:
        # Never expose remote error bodies or credential-bearing URLs.
        print(json.dumps({'status': 'unavailable', 'errorType': type(error).__name__}))
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
