# OpenStart

Find beginner-friendly GitHub issues by topic or repository. Paste a repository URL, enter `owner/repository` or try `documentation`. Open **Start here** on a result for a suggested first step.

[Open the demo](https://openstart-pink.vercel.app/)

[![OpenStart search page with topic shortcuts](docs/preview.jpg)](https://openstart-pink.vercel.app/)

## Run locally

From the repository root, start a static server.

```sh
python -m http.server 8000 --bind 127.0.0.1
```

Open <http://127.0.0.1:8000/>. No build step is required.

## How ranking works

Each issue starts at 38 points. The ranking considers labels, description quality, title, scope and recent repository activity. A maintainer’s `good first issue` label adds 30 points. Large rewrites and broad migrations lower the score.

Scores of 80 or more are marked “Good first step”; 55–79 are “Worth a look”; lower scores are shown as “Explore.” The score is a guide, not a guarantee. Always read the issue, repository contribution guide, and recent discussion before starting work.

## GitHub API

OpenStart uses GitHub's public REST API without authentication. GitHub applies unauthenticated rate limits, so searches may be temporarily unavailable if the limit is reached.


## Deployment

The linked demo runs on Vercel. For GitHub Pages, select **GitHub Actions** in the repository’s Pages settings. The [deployment workflow](.github/workflows/deploy-pages.yml) runs on pushes to `potfolio-webside`.
