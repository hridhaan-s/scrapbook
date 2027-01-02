const RECORDS_PATH = "Data/experience.json";
const SITE_URL = "https://hridhaan.me/experience/";
const REC = {
  security: { path: "security-research", label: "advisory", result: "Severity" },
  openSource: { path: "open-source", label: "open source entry", result: "Result" },
};
const rec = { data: { security: [], openSource: [] }, kind: "security", orig: null, touched: false, dirty: false };
const ADVISORY = /github\.com\/([\w.-]+)\/([\w.-]+)\/security\/advisories\/(GHSA(?:-[a-z0-9]{4}){3})/i;

function isRecordTab(tab) {
  return Object.prototype.hasOwnProperty.call(REC, tab);
}

function fixRecords(d) {
  return { ...d, security: (d && d.security) || [], openSource: (d && d.openSource) || [] };
}

async function loadRecords() {
  rec.data = fixRecords(await readJson(RECORDS_PATH, {}));
}

function countRecords() {
  $("countSecurity").textContent = rec.data.security.length || "";
  $("countOpenSource").textContent = rec.data.openSource.length || "";
}

function recordLink(kind, x) {
  if (kind === "security") return `<a href="${SITE_URL}security-research/${encodeURIComponent(x.slug)}" target="_blank" rel="noopener">page ↗</a>`;
  return x.scrapbook ? `<a href="/project.html?slug=${encodeURIComponent(x.scrapbook)}" target="_blank" rel="noopener">scrapbook ↗</a>` : "<span>no link</span>";
}

function recordRows(kind, match) {
  const list = rec.data[kind].filter((x) => match(x.title, x.project, x.summary));
  if (!list.length) return `<p class="hand muted-note">nothing here yet. press New entry + to add one.</p>`;
  return list
    .map(
      (x) => `
    <div class="row rec">
      <div class="row-main">
        <strong>${S.esc(x.title)}</strong>
        ${x.summary ? `<p>${S.esc(x.summary)}</p>` : ""}
        <div class="row-meta">
          <span>${S.esc(x.project)}</span>
          <span>${S.esc(x.result)}</span>
          ${x.date ? `<span>${S.date(x.date, true)}</span>` : ""}
          ${recordLink(kind, x)}
        </div>
      </div>
      <div class="row-actions">
        <button type="button" class="btn btn-ghost" data-act="recUp" data-slug="${S.esc(x.slug)}" aria-label="Move ${S.esc(x.title)} up">↑</button>
        <button type="button" class="btn" data-act="recEdit" data-slug="${S.esc(x.slug)}">Edit</button>
      </div>
    </div>`
    )
    .join("");
}

function fillRecord(x) {
  const f = $("recordForm").elements;
  f.scrapbook.innerHTML =
    `<option value="">No link</option>` +
    [...db.projects].sort((a, b) => a.title.localeCompare(b.title)).map((p) => `<option value="${S.esc(p.slug)}">${S.esc(p.title)}</option>`).join("");
  f.scrapbook.value = x.scrapbook || "";
  ["title", "project", "slug", "date", "result", "summary", "details"].forEach((k) => (f[k].value = x[k] || ""));
  f.facts.value = (x.facts || []).map((p) => p.join(": ")).join("\n");
  f.links.value = (x.links || []).map((p) => p.join(" | ")).join("\n");
}

function openRecord(kind, x) {
  rec.kind = kind;
  rec.orig = x ? x.slug : null;
  rec.touched = !!x;
  rec.dirty = false;
  document.querySelectorAll("#recordForm [data-for]").forEach((el) => (el.hidden = el.dataset.for !== kind));
  $("advisoryUrl").value = "";
  $("recResultLabel").textContent = REC[kind].result;
  $("recState").innerHTML = `<span class="type">${x ? "editing" : "new"} ${REC[kind].label}</span>`;
  $("recDelete").hidden = !x;
  fillRecord(x || { date: new Date().toISOString().slice(0, 10) });
  show("recordEditor");
  $("recordForm").elements.title.focus();
}

function pairs(text, sep) {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(sep);
      return i < 0 ? [l, ""] : [l.slice(0, i).trim(), l.slice(i + sep.length).trim()];
    });
}

function collectRecord() {
  const f = $("recordForm").elements;
  const v = (k) => f[k].value.trim();
  if (rec.kind === "openSource") {
    return { slug: rec.orig || slugify(`${v("project")} ${v("title")}`), title: v("title"), project: v("project"), result: v("result"), scrapbook: f.scrapbook.value };
  }
  return {
    slug: v("slug"),
    title: v("title"),
    project: v("project"),
    date: v("date"),
    result: v("result"),
    summary: v("summary"),
    facts: pairs(f.facts.value, ":"),
    details: v("details"),
    links: pairs(f.links.value, "|"),
  };
}

function checkRecord(x) {
  if (!x.title) return "Give it a title.";
  if (!x.project) return "Which project is it for?";
  if (!/^[a-z0-9-]+$/.test(x.slug)) return "Slug can only have lowercase letters, numbers and dashes.";
  if (!x.result) return `Fill in ${REC[rec.kind].result.toLowerCase()}.`;
  if (rec.kind === "openSource") return "";
  if (!x.summary) return "Write the one-line summary.";
  if (x.facts.some((p) => !p[1])) return "Each fact needs a colon, like “Fixed in: 2.1.0”.";
  if (x.links.some((p) => !/^https:\/\//i.test(p[1]))) return "Each link should look like “Label | https://…”.";
  return "";
}

async function publicAdvisory(url) {
  const m = ADVISORY.exec(url);
  if (!m) throw new Error("That isn't a GitHub advisory link.");
  const path = `/repos/${m[1]}/${m[2]}/security-advisories/${m[3]}`;
  const r = await fetch(`https://api.github.com${path}`, { headers: { Accept: "application/vnd.github+json" } });
  if (r.status === 404) throw new Error(`${m[3]} isn't public yet. Keep it off the site until the maintainers publish it.`);
  let a = null;
  if (r.ok) a = await r.json();
  else if (r.status === 403 || r.status === 429) a = await gh(path, { allow404: true });
  if (!a) throw new Error(`Couldn't check ${m[3]} with GitHub (${r.status}). Nothing was saved. Try again in a while.`);
  if (a.state !== "published") throw new Error(`${m[3]} isn't published yet.`);
  return { ...a, project: m[2] };
}

async function pullAdvisory() {
  const b = $("advisoryBtn");
  b.disabled = true;
  try {
    const a = await publicAdvisory($("advisoryUrl").value.trim());
    const v = (a.vulnerabilities || [])[0] || {};
    const sev = a.severity === "medium" ? "moderate" : a.severity || "";
    const cvss = a.cvss && a.cvss.score;
    const title = a.summary || a.ghsa_id;
    fillRecord({
      title,
      project: a.project,
      slug: rec.orig || slugify(`${a.project} ${title}`).split("-").slice(0, 8).join("-"),
      date: (a.published_at || "").slice(0, 10),
      result: sev.charAt(0).toUpperCase() + sev.slice(1),
      summary: title,
      facts: [
        ["Advisory", a.ghsa_id],
        ["CVE", a.cve_id || "Requested"],
        ["Weakness", (a.cwe_ids || []).join(", ")],
        ["CVSS", cvss ? String(cvss) : ""],
        ["Affected", v.vulnerable_version_range || ""],
        ["Fixed in", v.patched_versions || ""],
      ].filter((p) => p[1]),
      details: a.description || "",
      links: [["Read the advisory", a.html_url]],
    });
    rec.touched = true;
    rec.dirty = true;
    toast("Filled in. Shorten it into your own words, then publish.", 5000);
  } catch (err) {
    toast(err.message, 6000);
  } finally {
    b.disabled = false;
  }
}

async function writeRecords(change, message) {
  const head = await headSha();
  const data = fixRecords(await readJson(RECORDS_PATH, {}, head));
  change(data);
  await commit([{ path: RECORDS_PATH, content: json(data) }], message, head);
  rec.data = data;
}

async function saveRecord() {
  const x = collectRecord();
  const problem = checkRecord(x);
  if (problem) return toast(problem);
  const { kind, orig } = rec;
  const buttons = $("recordEditor").querySelectorAll(".editor-actions button");
  buttons.forEach((b) => (b.disabled = true));
  toast("Saving to GitHub…", 20000);
  try {
    if (kind === "security") {
      const urls = x.links.map((p) => p[1]).filter((u) => ADVISORY.test(u));
      for (const u of urls) await publicAdvisory(u);
      if (!urls.length && !window.confirm("There is no GitHub advisory link, so I can't check this is public. Is it already published somewhere?")) {
        toast("Not saved.");
        return;
      }
    }
    await writeRecords((d) => {
      const list = d[kind];
      if (list.some((o) => o.slug === x.slug && o.slug !== orig)) throw new Error(`Another entry already uses the slug “${x.slug}”.`);
      const i = orig ? list.findIndex((o) => o.slug === orig) : -1;
      if (i >= 0) list[i] = { ...list[i], ...x };
      else list.unshift(x);
    }, `${orig ? "Update" : "Add"} ${x.title}`);
    rec.dirty = false;
    ui.tab = kind;
    show("dash");
    renderDash();
    toast("Published. It shows on hridhaan.me in a minute or two.", 4000);
  } catch (err) {
    toast(err.message, 6000);
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

async function deleteRecord() {
  if (!window.confirm("Delete this entry? Its link will stop working.")) return;
  const { kind, orig } = rec;
  toast("Deleting…", 20000);
  try {
    await writeRecords((d) => (d[kind] = d[kind].filter((o) => o.slug !== orig)), `Delete ${orig}`);
    rec.dirty = false;
    show("dash");
    renderDash();
    toast("Deleted.");
  } catch (err) {
    toast(err.message, 6000);
  }
}

async function moveRecordUp(kind, slug) {
  if (rec.data[kind].findIndex((o) => o.slug === slug) < 1) return toast("Already at the top.");
  toast("Moving…", 20000);
  try {
    await writeRecords((d) => {
      const list = d[kind];
      const i = list.findIndex((o) => o.slug === slug);
      if (i > 0) list.splice(i - 1, 0, list.splice(i, 1)[0]);
    }, `Reorder ${REC[kind].path}`);
    renderDash();
    toast("Moved up.");
  } catch (err) {
    toast(err.message, 6000);
  }
}

$("list").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act^=rec]");
  if (!b) return;
  if (b.dataset.act === "recUp") {
    b.disabled = true;
    moveRecordUp(ui.tab, b.dataset.slug).finally(() => (b.disabled = false));
  } else openRecord(ui.tab, rec.data[ui.tab].find((x) => x.slug === b.dataset.slug));
});

$("recordForm").addEventListener("input", (e) => {
  const f = $("recordForm").elements;
  if (e.target.id === "advisoryUrl") return;
  rec.dirty = true;
  if (e.target.name === "slug") rec.touched = true;
  if (!rec.touched && (e.target.name === "title" || e.target.name === "project")) f.slug.value = slugify(f.title.value);
});
$("recordForm").addEventListener("submit", (e) => e.preventDefault());
$("advisoryBtn").addEventListener("click", pullAdvisory);
$("recSave").addEventListener("click", saveRecord);
$("recDelete").addEventListener("click", deleteRecord);
$("closeRecord").addEventListener("click", () => {
  if (rec.dirty && !window.confirm("Leave without saving?")) return;
  rec.dirty = false;
  show("dash");
});
window.addEventListener("beforeunload", (e) => {
  if (rec.dirty && !$("recordEditor").hidden) e.preventDefault();
});
