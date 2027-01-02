"""Browser checks with deterministic GitHub responses and no network access."""

import os
from pathlib import Path
import unittest
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


ROOT = Path(__file__).resolve().parents[1]
SITE = "https://openstart.test/"


def issue(number, repo="demo/kit"):
    return {
        "id": number,
        "number": number,
        "title": f"Fix docs {number}",
        "repository_url": f"https://api.github.com/repos/{repo}",
        "body": "Update the example in `src/demo.py`.",
        "labels": [{"name": "good first issue"}],
        "updated_at": "2025-01-01T03:04:05Z",
        "comments": number,
    }


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()

    def setUp(self):
        self.context = self.browser.new_context()
        self.page = self.context.new_page()
        self.page.set_default_timeout(4000)
        self.page.set_default_navigation_timeout(20000)
        self.errors = []
        self.page.on("pageerror", lambda error: self.errors.append(str(error)))
        self.queries = []
        self.items = [issue(1), issue(2), issue(3, "demo/web")]
        self.status = 200
        self.headers = {}
        self.detail = {"state": "open", "assignees": []}
        self.page.route("**/*", self.route)

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.errors, [])

    def route(self, route):
        url = urlsplit(route.request.url)
        if url.hostname == "openstart.test":
            path = (ROOT / (url.path.strip("/") or "index.html")).resolve()
            if ROOT in path.parents and path.is_file():
                return route.fulfill(path=path)
        if url.hostname == "api.github.com":
            if url.path == "/search/issues":
                params = parse_qs(url.query)
                self.queries.append(params)
                offset = (int(params["page"][0]) - 1) * 30
                return route.fulfill(status=self.status, headers=self.headers, json={
                    "items": self.items[offset:offset + 30],
                    "total_count": len(self.items),
                })
            if "/issues/" in url.path:
                return route.fulfill(json=self.detail)
            return route.fulfill(status=503, json={})
        route.abort()

    def open(self, suffix=""):
        self.page.goto(SITE + suffix)
        self.page.wait_for_selector("article, .empty, #message:not([hidden])")
        return self.page

    def test_shared_filters_and_reset(self):
        p = self.open("?lang=C%2B%2B&label=&assigned=include&sort=comments&q=demo%2Fkit")
        self.assertEqual(self.queries[-1]["q"], [
            "is:issue is:open archived:false repo:demo/kit language:C++"
        ])
        self.assertEqual(self.queries[-1]["order"], ["asc"])
        p.click(".reset")
        expect(p.locator("article")).to_have_count(3)
        self.assertEqual(p.url, SITE)
        self.assertEqual(self.queries[-1]["q"], [
            'is:issue is:open archived:false label:"good first issue" no:assignee'
        ])

    def test_search_normalizes_repo_and_copies_filters(self):
        p = self.open()
        p.fill("#search-input", "https://github.com/demo/tool/issues/8?extra=discard#details")
        p.press("#search-input", "Enter")
        p.select_option("#language", "Python")
        p.select_option("#label-filter", "help wanted")
        expect(p.locator("article")).to_have_count(3)
        self.assertIn('repo:demo/tool language:Python label:"help wanted"', self.queries[-1]["q"][0])
        p.context.grant_permissions(["clipboard-read", "clipboard-write"])
        p.click("#share")
        p.get_by_role("button", name="Copy link").click()
        expect(p.locator(".share-status")).to_have_text("Search link copied")
        self.assertEqual(p.evaluate("navigator.clipboard.readText()"), p.url)
        self.assertEqual(parse_qs(urlsplit(p.url).query), {
            "q": ["demo/tool"], "lang": ["Python"], "label": ["help wanted"]
        })

    def test_sorting_and_repository_diversity(self):
        self.items[1]["updated_at"] = "2025-02-01T03:04:05Z"
        p = self.open()
        titles = p.locator("article h3")
        expect(titles).to_have_text(["Fix docs 1", "Fix docs 3", "Fix docs 2"])
        p.select_option("#sort-select", "updated")
        expect(titles.first).to_have_text("Fix docs 2")
        p.select_option("#sort-select", "comments")
        expect(titles).to_have_text(["Fix docs 1", "Fix docs 2", "Fix docs 3"])

    def test_save_reload_recheck_and_remove(self):
        p = self.open()
        p.locator(".save").first.click()
        p.reload()
        p.click("#saved")
        expect(p.locator("article")).to_have_count(1)
        for detail, text in [
            (self.detail, "Open and unassigned"),
            ({"state": "open", "assignees": [{}]}, "Already assigned"),
            ({"state": "closed"}, "no longer open"),
            ({}, "Could not refresh"),
        ]:
            self.detail = detail
            p.click("article .link")
            expect(p.locator(".availability")).to_contain_text(text)
            expect(p.locator("#panel")).to_contain_text("src/demo.py")
            expect(p.locator("#panel .primary")).to_have_attribute(
                "href", "https://github.com/demo/kit/issues/1"
            )
            p.keyboard.press("Escape")
        p.click(".save")
        expect(p.locator(".empty")).to_contain_text("No saved issues")
        p.reload()
        expect(p.locator("#saved-count")).to_have_text("0")

    def test_load_more_keeps_current_search_and_deduplicates(self):
        self.items = [issue(i) for i in range(1, 31)] + [issue(30), issue(31)]
        p = self.open()
        p.fill("#search-input", "unsubmitted")
        p.click("#more")
        expect(p.locator("article")).to_have_count(31)
        self.assertEqual(self.queries[0]["q"], self.queries[1]["q"])
        expect(p.locator("#more")).to_be_hidden()

    def test_empty_then_reset(self):
        self.items = []
        p = self.open("?q=missing")
        self.items = [issue(1)]
        p.click(".empty button")
        expect(p.locator("article")).to_have_count(1)
        expect(p.locator("#search-input")).to_have_value("")

    def test_search_limit_then_retry(self):
        self.status = 429
        p = self.open()
        expect(p.locator("#message")).to_contain_text("limiting searches")
        self.status = 200
        p.click("#message button")
        expect(p.locator("article")).to_have_count(3)

    def test_filter_and_sort_changes_leave_unsubmitted_keywords_local(self):
        p = self.open("?q=demo%2Fkit")
        p.fill("#search-input", "private draft")
        p.select_option("#sort-select", "comments")
        p.select_option("#language", "Python")
        p.select_option("#label-filter", "bug")
        p.uncheck("#unassigned-only")
        expect(p.locator("article")).to_have_count(3)
        self.assertEqual(len(self.queries), 5)
        for request in self.queries:
            self.assertIn("repo:demo/kit", request["q"][0])
            self.assertNotIn("private draft", request["q"][0])
        self.assertEqual(self.queries[-1]["q"], [
            'is:issue is:open archived:false repo:demo/kit language:Python label:"bug"'
        ])
        self.assertEqual(self.queries[-1]["sort"], ["comments"])
        expect(p.locator("#search-input")).to_have_value("private draft")
        p.click("#share")
        self.assertEqual(parse_qs(urlsplit(p.get_by_label("Search link").input_value()).query), {
            "q": ["demo/kit"], "lang": ["Python"], "label": ["bug"],
            "assigned": ["include"], "sort": ["comments"],
        })
        p.keyboard.press("Escape")
        p.press("#search-input", "Enter")
        expect(p.locator("article")).to_have_count(3)
        self.assertIn('"private draft"', self.queries[-1]["q"][0])
        p.click(".reset")
        expect(p.locator("#search-input")).to_have_value("")
        self.assertEqual(p.url, SITE)

    def test_retry_does_not_submit_an_unfinished_query(self):
        self.status = 429
        p = self.open("?q=demo%2Fkit&lang=Python")
        original = p.url
        p.fill("#search-input", "unfinished notes")
        self.status = 200
        p.click("#message button")
        expect(p.locator("article")).to_have_count(3)
        self.assertEqual(self.queries[0], self.queries[-1])
        self.assertEqual(p.url, original)
        expect(p.locator("#search-input")).to_have_value("unfinished notes")
        p.press("#search-input", "Enter")
        expect(p.locator("article")).to_have_count(3)
        self.assertIn("unfinished notes", self.queries[-1]["q"][0])

    def test_saved_return_after_error_keeps_submitted_search(self):
        self.status = 503
        p = self.open("?q=typed&sort=comments")
        p.fill("#search-input", "not submitted")
        p.click("#saved")
        self.status = 200
        p.click("#explore")
        expect(p.locator("article")).to_have_count(3)
        self.assertEqual(self.queries[0], self.queries[-1])
        expect(p.locator("#search-input")).to_have_value("not submitted")

    def test_unreadable_bookmarks_are_not_overwritten(self):
        for value in ("broken", "{}", '[{"id":1}]'):
            with self.subTest(value=value):
                p = self.open()
                p.evaluate("v => localStorage.setItem('openstart.saved.v1', v)", value)
                p.locator(".save").first.click()
                self.assertEqual(p.evaluate("localStorage.getItem('openstart.saved.v1')"), value)
                expect(p.locator("#notice")).to_contain_text("could not be read")

    def test_bookmark_change_uses_latest_browser_data(self):
        p = self.open()
        # Simulate a second tab writing before its storage event arrives.
        p.evaluate("v => localStorage.setItem('openstart.saved.v1', JSON.stringify(v))", [issue(99)])
        p.locator(".save").first.click()
        ids = p.evaluate("JSON.parse(localStorage.getItem('openstart.saved.v1')).map(x => x.id)")
        self.assertIn(99, ids)
        self.assertEqual(len(ids), 2)
        expect(p.locator("#saved-count")).to_have_text("2")
        p.evaluate("localStorage.removeItem('openstart.saved.v1')")
        p.locator(".save").first.click()
        expect(p.locator("#saved-count")).to_have_text("0")

    def test_other_tab_bookmarks_preserve_explore_focus(self):
        p = self.open()
        other = p.context.new_page()
        other.route("**/*", self.route)
        try:
            other.goto(SITE)
            other.wait_for_selector("article")
            action = p.get_by_role("button", name="Start here — Fix docs 3")
            action.focus()
            save = p.locator("article").filter(has_text="Fix docs 1").locator(".save")
            other.locator(".save").first.click()
            expect(save).to_have_attribute("aria-pressed", "true")
            expect(action).to_be_focused(timeout=1500)
            save.focus()
            other.locator(".save").first.click()
            expect(save).to_have_attribute("aria-pressed", "false")
            expect(save).to_be_focused(timeout=1500)
        finally:
            other.close()

    def test_storage_unavailable(self):
        self.page.add_init_script("Storage.prototype.setItem = () => { throw Error() }")
        p = self.open()
        p.locator(".save").first.click()
        expect(p.locator("#notice")).to_contain_text("Storage unavailable")
        expect(p.locator("#saved-count")).to_have_text("0")

    def test_untrusted_results_and_small_screens(self):
        title = "<img src=x onerror=alert(1)>" + "x" * 200
        self.items = [
            dict(issue(1), title=title),
            dict(issue(2), pull_request={"url": "https://example.com"}),
            dict(issue(3), repository_url="https://example.com/project"),
        ]
        p = self.open()
        expect(p.locator("article")).to_have_count(1)
        expect(p.locator("article h3")).to_have_text(title)
        expect(p.locator("article h3 img")).to_have_count(0)
        for width in (320, 390, 768, 1024, 1440):
            p.set_viewport_size({"width": width, "height": 840})
            self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth"), width)

    def test_badge_keeps_submitted_filters_and_excludes_drafts(self):
        p = self.open("?lang=C%2B%2B&q=demo%2Fkit#results")
        p.context.grant_permissions(["clipboard-read", "clipboard-write"])
        p.locator(".save").first.click()
        p.fill("#search-input", "private draft")
        p.click("#share")
        p.get_by_role("button", name="Copy Markdown").click()
        expect(p.locator(".share-status")).to_have_text("Badge Markdown copied")
        self.assertEqual(p.evaluate("navigator.clipboard.readText()"), (
            "[![Explore issues on OpenStart](https://ahmadkhan-csbs.github.io/"
            "Open-Source-First-Contribution-Finder/assets/badge.svg)]"
            "(https://openstart.test/?q=demo%2Fkit&lang=C%2B%2B)"
        ))
        p.keyboard.press("Escape")
        expect(p.locator("#share")).to_be_focused()

    def test_share_on_a_phone_and_manual_copy_fallback(self):
        self.page.set_viewport_size({"width": 320, "height": 650})
        self.page.add_init_script("""
          navigator.share = async data => { window.shared = data.url; };
          Object.defineProperty(navigator, 'clipboard', { value: undefined });
        """)
        p = self.open("?lang=Python")
        p.click("#share")
        p.get_by_role("button", name="Share via apps").click()
        self.assertEqual(p.evaluate("window.shared"), p.url)
        p.get_by_role("button", name="Copy link").click()
        expect(p.locator(".share-status")).to_contain_text("Selected")
        expect(p.get_by_label("Search link")).to_be_focused()
        self.assertTrue(p.locator("dialog").evaluate("d => d.scrollWidth <= d.clientWidth"))

    def test_guide_opens_a_live_search(self):
        p = self.open()
        p.locator(".first-guide a").click()
        expect(p.locator("h1")).to_contain_text("pull request")
        for width in (320, 768, 1440):
            p.set_viewport_size({"width": width, "height": 800})
            self.assertLessEqual(p.evaluate("document.documentElement.scrollWidth"), width)
        p.get_by_role("link", name="TypeScript", exact=True).click()
        expect(p.locator("article")).to_have_count(3)
        self.assertIn("language:TypeScript", self.queries[-1]["q"][0])

    def test_saved_preserves_pages_and_does_not_submit_drafts(self):
        self.items = [issue(i) for i in range(1, 62)]
        p = self.open("?lang=Python")
        p.click("#more")
        expect(p.locator("article")).to_have_count(60)
        p.fill("#search-input", "unsent")
        p.click("#saved")
        p.select_option("#sort-select", "comments")
        p.click("#explore")
        expect(p.locator("article")).to_have_count(60)
        expect(p.locator("#sort-select")).to_have_value("score")
        expect(p.locator("#search-input")).to_have_value("unsent")
        p.click("#more")
        expect(p.locator("article")).to_have_count(61)
        self.assertEqual(len(self.queries), 3)
        self.assertEqual(self.queries[0]["q"], self.queries[-1]["q"])

    def test_direct_search_preserves_filters_when_limited(self):
        self.status = 429
        self.headers = {"retry-after": "90", "access-control-expose-headers": "Retry-After"}
        p = self.open("?lang=C%2B%2B&q=demo%2Fkit")
        expect(p.locator("#message")).to_contain_text("90 seconds")
        href = p.locator("#message a").get_attribute("href")
        self.assertEqual(urlsplit(href).hostname, "github.com")
        self.assertEqual(parse_qs(urlsplit(href).query)["q"], self.queries[-1]["q"])

    def test_permission_error_does_not_claim_a_rate_limit(self):
        self.status = 403
        p = self.open()
        expect(p.locator("#message")).to_contain_text("declined")
