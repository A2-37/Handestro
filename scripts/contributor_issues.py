"""Maintainer-only, manual import of the Handestro task list."""
import json
import os
from pathlib import Path
import subprocess
import time

REPO = "Ulises647/Handestro"
DATA = Path(__file__).resolve().parents[1] / ".github" / "contributor-tasks.json"


def markers(tag):
    # Previously opened issues keep the original marker even if renamed.
    return (f"<!-- handestro-task {tag} -->", f"<!-- elpilot-task {tag} -->")


def read_tasks():
    tasks = json.loads(DATA.read_text(encoding="utf-8"))
    if not tasks or len({task["title"].strip().casefold() for task in tasks}) != len(tasks):
        raise ValueError("Review the number and uniqueness of task titles")
    for i, task in enumerate(tasks, 1):
        tag = f"EP-{i:02}"
        if task["id"] != tag or not task["body"].endswith(markers(tag)):
            raise ValueError(f"Check the marker for {tag}")
        if not task["title"].strip() or task["body"].count("- [ ]") < 3:
            raise ValueError(f"Missing description or acceptance checks for {tag}")
        if not set(task["labels"]) <= {"bug", "enhancement", "documentation", "good first issue", "help wanted"}:
            raise ValueError(f"Review labels for {tag}")
    return tasks


def gh(path, payload=None):
    cmd = ["gh", "api", "--hostname", "github.com", "repos/" + REPO + "/" + path]
    if payload is None:
        cmd += ["--paginate", "--slurp"]
    else:
        cmd += ["--method", "POST", "--input", "-"]
    data = subprocess.run(cmd, input=None if payload is None else json.dumps(payload),
                          text=True, encoding="utf-8", capture_output=True, check=True)
    result = json.loads(data.stdout)
    if payload is None:
        return [row for page in result for row in page]
    return result


def import_tasks(tasks, *, publish=False, api=gh, delay=time.sleep):
    # Inspect closed issues as well. A renamed or finished task stays finished.
    existing = [x for x in api("issues?state=all&per_page=100") if "pull_request" not in x]
    labels = {x["name"] for x in api("labels?per_page=100")}
    added = 0
    lines = []
    for t in tasks:
        variants = markers(t["id"])
        found = next((x for x in existing if any(m in (x.get("body") or "") for m in variants) or
                      x["title"].strip().casefold() == t["title"].strip().casefold()), None)
        if found:
            row = f'{t["id"]} already exists in #{int(found["number"])}'
        elif not publish:
            row = f'{t["id"]} would open · {t["title"]}'
        else:
            if added:
                delay(2)
            result = api("issues", {"title": t["title"], "body": t["body"],
                                   "labels": [x for x in t["labels"] if x in labels]})
            if not (result.get("body") or "").endswith(variants) or result.get("title") != t["title"]:
                raise RuntimeError("Unexpected response. Inspect the issue list before continuing.")
            row = f'{t["id"]} opened as #{int(result["number"])}'
            added += 1
        lines.append(row)
        print(row, flush=True)
    return added, lines


def main():
    required = {"GITHUB_REPOSITORY": REPO, "GITHUB_ACTOR": "Ulises647",
                "GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REF": "refs/heads/main"}
    if any(os.getenv(k) != v for k, v in required.items()) or not os.getenv("GH_TOKEN"):
        raise SystemExit("Use the manual workflow on the owner's main branch.")
    publish = os.getenv("CONFIRM") == "HANDESTRO"
    count, lines = import_tasks(read_tasks(), publish=publish)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as out:
        print("## " + ("Import" if publish else "Preview"), file=out)
        print(f"\nCreated {count} issues. [Open the issue list](https://github.com/{REPO}/issues)\n", file=out)
        for row in lines:
            print("- " + row, file=out)


if __name__ == "__main__":
    main()
