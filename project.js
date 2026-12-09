const S = window.Scrapbook;
const page = document.getElementById("projectPage");
const slug = new URLSearchParams(location.search).get("slug");

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), 1800);
}

function related(p, all) {
  return all
    .filter((o) => o.slug !== p.slug)
    .map((o) => {
      let score = 0;
      o.tags.forEach((t) => p.tags.includes(t) && (score += 2));
      o.technologies.forEach((t) => p.technologies.includes(t) && t !== "HTML" && t !== "CSS" && (score += 1));
      if (o.type === p.type) score += 2;
      return { o, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.o._date - a.o._date)
    .slice(0, 3)
    .map((x) => x.o);
}

function miniCard(p) {
  return `
    <a class="mini" href="project.html?slug=${encodeURIComponent(p.slug)}">
      <img src="${S.esc(S.url(p.coverImage))}" alt="" loading="lazy">
      <span class="type">${S.esc(S.typeLabel(p.type))}</span>
      <strong>${S.esc(p.title)}</strong>
    </a>`;
}

function render(p, all) {
  const chrono = [...all].sort((a, b) => b._date - a._date || a._i - b._i);
  const idx = chrono.findIndex((x) => x.slug === p.slug);
  const newer = chrono[idx - 1];
  const older = chrono[idx + 1];
  const gallery = [...new Set((p.gallery || []).map(S.url).filter(Boolean))];
  const rel = related(p, all);

  document.title = `${p.title} — The Scrapbook`;
  const md = document.querySelector('meta[name="description"]');
  if (md) md.content = S.plain(p.description).slice(0, 160);

  const buttons = [
    S.url(p.live) && `<a class="btn btn-ink" href="${S.esc(S.url(p.live))}" target="_blank" rel="noopener">Visit ↗</a>`,
    S.url(p.github) && `<a class="btn" href="${S.esc(S.url(p.github))}" target="_blank" rel="noopener">Code on GitHub ↗</a>`,
    S.url(p.playable) && `<a class="btn" href="${S.esc(S.url(p.playable))}" target="_blank" rel="noopener">Project file ↗</a>`,
    `<button class="btn btn-ghost" type="button" id="copyLink">Copy link</button>`,
  ]
    .filter(Boolean)
    .join("");

  const tagLinks = (list, key) =>
    list.map((t) => `<a class="chip" href="index.html?${key}=${encodeURIComponent(t)}">${S.esc(t)}</a>`).join("");

  page.innerHTML = `
    <a class="back-link" href="index.html">← back to the index</a>

    <header class="entry-head">
      <div class="entry-meta">
        <span class="type">${S.esc(S.typeLabel(p.type))}</span>
        <span class="status s-${S.esc(p.status)}">${S.esc(S.statusLabel(p.status))}</span>
        <time datetime="${S.esc(p.date)}">${S.date(p.date, true)}</time>
      </div>
      <h1>${S.esc(p.title)}</h1>
      <div class="entry-lede">${S.paragraphs(p.description)}</div>
      <div class="entry-actions">${buttons}</div>
    </header>

    <figure class="entry-cover" style="--tilt:${S.tilt(p.slug) / 2}deg">
      <span class="tape"></span>
      <img src="${S.esc(S.url(p.coverImage))}" alt="${S.esc(p.title)} screenshot">
    </figure>

    <div class="entry-grid">
      <article class="entry-body">
        ${p.story ? `<h2>The story</h2><div class="prose">${S.paragraphs(p.story)}</div>` : ""}
        ${p.impact && p.impact.length ? `<h2>What came out of it</h2><ul class="impact">${p.impact.map((i) => `<li>${S.esc(i)}</li>`).join("")}</ul>` : ""}
        ${!p.story && !(p.impact && p.impact.length) ? `<p class="hand note">the full story for this one is still being written.</p>` : ""}
      </article>

      <aside class="entry-side">
        ${p.hackatime && p.hackatime.length ? `<div class="side-block hack-block"><h3>Time on Hackatime</h3><p class="hack-big" id="hackTime">${p.hackatimeSeconds ? S.duration(p.hackatimeSeconds) : "—"}</p><p class="side-text">tracked while building${p.hackatime.length > 1 ? ` across ${p.hackatime.length} Hackatime projects` : ""}</p></div>` : ""}
        ${p.technologies.length ? `<div class="side-block"><h3>Built with</h3><div class="chips">${tagLinks(p.technologies, "stack")}</div></div>` : ""}
        ${p.skills && p.skills.length ? `<div class="side-block"><h3>Also involved</h3><p class="side-text">${p.skills.map(S.esc).join(", ")}</p></div>` : ""}
        ${p.tags.length ? `<div class="side-block"><h3>Tags</h3><div class="chips">${p.tags.map((t) => `<a class="chip chip-tag" href="index.html?q=${encodeURIComponent(t)}">#${S.esc(t)}</a>`).join("")}</div></div>` : ""}
      </aside>
    </div>

    ${
      gallery.length
        ? `<section class="entry-gallery">
        <h2>Gallery <i>${gallery.length}</i></h2>
        <div class="gallery">
          ${gallery
            .map((src, i) => `<button type="button" class="shot" data-i="${i}" style="--tilt:${((i % 3) - 1) * 0.8}deg"><img src="${S.esc(src)}" alt="${S.esc(p.title)}, image ${i + 1}" loading="lazy"></button>`)
            .join("")}
        </div>
      </section>`
        : ""
    }

    ${rel.length ? `<section class="entry-related"><h2>If you liked this</h2><div class="mini-row">${rel.map(miniCard).join("")}</div></section>` : ""}

    <nav class="entry-pager" aria-label="More projects">
      ${newer ? `<a href="project.html?slug=${encodeURIComponent(newer.slug)}" class="pager-prev"><span>← newer</span><strong>${S.esc(newer.title)}</strong></a>` : "<span></span>"}
      ${older ? `<a href="project.html?slug=${encodeURIComponent(older.slug)}" class="pager-next"><span>older →</span><strong>${S.esc(older.title)}</strong></a>` : "<span></span>"}
    </nav>
  `;

  document.getElementById("copyLink").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast("Link copied");
    } catch (e) {
      toast("Couldn't copy, sorry");
    }
  });

  setupLightbox(gallery, p.title);
  liveHackatime(p);
}

function liveHackatime(p) {
  if (!p.hackatime || !p.hackatime.length) return;
  fetch(`https://hackatime.hackclub.com/api/v1/users/${S.hackatimeUser}/stats?features=projects`)
    .then((r) => r.json())
    .then((j) => {
      const names = new Set(p.hackatime);
      const sec = ((j.data && j.data.projects) || []).filter((x) => names.has(x.name)).reduce((a, x) => a + x.total_seconds, 0);
      const el = document.getElementById("hackTime");
      if (sec && el) el.textContent = S.duration(sec);
    })
    .catch(() => {});
}

function setupLightbox(images, title) {
  if (!images.length) return;
  const lb = document.getElementById("lightbox");
  const img = lb.querySelector("img");
  const cap = lb.querySelector("figcaption");
  let i = 0;
  let lastFocus = null;

  const show = (n) => {
    i = (n + images.length) % images.length;
    img.src = images[i];
    img.alt = `${title}, image ${i + 1}`;
    cap.textContent = `${i + 1} / ${images.length}`;
  };
  const open = (n) => {
    lastFocus = document.activeElement;
    show(n);
    lb.hidden = false;
    document.body.classList.add("no-scroll");
    window.__lenis && window.__lenis.stop();
    lb.querySelector(".lb-close").focus();
  };
  const close = () => {
    lb.hidden = true;
    document.body.classList.remove("no-scroll");
    window.__lenis && window.__lenis.start();
    lastFocus && lastFocus.focus();
  };

  page.addEventListener("click", (e) => {
    const b = e.target.closest(".shot");
    if (b) open(+b.dataset.i);
  });
  lb.addEventListener("click", (e) => {
    if (e.target.closest(".lb-prev")) show(i - 1);
    else if (e.target.closest(".lb-next")) show(i + 1);
    else if (e.target.closest(".lb-close") || e.target === lb) close();
  });
  document.addEventListener("keydown", (e) => {
    if (lb.hidden) return;
    if (e.key === "Escape") close();
    if (e.key === "ArrowLeft") show(i - 1);
    if (e.key === "ArrowRight") show(i + 1);
  });
}

S.load()
  .then((all) => {
    const p = all.find((x) => x.slug === slug);
    if (!p) {
      page.innerHTML = `<div class="empty"><p class="hand">this page fell out of the scrapbook.</p><a class="btn" href="index.html">Back to the index</a></div>`;
      return;
    }
    render(p, all);
  })
  .catch(() => {
    page.innerHTML = `<div class="empty"><p class="hand">couldn't load this one. try refreshing?</p></div>`;
  });
