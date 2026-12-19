"""Run from the trusted base checkout, never the proposed tree."""
import json
import os
import re
import subprocess
import sys
import unicodedata


def git(*args):
    return subprocess.check_output(["git", *args]).decode("utf-8")


def require(condition):
    if not condition:
        sys.exit("Maintenance change outside approved scope")


base, head = sys.argv[1:]
approved = json.loads(os.environ["SAFE_PATHS"])
require(isinstance(approved, list) and approved)
blocked = re.compile(r"209|115|auth|session|x[\W_]*aegis[\W_]*tenant|migration", re.I)
require(not blocked.search(git("log", "--format=%B", f"{base}..{head}")))
files = git("diff", "--no-renames", "--name-only", "-z", base, head).split("\0")[:-1]
require(0 < len(files) <= 100)
for path in files:
    require(path in approved and re.fullmatch(r"(docs|tests)/[\w./-]+", path, re.ASCII))
    require(not blocked.search(path))
    for rev in (base, head):
        entry = git("ls-tree", rev, "--", path)
        if entry:
            require(entry.startswith("100644 blob "))
    patch = git("diff", "--no-ext-diff", "--no-textconv", "-U0", base, head, "--", path)
    require("Binary files " not in patch)
    for line in patch.split("\n"):
        if line.startswith(("+", "-")):
            require(not blocked.search(unicodedata.normalize("NFKC", line[1:])))
print(json.dumps(sorted(files)))
