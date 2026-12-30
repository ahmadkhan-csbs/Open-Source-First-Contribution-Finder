# Contributing to OpenStart

New to pull requests? A clear bug report with a reproducible public search is a useful contribution.

## Pick a change

[Check existing issues](https://github.com/ahmadkhan-csbs/Open-Source-First-Contribution-Finder/issues) and [open pull requests](https://github.com/ahmadkhan-csbs/Open-Source-First-Contribution-Finder/pulls) to avoid duplicating work. If a feature changes how people search, share or save issues, describe the user problem first so it can be discussed.

## Run your fork

1. [Fork OpenStart](https://github.com/ahmadkhan-csbs/Open-Source-First-Contribution-Finder/fork). Replace `YOUR-USERNAME` with your GitHub login below.
2. Clone your fork, create a branch and start the static site.

```sh
git clone https://github.com/YOUR-USERNAME/Open-Source-First-Contribution-Finder.git
cd Open-Source-First-Contribution-Finder
git switch -c improve-search
python -m http.server 8080 --bind 127.0.0.1
```

3. Open <http://127.0.0.1:8080/>. Try a [Python search](http://127.0.0.1:8080/?lang=Python), save an issue and refresh the page. Use another terminal for Git commands.

| To work on | Start with |
| --- | --- |
| Search filters and accessible labels | [index.html](index.html) |
| Query construction, ranking, bookmarks and availability | [app.js](app.js) |
| Card layout, navigation and small screens | [styles.css](styles.css) |
| Repeatable GitHub responses and browser checks | [tests/test_openstart.py](tests/test_openstart.py) |

## Check the change

- For a bug fix, reproduce the old behavior first. Add a relevant case to the [browser tests](README.md#browser-tests) when practical. Use example issue data so the result is stable when real issues change.
- For UI work, try the flow with a keyboard and at phone width. Check the empty state and try closing a dialog with Escape.
- Keep credentials and private data out of screenshots and fixtures. A visitor can read everything shipped to the browser.

## Open the pull request

Run `git status` and `git diff` to review your changes. Stage the files you edited with `git add`, then run `git diff --cached --check`. Commit and push your branch to your fork.

```sh
git commit -m "Describe the change here"
git push -u origin HEAD
```

Use **Compare & pull request** on GitHub. Choose this repository's default branch, `potfolio-webside`, as the base. Describe the problem, how your change helps and which checks passed. Mention any checks you could not run.
