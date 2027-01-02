# OpenStart

Find an open GitHub issue you can start working on today. Filter by programming language, save a shortlist and check whether someone has taken the issue before you start coding.

**[Explore live issues](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/)** · [Python](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/?lang=Python) · [JavaScript](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/?lang=JavaScript) · [Rust](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/?lang=Rust) · [Documentation](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/?label=documentation&sort=comments)

[![OpenStart showing filters and live GitHub issue cards with fit scores and bookmarks](docs/preview.jpg)](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/)

## From search to your first pull request

1. **Pick a language** or paste a GitHub repository link. OpenStart starts with unassigned issues labelled `good first issue` in public, unarchived repositories.
2. **Narrow the results** with a keyword like `accessibility`. Try **Help wanted** or **All labels** if your project has few beginner issues.
3. **Bookmark a few candidates** or use **Share search → Copy link** to share the same filters with a friend.
4. **Choose Start here** to check the current issue status, see what affected its score and find files mentioned in the description.
5. **Read the comments, related pull requests and contribution rules** before starting. Someone may already be working on an unassigned issue. Check how the project handles claims, then send a focused change with test results.

[Read the first pull request walkthrough](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/first-pull-request.html) for an example issue, a maintainer comment and the Git commands to submit a change.

## Share a search with your community

[![Explore issues on OpenStart](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/assets/badge.svg)](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/)

Enter your public `owner/repo` or choose a language. Check the results, then select **Share search → Copy Markdown**. Paste the badge into your README. It opens the same filters with current GitHub results. A study group can also use **Copy link** to send a shared starting point. The badge does not display a static issue count.

## How results are ranked

**Best match** scores the loaded issues, then shows the strongest result from each repository before repeating a project. **Recently updated** and **Fewest comments** use GitHub's sorting instead.

The [scoring function](app.js) starts at 38 points. A beginner label adds 30. A descriptive body, actionable title and recent repository activity can raise the score. Large rewrites and broad migrations lower it. The score estimates approachability from public clues. It cannot predict whether a maintainer will accept a pull request.

## Data and limits

- No account, API token or build step is required. Your browser contacts GitHub directly for [public issue search](https://docs.github.com/en/rest/search/search#search-issues-and-pull-requests), avatars and issue details.
- Searches are cached in memory for two minutes. GitHub returns at most 1,000 results per search. If you hit a [rate limit](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api), try your saved issues or retry later.
- The app checks repository activity for up to six leading candidates. Results still work if this extra data is unavailable.
- Bookmarks are snapshots in this browser's local storage. Clearing site data removes them. Shared links include your submitted search terms and filters. Changing a filter or sort order keeps using the last submitted keywords. Press Enter or choose **Search issues** to apply edits in the search box. Only enter public information.

## Run locally

From the repository root, start a static server and visit <http://127.0.0.1:8080/>.

```sh
python -m http.server 8080 --bind 127.0.0.1
```

### Browser tests

The optional tests use Python and Playwright with simulated GitHub responses. Once the dependencies are installed the tests can run offline.

```sh
python -m pip install playwright
python -m playwright install chromium
python -m unittest discover -s tests -v
```

Set `CHROMIUM_PATH` to use an existing Chromium executable.

## Contribute

[Read the first pull request guide](CONTRIBUTING.md) for fork setup, a code map and verification steps.

[Report a bug or suggest a feature](https://github.com/ahmadkhan-csbs/Open-Source-First-Contribution-Finder/issues/new/choose). For search problems, include an example public search, the expected result and what you saw. For UI changes, check a phone-sized screen and keyboard navigation. Please include the checks you ran with your pull request.

## Deployment and credits

The [live GitHub Pages site](https://ahmadkhan-csbs.github.io/Open-Source-First-Contribution-Finder/) is published by the [Pages workflow](.github/workflows/deploy-pages.yml) on pushes to `potfolio-webside`.

DM Sans is bundled locally under the [SIL Open Font License](assets/DM-Sans-LICENSE.txt).
