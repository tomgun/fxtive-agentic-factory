#!/usr/bin/env python3
"""Reference implementation of the fxtive-trace working directory identifier.

Standard library only. The rules are stated in contract/README.md and pinned by
contract/fixtures/workdir-digest.json. Usage: workdir_digest.py DIRECTORY
"""
import hashlib
import json
import os
import re
import sys

# A path segment with one of these names, or starting with a dot, is never read.
IGNORED = re.compile(r'^(?:\.|node_modules$|vendor$|target$|dist$|build$|coverage$|out$|cache$|venv$|Pods$|DerivedData$|__pycache__$)', re.I)
# A path segment that looks private is never read. The match is anywhere in the segment.
PRIVATE = re.compile(r'(credential|secret|passwd|password|token|keychain|id_rsa|private[._-]?key|^auth\.|^config\.local|^package-lock|^pnpm-lock|^yarn\.lock|\.min\.)', re.I)
# Only text source files are part of the content. The match is on the end of the whole relative path.
ALLOWED = re.compile(r'\.(?:md|txt|css|scss|html|vue|svelte|jsx?|tsx?|mjs|cjs|json|go|rs|cpp|hpp|c|h|cs|py|rb|sh|swift|java|kt|sql|ya?ml|toml|xml|dart|php|lua|gd|glsl|wgsl|graphql|proto|mod)$', re.I)
CONTROL = re.compile(r'[\x00-\x1f\\]')


def safe(name):
    return bool(name) and not IGNORED.search(name) and not PRIVATE.search(name) and not CONTROL.search(name)


def controller(path):
    """A copy of Fxtive's own repository is never part of a project."""
    return os.path.exists(os.path.join(path, 'control/guest.py')) and os.path.exists(os.path.join(path, 'vm.go'))


def listed(root):
    """Relative paths with forward slashes, sorted by UTF-16 code units as JavaScript sorts strings."""
    out = []

    def walk(directory, base, depth):
        if depth > 20 or controller(directory):
            return
        for entry in os.scandir(directory):
            if not safe(entry.name) or entry.is_symlink():
                continue
            name = base + entry.name
            if entry.is_dir(follow_symlinks=False):
                walk(entry.path, name + '/', depth + 1)
            elif entry.is_file(follow_symlinks=False) and ALLOWED.search(name):
                out.append(name)

    walk(root, '', 0)
    return sorted(out, key=lambda s: s.encode('utf-16-be'))


def digest(root):
    """sha256 of the compact JSON list of [path, sha256 of the file's bytes], in listed order."""
    names = listed(root)
    if len(names) > 4000:
        raise ValueError('more than 4000 files: Fxtive does not compute an identifier')
    pairs, total = [], 0
    for name in names:
        with open(os.path.join(root, name), 'rb') as f:
            data = f.read()
        total += len(data)
        if len(data) > 2_000_000 or total > 32_000_000:
            raise ValueError('a file over 2 MB or content over 32 MB: Fxtive does not compute an identifier')
        pairs.append([name, hashlib.sha256(data).hexdigest()])
    text = json.dumps(pairs, separators=(',', ':'), ensure_ascii=False)
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


if __name__ == '__main__':
    print('sha256:' + digest(sys.argv[1]))
