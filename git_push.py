#!/usr/bin/env python3
"""Push Ember Cup files to anggianugrah214-eng/best-soccer-game-20261207-1600.

First file goes via PUT contents (an empty repo refuses Git Data blobs
with 409); the rest go as blobs/tree/commit/ref. Paths are repo-relative.
Usage: git_push.py <message> <repo-relative-path> [path ...]
Run from the workspace root.
"""
import base64
import json
import sys
import urllib.request
import urllib.error
from pathlib import Path

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

OWNER, REPO = "anggianugrah214-eng", "best-soccer-game-20261207-1600"
BASE = f"https://api.github.com/repos/{OWNER}/{REPO}"
AUTHOR = {
    "name": "anggianugrah214-eng",
    "email": "356865691+anggianugrah214-eng@users.noreply.github.com",
}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise RuntimeError("redirect refused")


def call(method, url, payload=None, ok=(200, 201)):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    if data:
        req.add_header("Content-Type", "application/json")
    add_surrogate_to_request(req, "custom.github", allowed_hosts=["api.github.com"])
    try:
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=60) as resp:
            return resp.status, read_json_response(resp)
    except urllib.error.HTTPError as exc:
        try:
            body = json.loads(exc.read().decode() or "{}")
        except Exception:
            body = {}
        return exc.code, body


def main() -> int:
    message, files = sys.argv[1], sys.argv[2:]
    status, ref = call("GET", f"{BASE}/git/ref/heads/main", ok=(200,))
    parent_sha = base_tree = None
    if status == 200:
        parent_sha = ref["object"]["sha"]
        _, parent_commit = call("GET", f"{BASE}/git/commits/{parent_sha}")
        base_tree = parent_commit["tree"]["sha"]

    remaining = list(files)
    if parent_sha is None:
        # Initialise the empty repo with the first file via PUT contents.
        first = remaining.pop(0)
        content = base64.b64encode(Path(first).read_bytes()).decode()
        st, out = call("PUT", f"{BASE}/contents/{first}",
                       {"message": message, "content": content,
                        "committer": AUTHOR, "author": AUTHOR})
        if st not in (200, 201):
            print(json.dumps({"step": "put-first", "file": first, "status": st, "body": out}))
            return 1
        parent_sha = out["commit"]["sha"]
        _, parent_commit = call("GET", f"{BASE}/git/commits/{parent_sha}")
        base_tree = parent_commit["tree"]["sha"]
        print(json.dumps({"init_commit": parent_sha, "file": first}))
        if not remaining:
            print(json.dumps({"commit": parent_sha}))
            return 0

    tree_items = []
    for path in remaining:
        content = base64.b64encode(Path(path).read_bytes()).decode()
        st, blob = call("POST", f"{BASE}/git/blobs", {"content": content, "encoding": "base64"})
        if st not in (200, 201):
            print(json.dumps({"step": "blob", "file": path, "status": st, "body": blob}))
            return 1
        tree_items.append({"path": path, "mode": "100644", "type": "blob", "sha": blob["sha"]})
    tree_payload = {"tree": tree_items}
    if base_tree:
        tree_payload["base_tree"] = base_tree
    st, tree = call("POST", f"{BASE}/git/trees", tree_payload)
    if st not in (200, 201):
        print(json.dumps({"step": "tree", "status": st, "body": tree}))
        return 1
    commit_payload = {"message": message, "tree": tree["sha"],
                      "author": AUTHOR, "committer": AUTHOR}
    if parent_sha:
        commit_payload["parents"] = [parent_sha]
    st, commit = call("POST", f"{BASE}/git/commits", commit_payload)
    if st not in (200, 201):
        print(json.dumps({"step": "commit", "status": st, "body": commit}))
        return 1
    if parent_sha:
        st, out = call("PATCH", f"{BASE}/git/refs/heads/main", {"sha": commit["sha"]})
    else:
        st, out = call("POST", f"{BASE}/git/refs", {"ref": "refs/heads/main", "sha": commit["sha"]})
    if st not in (200, 201):
        print(json.dumps({"step": "ref", "status": st, "body": out}))
        return 1
    print(json.dumps({"commit": commit["sha"], "tree": tree["sha"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
