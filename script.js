const S = window.Scrapbook;
const $ = (id) => document.getElementById(id);

const state = { q: "", type: "all", stack: [], status: "all", view: "board", sort: "newest", moreStack: false, moreType: false };
let projects = [];
let columnCount = 0;

const STACK_VISIBLE = 10;
const TYPE_VISIBLE = 8;
const STATUSES = ["active", "completed", "archived"];

function readUrl() {
  const p = new URLSearchParams(location.search);
  state.q = p.get("q") || "";
  state.type = p.get("type") || "all";
  state.stack = (p.get("stack") || "").split(",").filter(Boolean);
  state.status = p.get("status") || "all";
  state.view = ["board", "timeline", "list"].includes(p.get("view")) ? p.get("view") : "board";
  state.sort = ["newest", "oldest", "az"].includes(p.get("sort")) ? p.get("sort") : "newest";
}

function writeUrl() {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.type !== "all") p.set("type", state.type);
  if (state.stack.length) p.set("stack", state.stack.join(","));
  if (state.status !== "all") p.set("status", state.status);
  if (state.view !== "board") p.set("view", state.view);
  if (state.sort !== "newest") p.set("sort", state.sort);
  const qs = p.toString();
  history.replaceState(null, "", qs ? `?${qs}${location.hash}` : location.pathname + location.hash);
}

function hasFilters() {
  return state.q || state.type !== "all" || state.stack.length || state.status !== "all";
}

function countBy(list, fn) {
  const m = new Map();
  list.forEach((p) => [].concat(fn(p)).forEach((k) => k && m.set(k, (m.get(k) || 0) + 1)));
  return m;
}

function stats() {
  const tech = new Set(projects.flatMap((p) => p.technologies));
  const years = projects.map((p) => +S.year(p.date)).filter(Boolean);
  const first = Math.min(...years);
  const active = projects.filter((p) => p.status === "active").length;
  $("ledger").innerHTML = [
    `<b>${projects.length}</b> projects`,
    `<b>${tech.size}</b> tools`,
    `since <b>${first}</b>`,
    `<b>${active}</b> still alive`,
  ]
    .map((x) => `<span>${x}</span>`)
    .join("");
}

function collage() {
  const picks = projects.filter((p) => p.type === "flagship").sort((a, b) => b._date - a._date).slice(0, 3);
  $("collage").innerHTML =
    picks
      .map(
        (p, i) => `
      <a class="polaroid p${i + 1}" href="project.html?slug=${encodeURIComponent(p.slug)}">
        <span class="tape"></span>
        <div class="polaroid-img"><img src="${S.esc(S.url(p.coverImage))}" alt=""></div>
        <span class="hand">${S.esc(p.title)}</span>
      </a>`
      )
      .join("") + `<p class="scribble">the ones I'm proudest of ↓<br>everything else is below</p>`;
}

function chip(label, value, count, active, group) {
  return `<button type="button" class="chip${active ? " on" : ""}" data-group="${group}" data-value="${S.esc(value)}" aria-pressed="${active}">${S.esc(label)}${count != null ? `<i>${count}</i>` : ""}</button>`;
}

function chips() {
  const types = [...countBy(projects, (p) => p.type)].sort((a, b) => b[1] - a[1]);
  const shownTypes = state.moreType ? types : types.filter(([t], i) => i < TYPE_VISIBLE || state.type === t);
  $("typeChips").innerHTML =
    chip("All", "all", projects.length, state.type === "all", "type") +
    shownTypes.map(([t, n]) => chip(S.typeLabel(t), t, n, state.type === t, "type")).join("") +
    (types.length > TYPE_VISIBLE
      ? `<button type="button" class="chip chip-more" id="moreType">${state.moreType ? "fewer" : `+${types.length - TYPE_VISIBLE} more`}</button>`
      : "");

  const stack = [...countBy(projects, (p) => p.technologies)].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const shown = state.moreStack ? stack : stack.filter(([t], i) => i < STACK_VISIBLE || state.stack.includes(t));
  $("stackChips").innerHTML =
    shown.map(([t, n]) => chip(t, t, n, state.stack.includes(t), "stack")).join("") +
    (stack.length > STACK_VISIBLE
      ? `<button type="button" class="chip chip-more" id="moreStack">${state.moreStack ? "fewer" : `+${stack.length - STACK_VISIBLE} more`}</button>`
      : "");

  const st = countBy(projects, (p) => p.status);
  $("statusChips").innerHTML =
    chip("Any", "all", null, state.status === "all", "status") +
    STATUSES.filter((s) => st.get(s)).map((s) => chip(S.statusLabel(s), s, st.get(s), state.status === s, "status")).join("");
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  let list = projects.filter((p) => {
    if (state.type !== "all" && p.type !== state.type) return false;
    if (state.status !== "all" && p.status !== state.status) return false;
    if (state.stack.some((t) => !p.technologies.includes(t))) return false;
    if (q) {
      const hay = [p.title, p.description, p.type, ...p.technologies, ...(p.skills || []), ...p.tags].join(" ").toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    }
    return true;
  });
  if (state.sort === "az") list.sort((a, b) => a.title.localeCompare(b.title));
  else list.sort((a, b) => (state.sort === "oldest" ? a._date - b._date : b._date - a._date) || a._i - b._i);
  return list;
}

function stackLine(p, max = 3) {
  const t = p.technologies;
  if (!t.length) return "";
  return S.esc(t.slice(0, max).join(" · ")) + (t.length > max ? ` <i>+${t.length - max}</i>` : "");
}

function card(p) {
  return `
    <a class="card" href="project.html?slug=${encodeURIComponent(p.slug)}" style="--tilt:${S.tilt(p.slug)}deg">
      <span class="tape"></span>
      <div class="card-img"><img src="${S.esc(S.url(p.coverImage))}" alt="" loading="lazy"></div>
      <div class="card-body">
        <div class="card-meta">
          <span class="type">${S.esc(S.typeLabel(p.type))}</span>
          <span class="status s-${S.esc(p.status)}">${S.esc(S.statusLabel(p.status))}</span>
        </div>
        <h3>${S.esc(p.title)}</h3>
        <p class="desc">${S.esc(S.plain(p.description))}</p>
        <div class="card-foot">
          <span>${S.date(p.date)}</span>
          <span class="stack-line">${stackLine(p)}</span>
        </div>
      </div>
    </a>`;
}

function columnsFor(width) {
  if (width < 640) return 1;
  if (width < 1000) return 2;
  return 3;
}

function board(list) {
  columnCount = columnsFor(window.innerWidth);
  const wrap = document.createElement("div");
  wrap.className = "board";
  wrap.style.setProperty("--cols", columnCount);
  const cols = Array.from({ length: columnCount }, () => {
    const c = document.createElement("div");
    c.className = "board-col";
    wrap.appendChild(c);
    return c;
  });
  $("results").replaceChildren(wrap);
  list.forEach((p, i) => {
    const shortest = cols.reduce((a, b) => (b.offsetHeight < a.offsetHeight ? b : a));
    shortest.insertAdjacentHTML("beforeend", card(p));
    shortest.lastElementChild.style.animationDelay = `${Math.min(i, 9) * 60}ms`;
  });
}

function timeline(list) {
  const byYear = new Map();
  list.forEach((p) => {
    const y = S.year(p.date);
    if (!byYear.has(y)) byYear.set(y, []);
    byYear.get(y).push(p);
  });
  $("results").innerHTML = `<div class="timeline">${[...byYear]
    .map(
      ([y, items]) => `
      <section class="tl-year">
        <h3 class="tl-label"><span>${y}</span><i>${items.length} ${items.length === 1 ? "thing" : "things"}</i></h3>
        <ol>
          ${items
            .map(
              (p) => `
            <li>
              <a href="project.html?slug=${encodeURIComponent(p.slug)}">
                <time>${S.date(p.date).split(" ")[0]}</time>
                <img src="${S.esc(S.url(p.coverImage))}" alt="" loading="lazy">
                <div>
                  <strong>${S.esc(p.title)}</strong>
                  <p>${S.esc(S.plain(p.description))}</p>
                </div>
                <span class="type">${S.esc(S.typeLabel(p.type))}</span>
              </a>
            </li>`
            )
            .join("")}
        </ol>
      </section>`
    )
    .join("")}</div>`;
}

function linkIcons(p) {
  const out = [];
  const live = S.url(p.live);
  const code = S.url(p.github);
  if (live) out.push(`<a href="${S.esc(live)}" target="_blank" rel="noopener" aria-label="Open ${S.esc(p.title)}">live ↗</a>`);
  if (code) out.push(`<a href="${S.esc(code)}" target="_blank" rel="noopener" aria-label="${S.esc(p.title)} on GitHub">code ↗</a>`);
  return out.join("");
}

function listView(list) {
  $("results").innerHTML = `
    <div class="index-table" role="table">
      <div class="it-row it-head" role="row">
        <span role="columnheader">Date</span><span role="columnheader">Project</span><span role="columnheader">Type</span><span role="columnheader">Built with</span><span role="columnheader">Links</span>
      </div>
      ${list
        .map(
          (p) => `
        <div class="it-row" role="row">
          <span class="it-date">${S.date(p.date)}</span>
          <a class="it-title" href="project.html?slug=${encodeURIComponent(p.slug)}">${S.esc(p.title)}<span class="status-dot s-${S.esc(p.status)}" title="${S.esc(S.statusLabel(p.status))}"></span></a>
          <span class="it-type">${S.esc(S.typeLabel(p.type))}</span>
          <span class="it-stack">${stackLine(p, 4)}</span>
          <span class="it-links">${linkIcons(p)}</span>
        </div>`
        )
        .join("")}
    </div>`;
}

function render() {
  const list = filtered();
  $("resultCount").innerHTML = hasFilters()
    ? `${list.length} of ${projects.length} · <button type="button" id="clearAll">clear filters</button>`
    : `${projects.length} entries`;
  document.querySelectorAll(".views button").forEach((b) => b.setAttribute("aria-selected", b.dataset.view === state.view));
  $("sortSelect").value = state.sort;
  chips();

  if (!list.length) {
    $("results").innerHTML = `<div class="empty"><p class="hand">nothing in here yet…</p><button type="button" class="btn" id="clearEmpty">Clear filters</button></div>`;
  } else if (state.view === "timeline") timeline(list);
  else if (state.view === "list") listView(list);
  else board(list);
  writeUrl();
}

function clearFilters() {
  Object.assign(state, { q: "", type: "all", stack: [], status: "all" });
  $("searchInput").value = "";
  render();
}

function bind() {
  let t;
  $("searchInput").value = state.q;
  $("searchInput").addEventListener("input", (e) => {
    clearTimeout(t);
    t = setTimeout(() => {
      state.q = e.target.value;
      render();
    }, 120);
  });
  $("sortSelect").addEventListener("change", (e) => {
    state.sort = e.target.value;
    render();
  });
  document.querySelector(".views").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]");
    if (!b) return;
    state.view = b.dataset.view;
    render();
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("#clearAll, #clearEmpty")) return clearFilters();
    if (e.target.closest("#moreType")) {
      state.moreType = !state.moreType;
      return chips();
    }
    if (e.target.closest("#moreStack")) {
      state.moreStack = !state.moreStack;
      return chips();
    }
    const c = e.target.closest(".chip[data-group]");
    if (!c) return;
    const { group, value } = c.dataset;
    if (group === "type") state.type = value;
    if (group === "status") state.status = value;
    if (group === "stack") state.stack = state.stack.includes(value) ? state.stack.filter((x) => x !== value) : [...state.stack, value];
    render();
  });
  document.addEventListener("keydown", (e) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (e.key === "/" && !typing) {
      e.preventDefault();
      $("searchInput").focus();
    } else if (e.key === "Escape" && document.activeElement === $("searchInput")) {
      $("searchInput").value = "";
      state.q = "";
      render();
      $("searchInput").blur();
    }
  });
  $("surpriseBtn").addEventListener("click", () => {
    const p = projects[Math.floor(Math.random() * projects.length)];
    location.href = `project.html?slug=${encodeURIComponent(p.slug)}`;
  });
  let rt;
  window.addEventListener("resize", () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      if (state.view === "board" && columnsFor(window.innerWidth) !== columnCount) render();
    }, 150);
  });
}

readUrl();
$("results").innerHTML = `<div class="board">${'<div class="board-col"><div class="card skeleton"></div></div>'.repeat(3)}</div>`;
S.load()
  .then((list) => {
    projects = list;
    stats();
    collage();
    bind();
    render();
  })
  .catch(() => {
    $("results").innerHTML = `<div class="empty"><p class="hand">couldn't load the scrapbook. try refreshing?</p></div>`;
  });
