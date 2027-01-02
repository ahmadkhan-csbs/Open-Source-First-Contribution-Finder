const API_ROOT = "https://api.github.com";
const BEGINNER_LABELS = [
  "good first issue",
  "beginner",
  "first timers only",
  "first-timers-only",
  "easy",
  "up-for-grabs",
];
const POSITIVE_SIGNALS = [
  "documentation",
  "steps to reproduce",
  "expected behavior",
  "acceptance criteria",
  "screenshot",
  "contributing",
];
const COMPLEXITY_SIGNALS = [
  "rewrite",
  "migration",
  "refactor",
  "architecture",
  "breaking change",
  "performance overhaul",
];
function scoreIssue(issue, repository) {
  const labels = issue.labels.map((label) => label.name.toLowerCase());
  const body = (issue.body || "").toLowerCase();
  const title = issue.title.toLowerCase();
  const text = `${title} ${body}`;
  let score = 38;
  const reasons = [];

  const beginnerLabel = labels.find((label) => BEGINNER_LABELS.includes(label));
  if (beginnerLabel) {
    score += 30;
    reasons.push(`Tagged “${beginnerLabel}” by maintainers`);
  } else if (labels.includes("help wanted")) {
    score += 8;
    reasons.push("Maintainers have asked for community help");
  }

  if (body.length >= 80 && body.length <= 2400) {
    score += 10;
    reasons.push("Issue has enough detail to understand the task");
  } else if (body.length > 5000) {
    score -= 8;
    reasons.push("Long description may take extra time to unpack");
  }

  const positiveSignal = POSITIVE_SIGNALS.find((signal) =>
    text.includes(signal),
  );
  if (positiveSignal) {
    score += 10;
    reasons.push(`Description includes a useful ${positiveSignal} signal`);
  }

  if (/\b(add|fix|update|improve|document|support)\b/i.test(title)) {
    score += 5;
    reasons.push("Title suggests a specific, actionable task");
  }

  const complexitySignal = COMPLEXITY_SIGNALS.find((signal) =>
    text.includes(signal),
  );
  if (complexitySignal) {
    score -= 18;
    reasons.push(`“${complexitySignal}” may indicate a broader task`);
  }

  const largeScopeLabel = labels.find((label) =>
    /^(?:size:)?(?:l|xl|xxl|large|very large)$/.test(label),
  );
  if (
    largeScopeLabel ||
    /\b(?:series of prs|multiple components|comprehensive overhaul|end-to-end rewrite)\b/.test(
      text,
    )
  ) {
    score -= 18;
    reasons.push("Task may cover too much scope for a first contribution");
  }

  if (repository?.updatedAt) {
    const daysSinceUpdate =
      (Date.now() - Date.parse(repository.updatedAt)) / 86_400_000;
    if (daysSinceUpdate < 30) {
      score += 7;
      reasons.push("Repository has recent activity");
    } else if (daysSinceUpdate < 180) {
      score += 3;
      reasons.push("Repository has activity in the past six months");
    }
  }

  if (!reasons.length) reasons.push("Open issue with room to assess the scope");
  return {
    score: Math.max(10, Math.min(100, score)),
    reasons: reasons.slice(0, 3),
    language: repository?.language || "",
    stars: repository?.stars,
  };
}

function repoName(repositoryUrl) {
  return repositoryUrl.replace(`${API_ROOT}/repos/`, "");
}

function findFilePaths(body) {
  return [
    ...new Set(
      (
        body.match(
          /(?:^|[\s`(\[])(?:[\w.-]+\/)*[\w.-]+\.(?:js|jsx|ts|tsx|py|go|rs|md|css|html|json)\b/g,
        ) || []
      ).map((path) => path.replace(/^[\s`(\[]+/, "")),
    ),
  ].slice(0, 2);
}

function summarize(text) {
  const plain = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/[#>*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > 240 ? `${plain.slice(0, 237).trimEnd()}…` : plain;
}

function formatAge(dateString) {
  const days = Math.max(
    0,
    Math.floor((Date.now() - Date.parse(dateString)) / 86_400_000),
  );
  if (days < 1) return "today";
  if (days === 1) return "1 day";
  if (days < 30) return `${days} days`;
  const months = Math.floor(days / 30);
  return months === 1 ? "1 month" : `${months} months`;
}

const $ = (id) => document.getElementById(id);
const query = $("search-input"),
  language = $("language"),
  label = $("label-filter");
const free = $("unassigned-only"),
  sort = $("sort-select"),
  list = $("issue-list");
const savedKey = "openstart.saved.v1";
const pageSize = 30;
const cache = new Map();
const metadata = new Map();
let rows = [],
  page = 0,
  total = 0,
  savedMode = false,
  request,
  timer;
let saved = readSaved() ?? new Map();
let activeQuery = "";
let submittedTerm = "";

function el(tag, className, value) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (value !== undefined) item.textContent = value;
  return item;
}
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS(svg.namespaceURI, "use");
  use.setAttribute("href", "#" + name);
  svg.setAttribute("aria-hidden", "true");
  svg.append(use);
  return svg;
}
function link(url, title, style) {
  const a = el("a", style, title);
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}
function button(text, style, action) {
  const b = el("button", style, text);
  b.type = "button";
  b.addEventListener("click", action);
  return b;
}
function notify(text) {
  clearTimeout(timer);
  $("notice").textContent = text;
  timer = setTimeout(() => ($("notice").textContent = ""), 3200);
}
function valid(item) {
  return (
    typeof item?.title === "string" &&
    typeof item.repository_url === "string" &&
    /^https:\/\/api\.github\.com\/repos\/[\w.-]+\/[\w.-]+$/.test(
      item.repository_url,
    ) &&
    Number.isSafeInteger(item.number) &&
    Number.isSafeInteger(item.id) &&
    Array.isArray(item.labels) &&
    item.labels.every((l) => typeof l?.name === "string") &&
    (item.body == null || typeof item.body === "string")
  );
}
function readSaved() {
  try {
    const items = JSON.parse(localStorage.getItem(savedKey) ?? "[]");
    if (!Array.isArray(items) || !items.every(valid)) return null;
    const records = new Map(items.map((issue) => [issue.id, issue]));
    return records.size === items.length ? records : null;
  } catch {
    return null;
  }
}
function updateSave(b, issue) {
  const active = saved.has(issue.id);
  const action = active ? "Remove from saved" : "Save issue";
  b.setAttribute("aria-label", action + " — " + issue.title);
  b.title = action;
  b.setAttribute("aria-pressed", String(active));
  $("saved-count").textContent = saved.size;
}
function toggleSaved(b, issue) {
  const removing = saved.has(issue.id);
  // The storage event from another tab may still be queued. Apply the
  // button's intended action to the latest data, never an empty fallback.
  const next = readSaved();
  if (!next) {
    notify("Saved issues could not be read. No changes were made.");
    return;
  }
  if (removing) next.delete(issue.id);
  else next.set(issue.id, issue);
  try {
    localStorage.setItem(savedKey, JSON.stringify([...next.values()]));
  } catch {
    notify("Storage unavailable. Check browser permissions or free up space.");
    return;
  }
  saved = next;
  updateSave(b, issue);
  notify(removing ? "Removed from saved issues" : "Saved in this browser");
  if (savedMode) {
    const i = [...list.querySelectorAll(".save")].indexOf(b);
    render();
    const buttons = list.querySelectorAll(".save");
    (buttons[i] || buttons[i - 1] || $("explore")).focus();
  }
}

function normalizeTerm(value) {
  let term = value.replace(/"/g, "").trim().replace(/\s+/g, " ");
  const match = term.match(
    /^https?:\/\/(?:www\.)?github\.com\/([\w.-]+\/[\w.-]+)(?:\/issues(?:\/\d+)?)?\/?(?:[?#].*)?$/i,
  );
  if (match) term = match[1].replace(/\.git$/i, "");
  else if (/^[\w.-]+\/[\w.-]+\/$/.test(term)) term = term.slice(0, -1);
  return term;
}
function buildQuery(term) {
  const parts = ["is:issue", "is:open", "archived:false"];
  if (term)
    parts.push(
      /^[\w.-]+\/[\w.-]+$/.test(term) ? "repo:" + term : '"' + term + '"',
    );
  if (language.value) parts.push("language:" + language.value);
  if (label.value) parts.push('label:"' + label.value + '"');
  if (free.checked) parts.push("no:assignee");
  return parts.join(" ");
}
function writeURL(term) {
  const url = new URL(location.href);
  url.search = "";
  url.hash = "";
  const params = url.searchParams;
  if (term) params.set("q", term);
  if (language.value) params.set("lang", language.value);
  if (label.value !== "good first issue") params.set("label", label.value);
  if (!free.checked) params.set("assigned", "include");
  if (sort.value !== "score") params.set("sort", sort.value);
  history.replaceState(null, "", url);
}
function restoreFilters() {
  const params = new URLSearchParams(location.search);
  query.value = (params.get("q") || "").slice(0, query.maxLength);
  for (const [control, key] of [
    [language, "lang"],
    [label, "label"],
    [sort, "sort"],
  ]) {
    if ([...control.options].some((o) => o.value === params.get(key)))
      control.value = params.get(key);
  }
  free.checked = params.get("assigned") !== "include";
}
async function getPage(number, signal) {
  const url = new URL(API_ROOT + "/search/issues");
  url.search = new URLSearchParams({
    q: activeQuery,
    per_page: pageSize,
    page: number,
    sort: sort.value === "comments" ? "comments" : "updated",
    order: sort.value === "comments" ? "asc" : "desc",
  });
  const cached = cache.get(url.href);
  if (cached && Date.now() - cached.time < 120000) return cached.data;
  const response = await fetch(url, {
    signal,
    headers: { Accept: "application/vnd.github+json" },
  });
  if (response.status === 403 || response.status === 429) {
    const retry = response.headers.get("retry-after");
    const exhausted = response.headers.get("x-ratelimit-remaining") === "0";
    if (response.status === 403 && !retry && !exhausted)
      throw Error(
        "GitHub declined this request. Check the search or try again later.",
      );
    const reset = Number(response.headers.get("x-ratelimit-reset")) * 1000;
    const date =
      retry && !/^\d+$/.test(retry)
        ? Date.parse(retry)
        : Date.now() + Number(retry) * 1000;
    const seconds = Math.ceil(
      (Math.max(date || 0, exhausted ? reset : 0) - Date.now()) / 1000,
    );
    const delay =
      seconds > 0
        ? ` in ${seconds} second${seconds === 1 ? "" : "s"}`
        : " later";
    throw Error(
      "GitHub is limiting searches. Try again" +
        delay +
        " or browse your saved issues.",
    );
  }
  if (response.status === 422)
    throw Error("Check the repository name or try a shorter public search.");
  if (!response.ok)
    throw Error("GitHub returned an error. Please retry in a moment.");
  const data = await response.json();
  if (!Array.isArray(data.items) || !Number.isSafeInteger(data.total_count))
    throw Error("GitHub returned an unexpected response.");
  if (cache.size > 15) cache.delete(cache.keys().next().value);
  cache.set(url.href, { data, time: Date.now() });
  return data;
}
function compact(issue) {
  const { id, number, repository_url, title, comments, updated_at } = issue;
  return {
    id,
    number,
    repository_url,
    title,
    comments,
    updated_at,
    body: (issue.body || "").slice(0, 6500),
    labels: issue.labels.map(({ name }) => ({ name })),
    assigned: !!(issue.assignee || issue.assignees?.length),
  };
}
async function load({ append = false, retry = false, filtersOnly = false } = {}) {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  const timeout = setTimeout(() => controller.abort(), 15000);
  const number = append ? page + 1 : 1;
  if (!append) {
    if (!retry) {
      // Changing a filter updates the last search, leaving edits in the input.
      if (!filtersOnly) {
        submittedTerm = normalizeTerm(query.value);
        query.value = submittedTerm;
      }
      activeQuery = buildQuery(submittedTerm);
      writeURL(submittedTerm);
    }
    rows = [];
    page = 0;
    total = 0;
    list.replaceChildren();
    $("results-count").textContent = "Finding open issues on GitHub…";
    for (let i = 0; i < 4; i++) list.append(el("div", "skeleton"));
  }
  $("message").hidden = true;
  $("more").disabled = true;
  $("more").textContent = "Loading…";
  $("more").hidden = !append;
  list.setAttribute("aria-busy", "true");
  try {
    const data = await getPage(number, controller.signal);
    if (request !== controller) return;
    const pool = new Map(rows.map((r) => [r.id, r]));
    for (const issue of data.items) {
      if (!issue.pull_request && valid(issue))
        pool.set(issue.id, compact(issue));
    }
    await enrich([...pool.values()], controller.signal);
    if (request !== controller) return;
    rows = [...pool.values()];
    page = number;
    total = data.total_count;
    render();
    $("more").hidden =
      page * pageSize >= Math.min(total, 1000) || data.items.length < pageSize;
    if (page * pageSize >= 1000 && total > 1000)
      message(
        "GitHub limits each search to 1,000 results. Narrow your filters to explore further.",
      );
    else if (data.incomplete_results)
      message(
        "GitHub returned partial results. Narrow your search to see more matches.",
      );
  } catch (error) {
    if (request !== controller) return;
    if (!append) {
      list.replaceChildren();
      $("results-count").textContent = "No results loaded";
    }
    const text = controller.signal.aborted
      ? "Search timed out."
      : error instanceof TypeError
        ? "Could not reach GitHub. Check your connection."
        : error.message;
    message(
      text,
      button("Try again", "secondary", () => load({ append, retry: true })),
    );
    const direct = new URL("https://github.com/issues");
    direct.searchParams.set("q", activeQuery);
    $("message").append(
      link(direct.href, "Open this search on GitHub ↗", "link"),
    );
    $("more").hidden = true;
  } finally {
    clearTimeout(timeout);
    if (request === controller) {
      list.removeAttribute("aria-busy");
      $("more").disabled = false;
      $("more").textContent = "Load more issues";
    }
  }
}
function message(text, action) {
  $("message").textContent = text;
  if (action) $("message").append(action);
  $("message").hidden = false;
}

function rank(issues) {
  const ranked = issues.map((issue) => {
    const repo = repoName(issue.repository_url);
    return { issue, repo, ...scoreIssue(issue, metadata.get(repo)) };
  });
  if (sort.value === "updated")
    return ranked.sort(
      (a, b) => Date.parse(b.issue.updated_at) - Date.parse(a.issue.updated_at),
    );
  if (sort.value === "comments")
    return ranked.sort((a, b) => a.issue.comments - b.issue.comments);
  ranked.sort((a, b) => b.score - a.score);
  // Show the strongest option from each project before repeating a project.
  const seen = new Set(),
    first = [],
    rest = [];
  for (const item of ranked) {
    (seen.has(item.repo) ? rest : first).push(item);
    seen.add(item.repo);
  }
  return first.concat(rest);
}
async function enrich(issues, signal) {
  const repos = rank(issues)
    .slice(0, 6)
    .map((item) => item.repo);
  await Promise.all(
    [...new Set(repos)]
      .filter((repo) => !metadata.has(repo))
      .map(async (repo) => {
        const controller = new AbortController();
        const cancel = () => controller.abort();
        signal.addEventListener("abort", cancel, { once: true });
        const timeout = setTimeout(cancel, 1600);
        try {
          const res = await fetch(API_ROOT + "/repos/" + repo, {
            signal: controller.signal,
          });
          if (!res.ok) return;
          const data = await res.json();
          if (!signal.aborted && data)
            metadata.set(repo, {
              updatedAt: data.pushed_at,
              language: data.language,
              stars: data.stargazers_count,
            });
        } catch {
          /* Optional repository data must not block the issue list. */
        } finally {
          clearTimeout(timeout);
          signal.removeEventListener("abort", cancel);
        }
      }),
  );
}
function stat(symbol, text) {
  const span = el("span");
  span.append(icon(symbol), document.createTextNode(text));
  return span;
}
function card(item) {
  const { issue, repo, score, language: lang } = item;
  const root = "https://github.com/" + repo;
  const article = el("article");
  const head = el("div", "row");
  const repoLink = link(root, "", "repo");
  const avatar = el("div", "avatar");
  avatar.append(icon("repo"));
  const image = el("img");
  image.loading = "lazy";
  image.alt = "";
  image.referrerPolicy = "no-referrer";
  image.onerror = () => image.remove();
  image.src = "https://github.com/" + repo.split("/")[0] + ".png?size=56";
  avatar.append(image);
  repoLink.append(avatar, el("span", "", repo + " #" + issue.number));
  const save = button("", "save", () => toggleSaved(save, issue));
  save.dataset.issueId = String(issue.id);
  save.append(icon("bookmark"));
  updateSave(save, issue);
  head.append(repoLink, save);
  const title = el("h3");
  title.append(link(root + "/issues/" + issue.number, issue.title));
  const tags = el("div", "tags");
  if (issue.assigned) tags.append(el("span", "tag bug", "Assigned"));
  const names = issue.labels.map((l) => l.name);
  names.sort(
    (a, b) =>
      Number(BEGINNER_LABELS.includes(b.toLowerCase())) -
      Number(BEGINNER_LABELS.includes(a.toLowerCase())),
  );
  for (const name of names.slice(0, 3)) {
    const key = name.toLowerCase();
    const style = BEGINNER_LABELS.includes(key)
      ? "first"
      : key === "help wanted"
        ? "help"
        : key === "bug"
          ? "bug"
          : key.includes("doc")
            ? "docs"
            : "";
    tags.append(el("span", "tag " + style, name));
  }
  const bottom = el("div", "row bottom");
  const meta = el("div", "meta");
  const age = formatAge(issue.updated_at);
  meta.append(
    el(
      "span",
      "score " + (score >= 80 ? "" : score >= 55 ? "medium" : "low"),
      score + "/100 fit",
    ),
  );
  if (lang) meta.append(el("span", "", lang));
  meta.append(
    stat("chat", String(issue.comments)),
    stat("clock", age === "today" ? "Today" : age + " ago"),
  );
  meta.children[meta.children.length - 2].setAttribute(
    "aria-label",
    issue.comments + " comments",
  );
  const action = button("Start here", "link", () => details(item, root));
  action.setAttribute("aria-label", "Start here — " + issue.title);
  action.append(icon("arrow"));
  bottom.append(meta, action);
  article.append(head, title);
  const summary = summarize(issue.body);
  if (summary) article.append(el("p", "summary", summary));
  if (tags.childElementCount) article.append(tags);
  article.append(bottom);
  return article;
}
function render() {
  const items = savedMode ? [...saved.values()] : rows;
  const n = items.length;
  $("saved-count").textContent = saved.size;
  $("results-count").textContent = savedMode
    ? n + " saved in this browser · Check availability on GitHub"
    : n + " loaded of " + total.toLocaleString() + " open issues";
  list.replaceChildren(...rank(items).map(card));
  if (!n) {
    const empty = el("div", "empty");
    empty.append(
      el("h3", "", savedMode ? "No saved issues yet" : "No matching issues"),
      el(
        "p",
        "",
        savedMode
          ? "Use the bookmark on any issue to save it here."
          : "Try a different keyword, or include issues with other labels.",
      ),
      button(savedMode ? "Explore issues" : "Reset search", "primary", () =>
        savedMode ? setMode(false) : $("search-form").reset(),
      ),
    );
    list.append(empty);
  }
}
function dialog(title, ...nodes) {
  const heading = el("h2", "", title);
  heading.id = "dialog-title";
  $("panel").replaceChildren(heading, ...nodes);
  $("info").showModal();
  $("info").scrollTop = 0;
}
function steps(tag, values) {
  const block = el(tag);
  block.append(...values.map((v) => el("li", "", v)));
  return block;
}
// A saved issue may have changed since the search. Check only when opened.
async function checkAvailability(issue, status) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 6500);
  $("info").addEventListener("close", cancel, { once: true });
  try {
    const response = await fetch(
      issue.repository_url + "/issues/" + issue.number,
      { signal: controller.signal, cache: "no-store" },
    );
    if (!response.ok) throw Error();
    const data = await response.json();
    if (data.state !== "open" && data.state !== "closed") throw Error();
    const assigned = data.assignee || data.assignees?.length;
    if (data.state === "closed" || data.pull_request) {
      status.textContent =
        "This issue is no longer open. Choose another issue.";
      status.classList.add("warning");
    } else if (assigned || data.locked) {
      status.textContent = data.locked
        ? "Discussion is locked. Check the project guidelines."
        : "Already assigned. Check with the maintainer before starting.";
      status.classList.add("warning");
    } else {
      status.textContent =
        "Open and unassigned. Check comments for anyone already working on it.";
      status.classList.add("available");
    }
  } catch {
    status.textContent =
      "Could not refresh availability. Check the issue on GitHub before starting.";
  } finally {
    clearTimeout(timeout);
    $("info").removeEventListener("close", cancel);
  }
}

function details(item, root) {
  const { issue, repo, score, reasons, stars } = item;
  const url = root + "/issues/" + issue.number;
  const paths = findFilePaths(issue.body);
  const clues = paths.length
    ? "Inspect " + paths.join(" and ") + " in the repository."
    : "Check the README for setup and test commands.";
  const discussion = new URL(root + "/pulls");
  discussion.searchParams.set("q", "is:pr is:open " + issue.number);
  const status = el(
    "p",
    "availability",
    "Checking current availability on GitHub…",
  );
  status.setAttribute("role", "status");
  dialog(
    issue.title,
    link(
      root,
      repo +
        (stars !== undefined ? " · " + stars.toLocaleString() + " stars" : ""),
    ),
    status,
    el("h3", "", score + " out of 100 for approachability"),
    steps("ul", reasons),
    el("h3", "", "Your first steps"),
    steps("ol", [
      "Read the latest comments and confirm the scope with the maintainer.",
      "Read the contribution guidelines and look for an existing pull request.",
      clues,
      "Reproduce the problem, make a focused change and include your test results.",
    ]),
    link(root + "/contribute", "Repository contribution guide ↗"),
    link(discussion.href, "Find related open pull requests ↗"),
    link(url, "Open issue on GitHub ↗", "primary"),
  );
  checkAvailability(issue, status);
}
let exploration;
function setMode(savedOnly) {
  if (savedOnly === savedMode) return;
  if (savedOnly) {
    exploration = {
      sort: sort.value,
      hasMore: !$("more").hidden,
      notice: !$("message").hidden,
    };
  }
  savedMode = savedOnly;
  $("saved").removeAttribute("aria-current");
  $("explore").removeAttribute("aria-current");
  $(savedMode ? "saved" : "explore").setAttribute("aria-current", "page");
  $("heading").textContent = savedMode ? "Saved issues" : "Explore issues";
  $("discovery").hidden = $("share").hidden = savedMode;
  $("message").hidden = true;
  if (savedMode) {
    request?.abort();
    request = null;
    $("more").hidden = true;
    list.removeAttribute("aria-busy");
    render();
  } else {
    sort.value = exploration.sort;
    if (!page) {
      load({ retry: true });
      return;
    }
    $("message").hidden = !exploration.notice;
    $("more").hidden = !exploration.hasMore;
    $("more").disabled = false;
    $("more").textContent = "Load more issues";
    render();
  }
}
$("guide").onclick = () =>
  dialog(
    "How OpenStart works",
    link("first-pull-request.html", "Read the first pull request guide ↗"),
    el(
      "p",
      "",
      "Search public GitHub issues by topic or repository. Use the language filter for a programming language. Clear the label filter to search beyond beginner issues.",
    ),
    el("h3", "", "What does the fit score mean?"),
    el(
      "p",
      "",
      "The score estimates how approachable a task looks. It rewards beginner labels, clear descriptions, small changes and recent repository activity when available. Broad rewrites lower the score. It is a guide, not a probability.",
    ),
    el(
      "p",
      "",
      "Best match shows one strong result per repository first. Check linked pull requests and the latest comments before starting.",
    ),
    el("h3", "", "Where does my data go?"),
    el(
      "p",
      "",
      "Searches go to GitHub. Bookmarks are snapshots stored in this browser. Copying a search link shares your keywords and filters only.",
    ),
  );
$("close").onclick = () => $("info").close();
$("info").onclick = (e) => {
  if (e.target !== $("info")) return;
  const box = e.target.getBoundingClientRect();
  if (
    e.clientX < box.left ||
    e.clientX > box.right ||
    e.clientY < box.top ||
    e.clientY > box.bottom
  )
    e.target.close();
};
$("explore").onclick = () => setMode(false);
$("saved").onclick = () => setMode(true);
function shareField(name, value, action, success, feedback) {
  const field = el("input");
  field.readOnly = true;
  field.value = value;
  field.setAttribute("aria-label", name);
  field.onclick = () => field.select();
  const copy = button(action, "secondary", async () => {
    try {
      await navigator.clipboard.writeText(value);
      feedback.textContent = success;
    } catch {
      field.focus();
      field.select();
      feedback.textContent = "Selected. Use your device’s Copy command.";
    }
  });
  const row = el("div", "share-row");
  row.append(field, copy);
  return row;
}

$("share").onclick = () => {
  // Share only the submitted filters. Keep unsent input, fragments and bookmarks local.
  const url = new URL(location.href);
  url.hash = "";
  const feedback = el("div", "share-status");
  feedback.setAttribute("role", "status");
  const badge = el("img", "badge");
  badge.src = "assets/badge.svg";
  const badgeUrl = new URL(
    "assets/badge.svg",
    document.querySelector('link[rel="canonical"]').href,
  );
  badge.alt = "OpenStart — Explore issues";
  badge.width = 214;
  badge.height = 30;
  const markdown = `[![Explore issues on OpenStart](${badgeUrl.href})](${url.href.replaceAll("(", "%28").replaceAll(")", "%29")})`;
  dialog(
    "Share this search",
    el(
      "p",
      "",
      "Anyone with the link can see these keywords and filters. Results update as issues change. Your saved list stays private.",
    ),
    shareField(
      "Search link",
      url.href,
      "Copy link",
      "Search link copied",
      feedback,
    ),
    el("h3", "", "Add a badge to your README"),
    el(
      "p",
      "",
      "Paste the Markdown into a project or community page to invite people to explore this search.",
    ),
    badge,
    shareField(
      "README badge Markdown",
      markdown,
      "Copy Markdown",
      "Badge Markdown copied",
      feedback,
    ),
    feedback,
  );
  if (navigator.share) {
    const share = button("Share via apps", "primary", async () => {
      try {
        await navigator.share({
          title: "OpenStart",
          text: "Explore open GitHub issues on OpenStart",
          url: url.href,
        });
      } catch (error) {
        if (error.name !== "AbortError")
          feedback.textContent = "Sharing unavailable. Use Copy link instead.";
      }
    });
    $("panel").append(share);
  }
};
$("search-form").onsubmit = (e) => {
  e.preventDefault();
  load();
};
$("search-form").onreset = (e) => {
  e.preventDefault();
  query.value = language.value = "";
  label.value = "good first issue";
  free.checked = true;
  sort.value = "score";
  load();
};
for (const control of [language, label, free, sort])
  control.onchange = () => (savedMode ? render() : load({ filtersOnly: true }));
$("more").onclick = () => load({ append: true });
window.addEventListener("storage", (event) => {
  if (event.key !== savedKey && event.key !== null) return;
  const latest = readSaved();
  if (!latest) {
    notify("Saved issues could not be read. No changes were made.");
    return;
  }
  saved = latest;
  $("saved-count").textContent = saved.size;
  if (savedMode) return render();
  // In Explore only the bookmark state changes. Replacing the cards would
  // discard keyboard focus when another tab saves or removes an issue.
  const byId = new Map(rows.map((issue) => [issue.id, issue]));
  for (const save of list.querySelectorAll(".save")) {
    const issue = byId.get(Number(save.dataset.issueId));
    if (issue) updateSave(save, issue);
  }
});
restoreFilters();
$("saved-count").textContent = saved.size;
load();
