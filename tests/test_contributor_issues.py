"""Run from the repository root with python -m unittest discover -s tests."""
from contextlib import redirect_stdout
from io import StringIO
import unittest
from scripts.contributor_issues import import_tasks, read_tasks


class ImportChecks(unittest.TestCase):
    def setUp(self):
        self.items = []
        self.tasks = read_tasks()

    def api(self, path, data=None):
        if path == "issues?state=all&per_page=100":
            return list(self.items)
        if path == "labels?per_page=100":
            return [{"name": "help wanted"}]
        self.assertEqual(path, "issues")
        self.assertEqual(data["labels"], ["help wanted"])
        item = {**data, "number": len(self.items)+1}
        self.items.append(item)
        return item

    def run_import(self, publish=False):
        with redirect_stdout(StringIO()):
            return import_tasks(self.tasks, publish=publish, api=self.api, delay=lambda _: None)[0]

    def test_preview_and_repeating(self):
        self.assertEqual(self.run_import(), 0)
        self.assertFalse(self.items)
        self.assertEqual(self.run_import(True), len(self.tasks))
        self.assertEqual(self.run_import(True), 0)
        self.assertEqual(len(self.items), len(self.tasks))

    def test_partial_rename_closed_and_pull_request(self):
        self.items.extend([
            {**self.tasks[0], "title": "Renamed", "state": "closed", "number": 1},
            {"title": self.tasks[1]["title"], "body": None, "number": 2},
            {**self.tasks[2], "pull_request": {}, "number": 3}
        ])
        self.assertEqual(self.run_import(True), len(self.tasks)-2)
        self.assertEqual(self.run_import(True), 0)

    def test_backlog_upgrade(self):
        self.items = [{**task, "number": i+2, "title": "Changed",
                       "state": "closed" if i < 19 else "open"}
                      for i, task in enumerate(self.tasks[:20])]
        self.assertEqual(len(self.tasks[20:]), 11)
        self.assertEqual(self.run_import(True), 11)
        self.assertEqual(self.run_import(True), 0)
        self.assertTrue(all("handestro-task EP-" in i["body"] for i in self.items[20:]))
        self.assertFalse(any("EP-32" in i["body"] for i in self.items))
