const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

// If the HTML is opened as a local file (file://), fetch('/api/...') will fail.
// In that case, fall back to the local dev server origin.
const API_ORIGIN = window.location.protocol === "http:" || window.location.protocol === "https:"
  ? ""
  : "http://localhost:3000";

function fmt(n) {
  if (n == null) return "-";
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);
}

function pct(n) {
  if (n == null) return "-";
  return `${(n * 100).toFixed(1)}%`;
}

async function getJson(url, options) {
  const finalUrl = typeof url === "string" && url.startsWith("/") ? `${API_ORIGIN}${url}` : url;
  const res = await fetch(finalUrl, options);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}: ${text}`);
  }
  return await res.json();
}

function renderKpis(overview) {
  const items = [
    { label: "Users", value: overview.users },
    { label: "Posts", value: overview.posts },
    { label: "Views", value: overview.views },
    { label: "Reads", value: overview.reads },
    { label: "Avg Read (s)", value: overview.avgReadSeconds?.toFixed(1) },
    { label: "Avg Speed (px/s)", value: overview.avgScrollSpeedPxPerSec?.toFixed(0) },
    { label: "Jaggy Rate", value: pct(overview.jaggyRate) },
    { label: "DB", value: overview.db ?? "-" },
  ];

  $("#overview").innerHTML = items
    .map(
      (x) => `
      <div class="kpi">
        <div class="label">${x.label}</div>
        <div class="value">${x.value ?? "-"}</div>
      </div>
    `
    )
    .join("");
}

function renderSvgBarChart(el, rows, options) {
  const width = 720;
  const barH = 18;
  const gap = 8;
  const pad = 10;

  const max = Math.max(1, ...rows.map((r) => r.value));
  const height = pad * 2 + rows.length * (barH + gap) - gap;

  const bars = rows
    .map((r, i) => {
      const y = pad + i * (barH + gap);
      const w = Math.round((r.value / max) * (width - 240));
      return `
        <g>
          <text x="0" y="${y + 13}" fill="rgba(255,255,255,0.75)" font-size="12">${r.label}</text>
          <rect x="220" y="${y}" width="${w}" height="${barH}" rx="6" fill="${options.fill}" />
          <text x="${220 + w + 8}" y="${y + 13}" fill="rgba(255,255,255,0.9)" font-size="12">${r.value}</text>
        </g>
      `;
    })
    .join("");

  el.innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" aria-label="bar chart">
      ${bars}
    </svg>
  `;
}

async function loadAll() {
  const overview = await getJson("/api/analytics/overview");
  renderKpis(overview);

  const topPosts = await getJson("/api/analytics/top-posts?limit=10");
  const postRows = topPosts.items.map((x) => ({ label: `#${x.postId}`, value: x.views }));
  renderSvgBarChart($("#topPostsChart"), postRows, { fill: "rgba(116, 192, 252, 0.75)" });

  $("#topPostsTable").innerHTML = topPosts.items
    .map(
      (x) => `
      <tr>
        <td title="${x.title ?? ""}">#${x.postId} ${x.title ?? "(no title)"}</td>
        <td class="num">${fmt(x.views)}</td>
        <td class="num">${fmt(x.reads)}</td>
        <td class="num">${fmt(x.avgReadSeconds)}</td>
        <td class="num">${pct(x.jaggyRate)}</td>
      </tr>
    `
    )
    .join("");

  const topUsers = await getJson("/api/analytics/top-users?limit=10");
  const userRows = topUsers.items.map((x) => ({ label: `#${x.userId}`, value: x.views }));
  renderSvgBarChart($("#topUsersChart"), userRows, { fill: "rgba(177, 151, 252, 0.75)" });

  $("#topUsersTable").innerHTML = topUsers.items
    .map(
      (x) => `
      <tr>
        <td>#${x.userId} ${x.name ?? ""}</td>
        <td class="num">${fmt(x.views)}</td>
        <td class="num">${fmt(x.reads)}</td>
        <td class="num">${pct(x.completionRate)}</td>
        <td class="num">${fmt(x.avgScrollSpeedPxPerSec)}</td>
      </tr>
    `
    )
    .join("");
}

function guessTemplate(fnName) {
  if (fnName.endsWith("Prompts")) {
    // Most multi-prompt functions in this demo are `find*With*Prompts({ id })`
    return { id: 1 };
  }
  if (fnName.endsWith("ByIdPrompt") || fnName.endsWith("ById") || fnName.endsWith("existsUser") || fnName.endsWith("existsPost") || fnName.endsWith("existsPostRead") || fnName.endsWith("existsPostView")) {
    return { id: 1 };
  }
  if (fnName.includes("find") && fnName.includes("Many")) {
    return { where: {}, limit: 25, offset: 0 };
  }
  if (fnName.startsWith("count")) {
    return { where: {} };
  }
  if (fnName.startsWith("exists")) {
    return { id: 1 };
  }
  if (fnName.includes("With")) {
    return { id: 1 };
  }
  return {};
}

function describeFunction(fnName, mode) {
  const isPrompt = fnName.endsWith("Prompt") || fnName.endsWith("Prompts");
  const isMany = fnName.includes("Many");
  const isCount = fnName.startsWith("count");
  const isExists = fnName.startsWith("exists");
  const isWith = fnName.includes("With");
  const isById = fnName.includes("ById");

  const parts = [];

  if (mode === "prompt") {
    parts.push("Prompt mode returns generated { sql, params } (does not hit the DB).");
  } else {
    parts.push("Execute mode runs the generated query and returns rows.");
  }

  if (isPrompt && mode === "execute") {
    parts.push("This is a *Prompt function; switch Mode to Prompt or pick the non-Prompt function.");
  }

  if (fnName.endsWith("Prompts")) {
    parts.push("This returns multiple prompts (usually { parent, related }).");
  } else if (fnName.endsWith("Prompt")) {
    parts.push("This returns a single prompt: { sql, params }.");
  } else if (isWith) {
    parts.push("This returns a parent row + related rows (loaded via generated prompts). ");
  }

  if (isMany) {
    parts.push("Typical params: { where: { ... }, limit, offset }.");
  } else if (isCount) {
    parts.push("Typical params: { where: { ... } } (optional). ");
  } else if (isExists || isById || isWith) {
    parts.push("Typical params: { id }.");
  }

  return parts.join(" ");
}

async function initQueryExplorer() {
  const meta = await getJson("/api/explorer/meta");

  const nsSelect = $("#qeNamespace");
  const fnSelect = $("#qeFunction");
  const modeSelect = $("#qeMode");
  const paramsEl = $("#qeParams");
  const outEl = $("#qeOut");
  const hintEl = $("#qeHint");

  // Tables quick-picks
  const tablesEl = $("#qeTables");
  tablesEl.innerHTML = (meta.tables ?? [])
    .map((t) => `<span class="pill" data-ns="${String(t).toLowerCase()}">${t}</span>`)
    .join("");

  function setNamespace(ns) {
    nsSelect.value = ns;
    const fns = (meta.queries?.[ns] ?? []).map((x) => x.name);
    fnSelect.innerHTML = fns.map((f) => `<option value="${f}">${f}</option>`).join("");

    // Default mode based on function kind
    const first = fnSelect.value;
    modeSelect.value = first.endsWith("Prompt") || first.endsWith("Prompts") ? "prompt" : "execute";
    paramsEl.value = JSON.stringify(guessTemplate(first), null, 2);
    hintEl.textContent = describeFunction(first, modeSelect.value);
  }

  nsSelect.innerHTML = (meta.queryNamespaces ?? []).map((ns) => `<option value="${ns}">${ns}</option>`).join("");
  setNamespace(nsSelect.value || (meta.queryNamespaces?.[0] ?? ""));

  nsSelect.addEventListener("change", () => setNamespace(nsSelect.value));
  fnSelect.addEventListener("change", () => {
    const fn = fnSelect.value;
    modeSelect.value = fn.endsWith("Prompt") || fn.endsWith("Prompts") ? "prompt" : "execute";
    paramsEl.value = JSON.stringify(guessTemplate(fn), null, 2);
    hintEl.textContent = describeFunction(fn, modeSelect.value);
  });

  modeSelect.addEventListener("change", () => {
    hintEl.textContent = describeFunction(fnSelect.value, modeSelect.value);
  });

  $("#qeTemplateBtn").addEventListener("click", () => {
    paramsEl.value = JSON.stringify(guessTemplate(fnSelect.value), null, 2);
  });

  $("#qeRunBtn").addEventListener("click", async () => {
    outEl.textContent = "Running…";
    let params;
    try {
      params = paramsEl.value.trim() ? JSON.parse(paramsEl.value) : undefined;
    } catch (err) {
      outEl.textContent = `Invalid JSON params: ${String(err)}`;
      return;
    }

    try {
      const payload = {
        namespace: nsSelect.value,
        name: fnSelect.value,
        mode: modeSelect.value,
        params,
      };
      const result = await getJson("/api/explorer/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      outEl.textContent = JSON.stringify(result, null, 2);
    } catch (err) {
      outEl.textContent = String(err);
    }
  });

  // Clicking a table pill selects that namespace.
  $$("#qeTables .pill").forEach((el) => {
    el.addEventListener("click", () => {
      const ns = el.getAttribute("data-ns") || "";
      if (!ns) return;
      if ((meta.queryNamespaces ?? []).includes(ns)) setNamespace(ns);
    });
  });
}

$("#seedBtn").addEventListener("click", async () => {
  $("#seedBtn").disabled = true;
  $("#seedBtn").textContent = "Seeding…";
  try {
    const res = await getJson("/seed", { method: "POST" });
    await loadAll();
    alert(`Seeded! Views: ${res.summary.postViewsCreated}, Reads: ${res.summary.postReadsCreated}`);
  } catch (err) {
    console.error(err);
    alert(String(err));
  } finally {
    $("#seedBtn").disabled = false;
    $("#seedBtn").textContent = "Reset + Seed (100 users / 1000 posts)";
  }
});

$("#loadUsersBtn").addEventListener("click", async () => {
  const data = await getJson("/api/generated/users?limit=10");
  $("#sampleOut").textContent = JSON.stringify(data, null, 2);
});

$("#loadPostsBtn").addEventListener("click", async () => {
  const data = await getJson("/api/generated/posts?limit=10");
  $("#sampleOut").textContent = JSON.stringify(data, null, 2);
});

loadAll().catch((err) => {
  console.error(err);
  $("#sampleOut").textContent = `Failed to load data. Did you seed?\n\n${String(err)}`;
});

initQueryExplorer().catch((err) => {
  console.error(err);
  const out = $("#qeOut");
  if (out) out.textContent = `Query explorer failed to init:\n\n${String(err)}`;
});
