const S = window.Scrapbook;
const OWNER = "hridhaan-s";
const REPO = "scrapbook";
const BRANCH = "main";
const PROJECTS_PATH = "Data/projects.json";
const DRAFTS_PATH = "Data/drafts.json";
const TOKEN_KEY = "scrapbook-admin-token";
const FIELD_ORDER = ["id", "title", "slug", "description", "story", "impact", "date", "status", "type", "github", "live", "featured", "coverImage", "technologies", "skills", "tags", "gallery", "hackatime", "hackatimeSeconds"];

const $ = (id) => document.getElementById(id);
const db = { projects: [], drafts: { watchSince: "", drafts: [], ignored: [] }, repos: [], hack: [], languages: {} };
const ui = { tab: "inbox", filter: "" };
const ed = { entry: null, origSlug: null, source: null, repo: null, lists: {}, hack: new Set(), uploads: new Map(), dirty: false };

let token = "";
try { token = localStorage.getItem(TOKEN_KEY) || ""; } catch (e) {}

function toast(msg, ms = 2600) {
  const t = $("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), ms);
}

async function gh(path, opts = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...opts,
    headers: {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      Authorization: `Bearer ${token}`,
      ...(opts.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (res.status === 404 && opts.allow404) return null;
  if (!res.ok) {
    let msg = `${res.status}`;
    try { msg += ` ${(await res.json()).message}`; } catch (e) {}
    const err = new Error(`GitHub said: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

function decode(b64) {
  const bin = atob(b64.replace(/\n/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

const IMAGE_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/avif": "avif" };

async function headSha() {
  const ref = await gh(`/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}?t=${Date.now()}`);
  return ref.object.sha;
}

async function readJson(path, fallback, ref = BRANCH) {
  const f = await gh(`/repos/${OWNER}/${REPO}/contents/${path}?ref=${ref}&t=${Date.now()}`, { allow404: true });
  if (!f) return fallback;
  return JSON.parse(decode(f.content));
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1]);
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

async function commit(files, message, head) {
  const base = await gh(`/repos/${OWNER}/${REPO}/git/commits/${head}`);
  const tree = [];
  for (const f of files) {
    if (f.file) {
      const blob = await gh(`/repos/${OWNER}/${REPO}/git/blobs`, {
        method: "POST",
        body: JSON.stringify({ content: await fileToBase64(f.file), encoding: "base64" }),
      });
      tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
    } else {
      tree.push({ path: f.path, mode: "100644", type: "blob", content: f.content });
    }
  }
  const newTree = await gh(`/repos/${OWNER}/${REPO}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: base.tree.sha, tree }) });
  const c = await gh(`/repos/${OWNER}/${REPO}/git/commits`, { method: "POST", body: JSON.stringify({ message, tree: newTree.sha, parents: [head] }) });
  try {
    await gh(`/repos/${OWNER}/${REPO}/git/refs/heads/${BRANCH}`, { method: "PATCH", body: JSON.stringify({ sha: c.sha, force: false }) });
  } catch (err) {
    if (err.status === 422) throw new Error("The repo changed while you were saving (maybe an edit on GitHub). Nothing was overwritten. Hit save again.");
    throw err;
  }
}

const json = (v) => JSON.stringify(v, null, 2) + "\n";

function repoKey(url) {
  const m = String(url || "").toLowerCase().match(/github\.com\/([^/\s]+)\/([^/\s#?]+)/);
  return m ? `${m[1]}/${m[2].replace(/\.git$/, "")}` : "";
}

function norm(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function slugify(s) {
  return String(s || "").toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

const ACRONYMS = { ai: "AI", ui: "UI", api: "API", ysws: "YSWS", pcb: "PCB", cli: "CLI", os: "OS", pc: "PC", gpt: "GPT", esp: "ESP", it: "IT", hq: "HQ", osint: "OSINT" };

function prettyName(name) {
  return name
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map((w) => ACRONYMS[w.toLowerCase()] || w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function fmtSeconds(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h}h ${m}m` : `${m}m`;
}

function asset(src) {
  if (!src) return "";
  if (ed.uploads.has(src)) return ed.uploads.get(src).url;
  const safe = S.url(src);
  if (!safe) return "";
  return /^https?:/i.test(safe) ? safe : `../${safe}`;
}

function known() {
  const keys = new Set();
  [...db.projects, ...db.drafts.drafts].forEach((p) => {
    const k = repoKey(p.github);
    if (k) keys.add(k);
    if (p.repo) keys.add(`${OWNER}/${p.repo}`.toLowerCase());
  });
  return keys;
}

function candidates() {
  const k = known();
  return db.repos.filter((r) => !k.has(r.full_name.toLowerCase()) && r.name.toLowerCase() !== REPO);
}

function split() {
  const since = db.drafts.watchSince || "1970-01-01";
  const ignored = new Set(db.drafts.ignored.map((x) => x.toLowerCase()));
  const c = candidates();
  return {
    inbox: c.filter((r) => !ignored.has(r.name.toLowerCase()) && r.created_at.slice(0, 10) >= since),
    older: c.filter((r) => !ignored.has(r.name.toLowerCase()) && r.created_at.slice(0, 10) < since),
    hidden: c.filter((r) => ignored.has(r.name.toLowerCase())),
  };
}

async function loadAll() {
  $("list").innerHTML = `<p class="hand muted-note">fetching your stuff…</p>`;
  const [projects, drafts, repos, hack] = await Promise.all([
    readJson(PROJECTS_PATH, []),
    readJson(DRAFTS_PATH, { watchSince: new Date().toISOString().slice(0, 10), drafts: [], ignored: [] }),
    gh(`/users/${OWNER}/repos?per_page=100&type=owner&sort=created`).catch(() => []),
    fetch(`https://hackatime.hackclub.com/api/v1/users/${S.hackatimeUser}/stats?features=projects`)
      .then((r) => r.json())
      .then((j) => (j.data && j.data.projects) || [])
      .catch(() => []),
  ]);
  db.projects = projects;
  db.drafts = { watchSince: drafts.watchSince || "", drafts: drafts.drafts || [], ignored: drafts.ignored || [] };
  db.repos = repos;
  db.hack = hack.filter((p) => p.name && p.total_seconds > 0).sort((a, b) => b.total_seconds - a.total_seconds);
  renderDash();
}

function renderDash() {
  const s = split();
  const counts = { inbox: s.inbox.length, drafts: db.drafts.drafts.length, published: db.projects.length, older: s.older.length, hidden: s.hidden.length };
  $("countInbox").textContent = counts.inbox || "";
  $("countDrafts").textContent = counts.drafts || "";
  $("countPublished").textContent = counts.published;
  $("countOlder").textContent = counts.older || "";
  $("countHidden").textContent = counts.hidden || "";
  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === ui.tab));
  $("greeting").textContent = counts.inbox
    ? `${counts.inbox} new repo${counts.inbox === 1 ? "" : "s"} waiting to be written up ↓`
    : counts.drafts
    ? `${counts.drafts} draft${counts.drafts === 1 ? "" : "s"} on the desk`
    : "all caught up. go build something.";

  const q = ui.filter.toLowerCase();
  const match = (...xs) => !q || xs.join(" ").toLowerCase().includes(q);
  let html = "";

  if (ui.tab === "inbox" || ui.tab === "older" || ui.tab === "hidden") {
    const list = s[ui.tab].filter((r) => match(r.name, r.description));
    html = list
      .map(
        (r) => `
      <div class="row">
        <div class="row-thumb repo-thumb"><span>${S.esc(r.name.slice(0, 2))}</span></div>
        <div class="row-main">
          <strong>${S.esc(prettyName(r.name))}</strong>
          <p>${S.esc(r.description || "no description on GitHub")}</p>
          <div class="row-meta">
            <span>${S.date(r.created_at.slice(0, 10), true)}</span>
            ${r.language ? `<span>${S.esc(r.language)}</span>` : ""}
            ${r.fork ? `<span>fork</span>` : ""}
            ${r.archived ? `<span>archived</span>` : ""}
            <a href="${S.esc(r.html_url)}" target="_blank" rel="noopener">repo ↗</a>
          </div>
        </div>
        <div class="row-actions">
          ${ui.tab === "hidden"
            ? `<button type="button" class="btn btn-ghost" data-act="unhide" data-repo="${S.esc(r.name)}">Unhide</button>`
            : `<button type="button" class="btn btn-ghost" data-act="hide" data-repo="${S.esc(r.name)}">Hide</button>`}
          <button type="button" class="btn btn-ink" data-act="fromRepo" data-repo="${S.esc(r.name)}">Write it up →</button>
        </div>
      </div>`
      )
      .join("");
    if (!list.length) {
      html = `<p class="hand muted-note">${
        ui.tab === "inbox"
          ? `no new repos since ${S.date(db.drafts.watchSince, true)}. older ones live in “Older repos”.`
          : ui.tab === "older"
          ? "nothing here."
          : "nothing hidden."
      }</p>`;
    }
  } else {
    const isDraft = ui.tab === "drafts";
    const list = (isDraft ? db.drafts.drafts : [...db.projects].sort((a, b) => String(b.date).localeCompare(String(a.date)))).filter((p) =>
      match(p.title, p.description, p.type)
    );
    html = list
      .map(
        (p) => `
      <div class="row">
        <div class="row-thumb">${p.coverImage ? `<img src="${S.esc(asset(p.coverImage))}" alt="" loading="lazy">` : ""}</div>
        <div class="row-main">
          <strong>${S.esc(p.title || "untitled")}</strong>
          <p>${S.esc(S.plain(p.description))}</p>
          <div class="row-meta">
            <span>${S.esc(S.typeLabel(p.type))}</span>
            <span>${S.date(p.date, true)}</span>
            <span class="status s-${S.esc(p.status)}">${S.esc(S.statusLabel(p.status))}</span>
            ${p.hackatimeSeconds ? `<span>⏱ ${fmtSeconds(p.hackatimeSeconds)}</span>` : ""}
            ${isDraft ? "" : `<a href="../project.html?slug=${encodeURIComponent(p.slug)}" target="_blank" rel="noopener">page ↗</a>`}
          </div>
        </div>
        <div class="row-actions">
          <button type="button" class="btn ${isDraft ? "btn-ink" : ""}" data-act="${isDraft ? "editDraft" : "editPublished"}" data-slug="${S.esc(p.slug)}">Edit</button>
        </div>
      </div>`
      )
      .join("");
    if (!list.length) html = `<p class="hand muted-note">${isDraft ? "no drafts. pull one in from GitHub or start a new entry." : "nothing published yet."}</p>`;
  }
  $("list").innerHTML = html;
}

function suggestHack(name) {
  const n = norm(name);
  if (!n) return [];
  const exact = db.hack.filter((h) => norm(h.name) === n);
  if (exact.length) return exact.map((h) => h.name);
  return db.hack.filter((h) => n.length > 3 && (norm(h.name).includes(n) || n.includes(norm(h.name)))).slice(0, 2).map((h) => h.name);
}

async function entryFromRepo(name) {
  const r = db.repos.find((x) => x.name === name);
  let langs = [];
  try {
    langs = Object.keys(await gh(`/repos/${OWNER}/${name}/languages`));
  } catch (e) {}
  const hack = suggestHack(name);
  return {
    title: prettyName(name),
    slug: slugify(name),
    description: r.description || "",
    story: "",
    impact: [],
    date: r.created_at.slice(0, 10),
    status: r.archived ? "archived" : "active",
    type: "web-app",
    github: r.html_url,
    live: r.homepage || "",
    featured: false,
    coverImage: `https://opengraph.githubassets.com/1/${OWNER}/${name}`,
    technologies: langs,
    skills: [],
    tags: (r.topics || []).slice(0, 8),
    gallery: [],
    hackatime: hack,
    repo: name,
  };
}

function blankEntry() {
  return {
    title: "",
    slug: "",
    description: "",
    story: "",
    impact: [],
    date: new Date().toISOString().slice(0, 10),
    status: "active",
    type: "web-app",
    github: "",
    live: "",
    featured: false,
    coverImage: "",
    technologies: [],
    skills: [],
    tags: [],
    gallery: [],
    hackatime: [],
  };
}

function show(view) {
  $("gate").hidden = view !== "gate";
  $("dash").hidden = view !== "dash";
  $("editor").hidden = view !== "editor";
  $("signOut").hidden = view === "gate";
  window.scrollTo(0, 0);
}

function fillOptions() {
  const all = [...db.projects, ...db.drafts.drafts];
  const uniq = (fn) => [...new Set(all.flatMap(fn).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  $("typeOptions").innerHTML = uniq((p) => [p.type]).map((t) => `<option value="${S.esc(t)}">`).join("");
  ["technologies", "skills", "tags"].forEach((k) => {
    $(`opt-${k}`).innerHTML = uniq((p) => p[k] || []).map((t) => `<option value="${S.esc(t)}">`).join("");
  });
}

function openEditor(entry, source) {
  ed.entry = JSON.parse(JSON.stringify(entry));
  ed.origSlug = source === "new" || source === "repo" ? null : entry.slug;
  ed.source = source;
  ed.repo = entry.repo || null;
  ed.hack = new Set(entry.hackatime || []);
  ed.uploads = new Map();
  ed.dirty = source === "repo";
  ed.slugTouched = !!entry.slug && source !== "new";
  fillOptions();

  const f = $("entryForm").elements;
  f.title.value = entry.title || "";
  f.slug.value = entry.slug || "";
  f.date.value = entry.date || "";
  f.type.value = entry.type || "";
  f.status.value = entry.status || "active";
  f.featured.checked = !!entry.featured;
  f.description.value = entry.description || "";
  f.story.value = entry.story || "";
  f.impact.value = (entry.impact || []).join("\n");
  f.github.value = entry.github || "";
  f.live.value = entry.live || "";
  f.coverImage.value = entry.coverImage || "";
  f.gallery.value = (entry.gallery || []).join("\n");
  document.querySelectorAll(".tokens").forEach((el) => {
    ed.lists[el.dataset.list] = (entry[el.dataset.list] || []).slice();
    renderTokens(el);
  });

  const label = { repo: "new from GitHub", new: "new entry", draft: "draft", published: "published" }[source];
  $("editorState").innerHTML = `<span class="type">${label}</span>${ed.repo ? ` <a href="https://github.com/${OWNER}/${S.esc(ed.repo)}" target="_blank" rel="noopener">${S.esc(ed.repo)} ↗</a>` : ""}`;
  const btn = (act, text, cls = "") => `<button type="button" class="btn ${cls}" data-eact="${act}">${text}</button>`;
  $("editorActions").innerHTML =
    source === "published"
      ? btn("unpublish", "Move to drafts", "btn-ghost") + btn("savePublished", "Save changes", "btn-ink")
      : (source === "draft" ? btn("deleteDraft", "Delete draft", "btn-ghost danger") : "") + btn("saveDraft", "Save draft") + btn("publish", "Publish", "btn-ink");

  $("hackSearch").value = "";
  renderHack();
  renderCover();
  renderGallery();
  renderPreview();
  show("editor");
  f.title.focus();
}

function renderTokens(el) {
  const key = el.dataset.list;
  el.innerHTML =
    ed.lists[key].map((t, i) => `<span class="token">${S.esc(t)}<button type="button" data-rm="${i}" aria-label="Remove ${S.esc(t)}">×</button></span>`).join("") +
    `<input type="text" list="opt-${key}" placeholder="add…" aria-label="Add to ${key}">`;
}

function addToken(el, value) {
  const key = el.dataset.list;
  value.split(",").map((v) => v.trim()).filter(Boolean).forEach((v) => {
    if (!ed.lists[key].some((x) => x.toLowerCase() === v.toLowerCase())) ed.lists[key].push(v);
  });
  renderTokens(el);
  el.querySelector("input").focus();
  markDirty();
}

function renderHack() {
  const q = $("hackSearch").value.trim().toLowerCase();
  const selected = db.hack.filter((h) => ed.hack.has(h.name));
  const missing = [...ed.hack].filter((n) => !db.hack.some((h) => h.name === n));
  const rest = db.hack.filter((h) => !ed.hack.has(h.name) && (!q || h.name.toLowerCase().includes(q)));
  const max = db.hack[0] ? db.hack[0].total_seconds : 1;
  const row = (h, on) => `
    <label class="hack-row${on ? " on" : ""}">
      <input type="checkbox" data-hack="${S.esc(h.name)}" ${on ? "checked" : ""}>
      <span class="hack-name">${S.esc(h.name)}</span>
      <span class="hack-time">${fmtSeconds(h.total_seconds)}</span>
      <span class="hack-bar" style="--w:${Math.max(2, (h.total_seconds / max) * 100)}%"></span>
    </label>`;
  $("hackList").innerHTML =
    selected.map((h) => row(h, true)).join("") +
    missing.map((n) => row({ name: n, total_seconds: 0 }, true)).join("") +
    (selected.length || missing.length ? `<div class="hack-sep"></div>` : "") +
    (rest.length ? rest.map((h) => row(h, false)).join("") : `<p class="muted-small">${db.hack.length ? "no matches" : "couldn't reach Hackatime"}</p>`);
  const total = selected.reduce((a, h) => a + h.total_seconds, 0);
  $("hackTotal").innerHTML = ed.hack.size ? `<b>${fmtSeconds(total)}</b> across ${ed.hack.size} project${ed.hack.size === 1 ? "" : "s"}` : "nothing linked yet";
}

function hackSeconds() {
  return db.hack.filter((h) => ed.hack.has(h.name)).reduce((a, h) => a + h.total_seconds, 0);
}

function renderCover() {
  const src = $("entryForm").elements.coverImage.value.trim();
  $("coverPreview").innerHTML = src ? `<img src="${S.esc(asset(src))}" alt="">` : `<span class="hand">no cover yet</span>`;
}

function galleryList() {
  return $("entryForm").elements.gallery.value.split("\n").map((s) => s.trim()).filter(Boolean);
}

function renderGallery() {
  $("galleryThumbs").innerHTML = galleryList()
    .map((src, i) => `<figure><img src="${S.esc(asset(src))}" alt=""><button type="button" data-grm="${i}" aria-label="Remove image">×</button></figure>`)
    .join("");
}

function collect() {
  const f = $("entryForm").elements;
  const base = { ...ed.entry };
  delete base.repo;
  const e = {
    ...base,
    id: f.slug.value.trim(),
    title: f.title.value.trim(),
    slug: f.slug.value.trim(),
    description: f.description.value.trim(),
    story: f.story.value.trim(),
    impact: f.impact.value.split("\n").map((s) => s.trim()).filter(Boolean),
    date: f.date.value,
    status: f.status.value,
    type: f.type.value.trim(),
    github: f.github.value.trim(),
    live: f.live.value.trim(),
    featured: f.featured.checked,
    coverImage: f.coverImage.value.trim(),
    technologies: ed.lists.technologies.slice(),
    skills: ed.lists.skills.slice(),
    tags: ed.lists.tags.slice(),
    gallery: galleryList(),
    hackatime: [...ed.hack],
    hackatimeSeconds: hackSeconds(),
  };
  if (!e.hackatime.length) {
    delete e.hackatime;
    delete e.hackatimeSeconds;
  }
  const ordered = {};
  FIELD_ORDER.forEach((k) => k in e && (ordered[k] = e[k]));
  Object.keys(e).forEach((k) => !(k in ordered) && (ordered[k] = e[k]));
  return ordered;
}

function renderPreview() {
  const p = collect();
  const tech = p.technologies || [];
  $("cardPreview").innerHTML = `
    <div class="card" style="--tilt:${S.tilt(p.slug || "x")}deg">
      <span class="tape"></span>
      <div class="card-img">${p.coverImage ? `<img src="${S.esc(asset(p.coverImage))}" alt="">` : ""}</div>
      <div class="card-body">
        <div class="card-meta"><span class="type">${S.esc(S.typeLabel(p.type))}</span><span class="status s-${S.esc(p.status)}">${S.esc(S.statusLabel(p.status))}</span></div>
        <h3>${S.esc(p.title || "Untitled")}</h3>
        <p class="desc">${S.esc(S.plain(p.description) || "a short description goes here")}</p>
        <div class="card-foot"><span>${S.date(p.date)}</span><span class="stack-line">${S.esc(tech.slice(0, 3).join(" · "))}${tech.length > 3 ? ` <i>+${tech.length - 3}</i>` : ""}</span></div>
      </div>
    </div>`;
}

function validate(p) {
  if (!p.title) return "Give it a title.";
  if (!/^[a-z0-9-]+$/.test(p.slug)) return "Slug can only have lowercase letters, numbers and dashes.";
  if (!p.date) return "Pick a date.";
  if (!p.type) return "Pick a type.";
  if (!p.description) return "Write a short description.";
  for (const [label, v] of [["GitHub link", p.github], ["Live link", p.live], ["Cover image", p.coverImage]]) {
    if (v && !S.url(v)) return `${label} has to start with https://`;
  }
  if ((p.gallery || []).some((g) => !S.url(g))) return "Every gallery link has to start with https://";
  return "";
}

function slugTaken(slug, projects, drafts) {
  return [...projects, ...drafts].some((x) => x.slug === slug && x.slug !== ed.origSlug);
}

function stagedFiles(p) {
  const used = new Set([p.coverImage, ...(p.gallery || [])]);
  return [...ed.uploads].filter(([path]) => used.has(path)).map(([path, u]) => ({ path, file: u.file }));
}

function markDirty() {
  ed.dirty = true;
  renderPreview();
}

async function runSave(kind) {
  const p = collect();
  const problem = validate(p);
  if (problem) return toast(problem);
  const buttons = $("editorActions").querySelectorAll("button");
  buttons.forEach((b) => (b.disabled = true));
  toast("Saving to GitHub…", 20000);
  try {
    const head = await headSha();
    const [projects, draftsDoc] = await Promise.all([readJson(PROJECTS_PATH, [], head), readJson(DRAFTS_PATH, { watchSince: db.drafts.watchSince, drafts: [], ignored: [] }, head)]);
    draftsDoc.drafts = draftsDoc.drafts || [];
    draftsDoc.ignored = draftsDoc.ignored || [];
    if (slugTaken(p.slug, projects, draftsDoc.drafts)) throw new Error(`Another entry already uses the slug “${p.slug}”.`);
    const without = (list) => list.filter((x) => x.slug !== ed.origSlug && x.slug !== p.slug);
    const files = stagedFiles(p);
    let msg = "";
    let after = "";

    if (kind === "saveDraft") {
      const d = { ...p };
      if (ed.repo) d.repo = ed.repo;
      draftsDoc.drafts = [d, ...without(draftsDoc.drafts)];
      files.push({ path: DRAFTS_PATH, content: json(draftsDoc) });
      msg = `Draft: ${p.title}`;
      after = "drafts";
    } else if (kind === "publish" || kind === "savePublished") {
      const i = projects.findIndex((x) => x.slug === ed.origSlug || x.slug === p.slug);
      if (i >= 0) projects[i] = p;
      else projects.unshift(p);
      draftsDoc.drafts = without(draftsDoc.drafts);
      files.push({ path: PROJECTS_PATH, content: json(projects) });
      if (kind === "publish") files.push({ path: DRAFTS_PATH, content: json(draftsDoc) });
      msg = kind === "publish" ? `Publish ${p.title}` : `Update ${p.title}`;
      after = "published";
    } else if (kind === "unpublish") {
      const rest = projects.filter((x) => x.slug !== ed.origSlug);
      draftsDoc.drafts = [p, ...without(draftsDoc.drafts)];
      files.push({ path: PROJECTS_PATH, content: json(rest) }, { path: DRAFTS_PATH, content: json(draftsDoc) });
      msg = `Unpublish ${p.title}`;
      after = "drafts";
    } else if (kind === "deleteDraft") {
      draftsDoc.drafts = draftsDoc.drafts.filter((x) => x.slug !== ed.origSlug);
      files.length = 0;
      files.push({ path: DRAFTS_PATH, content: json(draftsDoc) });
      msg = `Delete draft ${p.title}`;
      after = "drafts";
    }

    await commit(files, msg, head);
    ed.dirty = false;
    ui.tab = after;
    toast(after === "published" ? "Published. Vercel is redeploying, live in about a minute." : "Saved.", 4000);
    show("dash");
    await loadAll();
  } catch (err) {
    toast(err.message, 6000);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

async function setIgnored(name, hide) {
  toast("Saving…", 20000);
  try {
    const head = await headSha();
    const doc = await readJson(DRAFTS_PATH, { watchSince: db.drafts.watchSince, drafts: [], ignored: [] }, head);
    doc.ignored = (doc.ignored || []).filter((x) => x.toLowerCase() !== name.toLowerCase());
    if (hide) doc.ignored.push(name);
    await commit([{ path: DRAFTS_PATH, content: json(doc) }], `${hide ? "Hide" : "Unhide"} repo ${name}`, head);
    db.drafts.ignored = doc.ignored;
    renderDash();
    toast(hide ? `Hid ${name}.` : `${name} is back.`);
  } catch (err) {
    toast(err.message, 6000);
  }
}

function stageFile(file) {
  const ext = IMAGE_TYPES[file.type];
  if (!ext) return "";
  const slug = slugify($("entryForm").elements.slug.value) || "untitled";
  const base = file.name.toLowerCase().replace(/\.[^.]*$/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "image";
  const path = `uploads/${slug}/${Date.now().toString(36)}-${base}.${ext}`;
  ed.uploads.set(path, { file, url: URL.createObjectURL(file) });
  return path;
}

function bind() {
  $("gateForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    token = $("tokenInput").value.trim();
    $("gateError").textContent = "";
    if (!token.startsWith("github_pat_")) {
      token = "";
      $("gateError").textContent = "Use a fine-grained token (it starts with github_pat_). Classic tokens can reach every repo you own.";
      return;
    }
    try {
      const r = await gh(`/repos/${OWNER}/${REPO}`);
      if (!r.permissions || !r.permissions.push) throw new Error("That token can read the repo but can't write to it. Give it Contents: Read and write.");
      try { localStorage.setItem(TOKEN_KEY, token); } catch (err) {}
      $("tokenInput").value = "";
      show("dash");
      await loadAll();
    } catch (err) {
      token = "";
      $("gateError").textContent = err.status === 401 ? "GitHub didn't accept that token." : err.message;
    }
  });

  $("signOut").addEventListener("click", () => {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
    token = "";
    show("gate");
  });

  document.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b) return;
    ui.tab = b.dataset.tab;
    renderDash();
  });

  $("listSearch").addEventListener("input", (e) => {
    ui.filter = e.target.value;
    renderDash();
  });

  $("refreshBtn").addEventListener("click", () => loadAll().then(() => toast("Up to date.")));
  $("newBtn").addEventListener("click", () => openEditor(blankEntry(), "new"));

  $("list").addEventListener("click", async (e) => {
    const b = e.target.closest("button[data-act]");
    if (!b) return;
    const { act, repo, slug } = b.dataset;
    if (act === "hide") return setIgnored(repo, true);
    if (act === "unhide") return setIgnored(repo, false);
    if (act === "fromRepo") {
      b.disabled = true;
      const entry = await entryFromRepo(repo);
      b.disabled = false;
      return openEditor(entry, "repo");
    }
    if (act === "editDraft") return openEditor(db.drafts.drafts.find((p) => p.slug === slug), "draft");
    if (act === "editPublished") return openEditor(db.projects.find((p) => p.slug === slug), "published");
  });

  $("closeEditor").addEventListener("click", () => {
    if (ed.dirty && !window.confirm("Leave without saving?")) return;
    ed.dirty = false;
    show("dash");
  });

  $("editorActions").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-eact]");
    if (!b) return;
    const act = b.dataset.eact;
    if (act === "deleteDraft" && !window.confirm("Delete this draft for good?")) return;
    if (act === "unpublish" && !window.confirm("Take this off the public site and move it to drafts?")) return;
    runSave(act);
  });

  const formEl = $("entryForm");
  const form = formEl.elements;
  formEl.addEventListener("input", (e) => {
    if (e.target.name === "title" && !ed.slugTouched) form.slug.value = slugify(form.title.value);
    if (e.target.name === "slug") ed.slugTouched = true;
    if (e.target.name === "coverImage") renderCover();
    if (e.target.name === "gallery") renderGallery();
    if (e.target.closest(".tokens") || e.target.id === "hackSearch") return;
    markDirty();
  });
  formEl.addEventListener("change", (e) => {
    if (e.target.matches("input[type=checkbox][name=featured], select")) markDirty();
  });
  formEl.addEventListener("submit", (e) => e.preventDefault());

  document.querySelectorAll(".tokens").forEach((el) => {
    el.addEventListener("keydown", (e) => {
      const input = e.target.closest("input");
      if (!input) return;
      if ((e.key === "Enter" || e.key === ",") && input.value.trim()) {
        e.preventDefault();
        addToken(el, input.value);
      } else if (e.key === "Backspace" && !input.value && ed.lists[el.dataset.list].length) {
        ed.lists[el.dataset.list].pop();
        renderTokens(el);
        el.querySelector("input").focus();
        markDirty();
      }
    });
    el.addEventListener("change", (e) => {
      const input = e.target.closest("input");
      if (input && input.value.trim()) addToken(el, input.value);
    });
    el.addEventListener("click", (e) => {
      const rm = e.target.closest("button[data-rm]");
      if (rm) {
        ed.lists[el.dataset.list].splice(+rm.dataset.rm, 1);
        renderTokens(el);
        markDirty();
      } else if (e.target === el) el.querySelector("input").focus();
    });
  });

  $("hackSearch").addEventListener("input", renderHack);
  $("hackList").addEventListener("change", (e) => {
    const c = e.target.closest("input[data-hack]");
    if (!c) return;
    if (c.checked) ed.hack.add(c.dataset.hack);
    else ed.hack.delete(c.dataset.hack);
    renderHack();
    markDirty();
  });

  $("coverFile").addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return toast("That image is over 5 MB. Try a smaller one.");
    const path = stageFile(file);
    if (!path) return toast("Only PNG, JPG, GIF, WebP or AVIF images.");
    form.coverImage.value = path;
    e.target.value = "";
    renderCover();
    markDirty();
  });

  $("galleryFiles").addEventListener("change", (e) => {
    const files = [...e.target.files].filter((f) => f.size <= 5 * 1024 * 1024 && IMAGE_TYPES[f.type]);
    if (files.length < e.target.files.length) toast("Skipped files over 5 MB or not PNG, JPG, GIF, WebP or AVIF.");
    const paths = files.map(stageFile);
    form.gallery.value = [...galleryList(), ...paths].join("\n");
    e.target.value = "";
    renderGallery();
    markDirty();
  });

  $("galleryThumbs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-grm]");
    if (!b) return;
    const list = galleryList();
    list.splice(+b.dataset.grm, 1);
    form.gallery.value = list.join("\n");
    renderGallery();
    markDirty();
  });

  window.addEventListener("beforeunload", (e) => {
    if (ed.dirty && !$("editor").hidden) e.preventDefault();
  });
}

bind();
if (token) {
  show("dash");
  loadAll().catch((err) => {
    if (err.status === 401) {
      try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
      token = "";
      show("gate");
      $("gateError").textContent = "Your token expired or was revoked. Paste a new one.";
    } else {
      $("list").innerHTML = `<p class="hand muted-note">couldn't reach GitHub: ${S.esc(err.message)}</p>`;
    }
  });
} else {
  show("gate");
}
