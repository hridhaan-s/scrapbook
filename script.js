const S = window.Scrapbook;
const $ = (id) => document.getElementById(id);

const state = { q: "", type: "all", stack: "" };
let projects = [];
const TYPE_LINKS = 5;

function readUrl() {
  const p = new URLSearchParams(location.search);
  state.q = p.get("q") || "";
  state.type = p.get("type") || "all";
  state.stack = p.get("stack") || "";
}

function writeUrl() {
  const p = new URLSearchParams();
  if (state.q) p.set("q", state.q);
  if (state.type !== "all") p.set("type", state.type);
  if (state.stack) p.set("stack", state.stack);
  const qs = p.toString();
  history.replaceState(null, "", qs ? `?${qs}${location.hash}` : location.pathname + location.hash);
}

function hasFilters() {
  return state.q || state.type !== "all" || state.stack;
}

function card(p) {
  return `
    <a class="card project" href="project.html?slug=${encodeURIComponent(p.slug)}">
      <span class="project-img"><img src="${S.esc(S.url(p.coverImage))}" alt="" loading="lazy"></span>
      <h3>${S.esc(p.title)}</h3>
      <p class="desc">${S.esc(S.plain(p.description))}</p>
      <p class="project-tag"><span>${S.esc(S.typeLabel(p.type))} · ${S.date(p.date)}</span><span class="go">Explore →</span></p>
    </a>`;
}

function pinned() {
  const pins = projects.filter((p) => p.pinned);
  const picks = (pins.length ? pins : projects.filter((p) => p.featured || p.type === "flagship")).sort((a, b) => b._date - a._date).slice(0, pins.length ? 8 : 4);
  $("pinnedGrid").innerHTML = picks.map(card).join("");
  if (!picks.length) $("pinned").hidden = true;
}

function typeLinks() {
  const counts = new Map();
  projects.forEach((p) => counts.set(p.type, (counts.get(p.type) || 0) + 1));
  const top = [...counts].sort((a, b) => b[1] - a[1]).slice(0, TYPE_LINKS).map(([t]) => t);
  if (state.type !== "all" && !top.includes(state.type)) top.push(state.type);
  $("typeLinks").innerHTML = ["all", ...top]
    .map((t) => `<button type="button" data-type="${S.esc(t)}" aria-pressed="${state.type === t}" aria-selected="${state.type === t}">${t === "all" ? "All" : S.esc(S.typeLabel(t))}</button>`)
    .join("");
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  return projects
    .filter((p) => {
      if (state.type !== "all" && p.type !== state.type) return false;
      if (state.stack && !p.technologies.includes(state.stack)) return false;
      if (q) {
        const hay = [p.title, p.description, p.type, ...p.technologies, ...(p.skills || []), ...p.tags].join(" ").toLowerCase();
        return q.split(/\s+/).every((w) => hay.includes(w));
      }
      return true;
    })
    .sort((a, b) => b._date - a._date || a._i - b._i);
}

function links(p) {
  const out = [];
  const live = S.url(p.live);
  const code = S.url(p.github);
  if (live) out.push(`<a href="${S.esc(live)}" target="_blank" rel="noopener" aria-label="Open ${S.esc(p.title)}">Live</a>`);
  if (code) out.push(`<a href="${S.esc(code)}" target="_blank" rel="noopener" aria-label="${S.esc(p.title)} on GitHub">Code</a>`);
  return out.join("");
}

function row(p) {
  const cover = S.url(p.coverImage);
  return `
    <li class="pr">
      <a class="pr-main" href="project.html?slug=${encodeURIComponent(p.slug)}">
        <span class="pr-thumb">${cover ? `<img src="${S.esc(cover)}" alt="" loading="lazy">` : ""}</span>
        <span class="pr-text">
          <span class="pr-title"><span class="pr-name">${S.esc(p.title)}</span><span class="pr-arrow" aria-hidden="true">→</span><span class="it-type">${S.esc(S.typeLabel(p.type))}</span></span>
          <span class="pr-desc">${S.esc(S.plain(p.description))}</span>
        </span>
      </a>
      <span class="pr-side">
        <time>${S.date(p.date).split(" ")[0]}</time>
        <span class="it-links">${links(p)}</span>
      </span>
    </li>`;
}

function render() {
  const list = filtered();
  const label = state.stack ? `built with ${S.esc(state.stack)} · ` : "";
  $("resultCount").innerHTML = hasFilters()
    ? `${label}${list.length} of ${projects.length} · <button type="button" id="clearAll">clear</button>`
    : `${projects.length} total`;
  typeLinks();

  if (!list.length) {
    $("results").innerHTML = `<div class="empty"><p>Nothing matches that yet.</p><button type="button" class="text-btn" id="clearEmpty">Clear filters</button></div>`;
  } else {
    const byYear = new Map();
    list.forEach((p) => {
      const y = S.year(p.date);
      if (!byYear.has(y)) byYear.set(y, []);
      byYear.get(y).push(p);
    });
    $("results").innerHTML = [...byYear]
      .map(([y, items]) => `<section class="year-group"><div class="year-head"><h3>${y}</h3><span>${items.length}</span></div><ol class="index-list">${items.map(row).join("")}</ol></section>`)
      .join("");
  }
  writeUrl();
}

function glide() {
  const box = $("results");
  const g = document.createElement("span");
  g.className = "glide";
  g.setAttribute("aria-hidden", "true");
  let current = null;
  const place = () => {
    if (!current || !current.isConnected) return;
    const b = box.getBoundingClientRect();
    const r = current.getBoundingClientRect();
    g.style.transform = `translateY(${r.top - b.top}px)`;
    g.style.height = `${r.height}px`;
  };
  const ro = new ResizeObserver(place);
  box.addEventListener("mouseover", (e) => {
    const li = e.target.closest("li.pr");
    if (!li || li === current) return;
    if (!g.isConnected) box.prepend(g);
    if (current) ro.unobserve(current);
    const first = !g.classList.contains("on");
    current = li;
    ro.observe(li);
    if (first) {
      g.style.transition = "none";
      place();
      g.offsetHeight;
      g.style.transition = "";
    }
    place();
    g.classList.add("on");
  });
  box.addEventListener("mouseleave", () => {
    g.classList.remove("on");
    if (current) ro.unobserve(current);
    current = null;
  });
  new MutationObserver(() => {
    if (!g.isConnected) {
      g.classList.remove("on");
      current = null;
    }
  }).observe(box, { childList: true });
}

function clearFilters() {
  Object.assign(state, { q: "", type: "all", stack: "" });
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
  $("typeLinks").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-type]");
    if (!b) return;
    state.type = b.dataset.type;
    render();
  });
  document.addEventListener("click", (e) => {
    if (e.target.closest("#clearAll, #clearEmpty")) clearFilters();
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
}

readUrl();
S.load()
  .then((list) => {
    projects = list;
    pinned();
    bind();
    glide();
    render();
  })
  .catch(() => {
    $("results").innerHTML = `<div class="empty"><p>Couldn't load the scrapbook. Try refreshing?</p></div>`;
  });
