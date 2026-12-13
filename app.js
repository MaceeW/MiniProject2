/* Oceanus Folk and Music Network Ledger: VAST Challenge 2025 MC1
   Music-themed investigative visualization for Silas Reed, Music Journalist. */
(async function () {
  // Harmonized Vinyl & Acoustic Studio Palette
  const COLORS = {
    center: "#c2410c",
    of: "#d97706",
    other: "#0f766e",
    none: "#6d28d9",
    bar: "#0f766e",
    line: "#c2410c",
    bar2: "#d97706",
    mark: "#6d28d9",
    highlight: "rgba(217, 119, 6, 0.18)",
    ink: "#171421",
    muted: "#575366",
    dark2: ["#0f766e", "#c2410c", "#6d28d9", "#be185d", "#4d7c0f", "#d97706", "#92400e", "#52525b"],
    compare: ["#c2410c", "#0f766e", "#6d28d9"]
  };

  const TYPE_VERB = {
    S: "is in the style of",
    I: "interpolates from",
    C: "covers",
    L: "lyrically references",
    D: "directly samples"
  };

  const TYPE_LABEL = {
    S: "In Style Of",
    I: "Interpolates",
    C: "Cover",
    L: "Lyrical Ref",
    D: "Samples"
  };

  const ROLE_NAME = { P: "performer", C: "composer", L: "lyricist", R: "producer" };
  const SAILOR = 17255;
  const CHAO = 1843;
  const MAYA = 17256;
  const Y0 = 2010, Y1 = 2040;
  const YEARS = d3.range(Y0, Y1 + 1);
  const $ = s => document.querySelector(s);

  // ------------------------------------------------------------------ LOAD DATA
  let raw;
  try {
    raw = await Promise.all(
      ["works", "artists", "credits", "influence", "members", "yearly"].map(n => d3.json("data/" + n + ".json"))
    );
  } catch (err) {
    const st = $("#status");
    if (st) st.textContent = "Data files could not be loaded. Please serve this page via a local server (e.g. python -m http.server).";
    console.error("Data load error:", err);
    return;
  }
  const [worksRaw, artistsRaw, creditsRaw, infRaw, membersRaw, yearly] = raw;

  const works = new Map(worksRaw.map(r => [r[0], { id: r[0], name: r[1], type: r[2] === "S" ? "Song" : "Album", genre: r[3], year: r[4], notable: r[5] }]));
  const artists = new Map(artistsRaw.map(r => [r[0], { id: r[0], name: r[1], kind: r[2] === "P" ? "Person" : "Band", stage: r[3] }]));

  const workCredits = new Map(), artistCredits = new Map();
  for (const [a, w, role] of creditsRaw) {
    if (!workCredits.has(w)) workCredits.set(w, []);
    workCredits.get(w).push({ a, role });
    if (!artistCredits.has(a)) artistCredits.set(a, []);
    artistCredits.get(a).push({ w, role });
  }

  const infl = infRaw.map(([s, t, code, year]) => ({ s, t, code, year }));
  const bySource = d3.group(infl, d => d.s), byTarget = d3.group(infl, d => d.t);

  const memberOf = new Map(), groupMembers = new Map();
  for (const [p, g] of membersRaw) {
    if (!memberOf.has(p)) memberOf.set(p, []);
    memberOf.get(p).push(g);
    if (!groupMembers.has(g)) groupMembers.set(g, []);
    groupMembers.get(g).push(p);
  }

  // Primary genre and works count per artist
  const mainGenre = new Map(), workCount = new Map();
  for (const [a, cs] of artistCredits) {
    const ws = [...new Set(cs.filter(c => c.role !== "R").map(c => c.w))];
    workCount.set(a, ws.length);
    const g = d3.rollup(ws, v => v.length, w => works.get(w)?.genre);
    mainGenre.set(a, g.size ? [...g].sort((x, y) => y[1] - x[1])[0][0] : "");
  }

  const aName = id => (artists.get(id) || { name: `Artist #${id}` }).name;
  const creditedArtists = id => artists.has(id) ? [id]
    : [...new Set((workCredits.get(id) || []).filter(c => c.role !== "R").map(c => c.a))];

  const searchable = [...artists.values()]
    .filter(a => artistCredits.has(a.id) || memberOf.has(a.id) || groupMembers.has(a.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const featuredArtistIds = [SAILOR, CHAO, MAYA, 17260];
  const artistImportance = new Map(featuredArtistIds.map((id, index) => [id, index]));
  const featuredArtists = [...searchable].sort((a, b) =>
    (artistImportance.get(a.id) ?? featuredArtistIds.length) -
      (artistImportance.get(b.id) ?? featuredArtistIds.length) ||
    (workCount.get(b.id) || 0) - (workCount.get(a.id) || 0) ||
    a.name.localeCompare(b.name)
  ).slice(0, 10);

  const searchArtists = (term, limit = 10) => {
    const normalizedTerm = term.trim().toLowerCase();
    if (!normalizedTerm) return featuredArtists.slice(0, limit);
    return searchable.filter(a =>
      a.name.toLowerCase().includes(normalizedTerm) ||
      (a.stage && a.stage.toLowerCase().includes(normalizedTerm))
    ).sort((a, b) =>
      (+b.name.toLowerCase().startsWith(normalizedTerm) - +a.name.toLowerCase().startsWith(normalizedTerm)) ||
      ((workCount.get(b.id) || 0) - (workCount.get(a.id) || 0)) ||
      a.name.localeCompare(b.name)
    ).slice(0, limit);
  };

  // ------------------------------------------------------------------ APPLICATION STATE
  const state = {
    center: SAILOR,
    mode: "collab", // "collab" | "by" | "out"
    range: null,    // [startYear, endYear] or null for all
    cap: 40,
    selected: null,
    genre: "all",
    type: "all",
    srcGenre: "all",
    activeTab: "timeline",
    compareIds: [SAILOR, CHAO, MAYA],
    compareSharedScale: true,
    genreFilter: null
  };

  const inRange = y => !state.range || (y >= state.range[0] && y <= state.range[1]);

  // Helper to compute yearly works and influence links for an artist (0 for inactive years)
  function getArtistYearlySeries(artistId) {
    const cs = artistCredits.get(artistId) || [];
    const ws = [...new Set(cs.filter(c => c.role !== "R").map(c => works.get(c.w)))].filter(Boolean);
    const worksBy = d3.rollup(ws, v => v.length, w => w.year);
    const links = new Map();
    const bump = y => { if (y >= Y0 && y <= Y1) links.set(y, (links.get(y) || 0) + 1); };

    const cWorks = [...new Set(cs.map(x => x.w))];
    for (const w of cWorks) {
      for (const e of bySource.get(w) || []) bump(works.get(w)?.year);
      for (const e of byTarget.get(w) || []) bump(e.year);
    }
    for (const e of bySource.get(artistId) || []) bump(works.get(e.t)?.year || 0);
    for (const e of byTarget.get(artistId) || []) bump(works.get(e.s)?.year || 0);

    return {
      ws,
      series: YEARS.map(year => ({
        year,
        works: worksBy.get(year) || 0,
        links: links.get(year) || 0
      }))
    };
  }

  // Global Tooltip
  const tip = d3.select("body").append("div").attr("class", "tip");
  const showTip = (ev, html) => {
    tip.html(html).style("opacity", 1)
      .style("left", Math.min(ev.clientX + 14, window.innerWidth - 325) + "px")
      .style("top", Math.min(ev.clientY + 14, window.innerHeight - 140) + "px");
  };
  const hideTip = () => tip.style("opacity", 0);

  // ------------------------------------------------------------------ TAB SWITCHING
  const tabTimelineBtn = $("#tab-timeline");
  const tabNetworkBtn = $("#tab-network");
  const tabCompareBtn = $("#tab-compare");
  const panelTimeline = $("#panel-timeline");
  const panelNetwork = $("#panel-network");
  const panelCompare = $("#panel-compare");

  function switchTab(tab) {
    state.activeTab = tab;
    [tabTimelineBtn, tabNetworkBtn, tabCompareBtn].forEach(b => {
      if (b) {
        b.classList.remove("active");
        b.setAttribute("aria-selected", "false");
      }
    });
    [panelTimeline, panelNetwork, panelCompare].forEach(p => {
      if (p) p.hidden = true;
    });

    if (tab === "timeline") {
      tabTimelineBtn.classList.add("active");
      tabTimelineBtn.setAttribute("aria-selected", "true");
      panelTimeline.hidden = false;
      updateOverview();
      renderGenreDiffusion();
    } else if (tab === "network") {
      tabNetworkBtn.classList.add("active");
      tabNetworkBtn.setAttribute("aria-selected", "true");
      panelNetwork.hidden = false;
      drawNet();
      drawStrip();
      const centerNode = layer.selectAll(".node").filter(d => d.isCenter);
      if (state.selected == null) {
        showInfo(centerNode.empty() ? null : centerNode.datum());
      } else {
        markSelected();
      }
    } else if (tab === "compare") {
      tabCompareBtn.classList.add("active");
      tabCompareBtn.setAttribute("aria-selected", "true");
      panelCompare.hidden = false;
      renderCareerComparison();
    }
    writeHash();
  }

  tabTimelineBtn.addEventListener("click", () => switchTab("timeline"));
  tabNetworkBtn.addEventListener("click", () => switchTab("network"));
  tabCompareBtn.addEventListener("click", () => switchTab("compare"));

  // ------------------------------------------------------------------ TOP ARTIST SEARCH & PRESET CHIPS
  const topInput = $("#topArtistInput");
  const topResults = $("#topArtistResults");
  const clearTopBtn = $("#clearTopArtist");
  const presetChips = document.querySelectorAll(".preset-chip");
  let topHits = [];
  let topActiveIndex = -1;

  function updatePresetChipsUI() {
    presetChips.forEach(chip => {
      const cid = +chip.dataset.id;
      chip.classList.toggle("active", cid === state.center);
    });
    if (topInput) {
      topInput.value = aName(state.center);
    }
  }

  function runTopArtistSearch(query = topInput.value) {
    const term = query.trim().toLowerCase();
    if (term.length === 1) {
      topResults.hidden = true;
      topHits = [];
      if (clearTopBtn) clearTopBtn.style.display = "inline-block";
      return;
    }
    if (clearTopBtn) clearTopBtn.style.display = term ? "inline-block" : "none";
    topHits = searchArtists(term);

    topActiveIndex = topHits.length ? 0 : -1;
    if (!topHits.length) {
      topResults.innerHTML = `<li><span class="art-title">No matching artist found</span></li>`;
    } else {
      topResults.innerHTML = topHits.map((a, i) => {
        const g = mainGenre.get(a.id) || a.kind;
        const cnt = workCount.get(a.id) || 0;
        return `
          <li role="option" data-idx="${i}" aria-selected="${i === 0}">
            <span class="art-title">${a.name}${a.stage ? ` (${a.stage})` : ""}</span>
            <span class="art-sub">${a.kind} · Genre: ${g} · ${cnt} work(s) · Id #${a.id}</span>
          </li>
        `;
      }).join("");
    }
    topResults.hidden = false;
  }

  function chooseTopArtist(idx) {
    if (topHits[idx]) {
      const chosen = topHits[idx];
      topResults.hidden = true;
      setCenter(chosen.id);
    }
  }

  if (topInput) {
    topInput.addEventListener("input", () => runTopArtistSearch(topInput.value));
    topInput.addEventListener("focus", () => {
      const currentArtist = topInput.value.trim() === aName(state.center);
      runTopArtistSearch(currentArtist ? "" : topInput.value);
    });
    topInput.addEventListener("keydown", e => {
      if (e.key === "Enter") {
        e.preventDefault();
        chooseTopArtist(Math.max(0, topActiveIndex));
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (!topHits.length) return;
        topActiveIndex = (topActiveIndex + (e.key === "ArrowDown" ? 1 : -1) + topHits.length) % topHits.length;
        [...topResults.children].forEach((li, i) => li.setAttribute("aria-selected", i === topActiveIndex));
      } else if (e.key === "Escape") {
        topResults.hidden = true;
        topInput.value = aName(state.center);
      }
    });

    topResults.addEventListener("mousedown", e => {
      e.preventDefault();
      const li = e.target.closest("li[data-idx]");
      if (li) chooseTopArtist(+li.dataset.idx);
    });

    topInput.addEventListener("blur", () => {
      topResults.hidden = true;
      topInput.value = aName(state.center);
    });

    document.addEventListener("click", e => {
      if (!e.target.closest("#topArtistCombobox")) {
        topResults.hidden = true;
      }
    });

    if (clearTopBtn) {
      clearTopBtn.addEventListener("click", () => {
        setCenter(SAILOR);
      });
    }
  }

  presetChips.forEach(chip => {
    chip.addEventListener("click", () => setCenter(+chip.dataset.id));
  });

  // ------------------------------------------------------------------ NETWORK MODE SELECTOR
  const modeButtons = {
    collab: $("#mode-btn-collab"),
    by: $("#mode-btn-by"),
    out: $("#mode-btn-out")
  };
  const modeDesc = $("#modeDesc");

  const MODE_EXPLAINERS = {
    collab: "Showing co-credited artists on shared songs and albums with center artist. Line thickness encodes collaboration frequency.",
    by: "Showing predecessor artists whom center artist sampled, covered, or derived style from. Arrows point inward (Predecessor → Center).",
    out: "Showing successor artists and works influenced by center artist. Arrows point outward (Center → Successor)."
  };

  function updateModeUI() {
    Object.keys(modeButtons).forEach(m => {
      const btn = modeButtons[m];
      if (btn) {
        const isActive = (m === state.mode);
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-selected", isActive ? "true" : "false");
      }
    });

    const desc = MODE_EXPLAINERS[state.mode] || MODE_EXPLAINERS.collab;
    if (modeDesc) {
      modeDesc.textContent = desc.replace("center artist", aName(state.center));
    }
  }

  Object.keys(modeButtons).forEach(m => {
    const btn = modeButtons[m];
    if (btn) {
      btn.addEventListener("click", () => {
        state.mode = m;
        updateModeUI();
        refresh(false);
      });
    }
  });

  // ------------------------------------------------------------------ EGO NETWORK DATA MODEL
  function buildEgo() {
    const c = state.center, mode = state.mode;
    if (c == null) return { nodes: [], links: [], total: 0, shown: 0, myWorks: 0 };

    const mine = [...new Set((artistCredits.get(c) || []).map(x => x.w))];
    const myWorks = mine.filter(w => works.has(w) && inRange(works.get(w).year));

    const alters = new Map();
    const add = (a, rel) => {
      if (a === c) return;
      if (rel.kind === "infl" && state.type !== "all" && rel.code !== state.type) return;
      if (!alters.has(a)) alters.set(a, { id: a, rels: [] });
      alters.get(a).rels.push(rel);
    };

    if (mode === "collab") {
      for (const w of myWorks) {
        const cs = workCredits.get(w) || [];
        for (const a of new Set(cs.map(x => x.a))) {
          add(a, { kind: "collab", work: w, roles: cs.filter(x => x.a === a).map(x => x.role) });
        }
      }
    } else if (mode === "by") {
      for (const w of myWorks) {
        for (const e of bySource.get(w) || []) {
          for (const a of creditedArtists(e.t)) {
            add(a, { kind: "infl", mine: w, theirs: e.t, code: e.code, year: works.get(w).year });
          }
        }
      }
      for (const e of bySource.get(c) || []) {
        for (const a of creditedArtists(e.t)) {
          add(a, { kind: "infl", mine: null, theirs: e.t, code: e.code, year: 0 });
        }
      }
    } else {
      for (const w of mine) {
        for (const e of byTarget.get(w) || []) {
          if (!inRange(e.year)) continue;
          for (const a of creditedArtists(e.s)) {
            add(a, { kind: "infl", mine: w, theirs: e.s, code: e.code, year: e.year });
          }
        }
      }
      for (const e of byTarget.get(c) || []) {
        for (const a of creditedArtists(e.s)) {
          const alterYears = (artistCredits.get(a) || []).map(x => works.get(x.w)?.year).filter(Boolean);
          const alterInRange = !state.range || !alterYears.length || alterYears.some(y => inRange(y));
          if (alterInRange) {
            add(a, { kind: "infl", mine: null, theirs: e.s, code: e.code, year: alterYears.length ? Math.min(...alterYears) : 0 });
          }
        }
      }
    }

    const gOk = a => {
      if (state.genre === "all") return true;
      const g = mainGenre.get(a);
      if (!g) return false;
      return state.genre === "of" ? g === "Oceanus Folk" : g !== "Oceanus Folk";
    };

    const all = [...alters.values()]
      .filter(o => gOk(o.id))
      .map(o => ({ ...o, weight: o.rels.length }))
      .sort((x, y) => y.weight - x.weight || aName(x.id).localeCompare(aName(y.id)));

    const shown = all.slice(0, state.cap);
    const shownIds = new Set(shown.map(o => o.id));
    const links = shown.map(o => ({ source: c, target: o.id, weight: o.weight, rels: o.rels, center: true }));

    if (mode === "collab") {
      const pair = new Map();
      for (const w of myWorks) {
        const ids = [...new Set((workCredits.get(w) || []).map(x => x.a))].filter(a => shownIds.has(a)).sort((p, q) => p - q);
        for (let i = 0; i < ids.length; i++) {
          for (let j = i + 1; j < ids.length; j++) {
            const k = ids[i] + "|" + ids[j];
            pair.set(k, (pair.get(k) || 0) + 1);
          }
        }
      }
      for (const [k, v] of pair) {
        const [p, q] = k.split("|").map(Number);
        links.push({ source: p, target: q, weight: v, rels: [], center: false });
      }
    }

    const nodes = [{ id: c, isCenter: true, weight: 0, rels: [] }, ...shown];
    return { nodes, links, total: all.length, shown: shown.length, myWorks: myWorks.length };
  }

  // ------------------------------------------------------------------ OVERVIEW YEAR CHART & KPI STRIP (TAB 1)
  const W1 = 800, H1 = 310, M1 = { t: 32, r: 58, b: 40, l: 54 };
  const yearSvg = d3.select("#yearChart");
  const xb = d3.scaleBand().domain(YEARS).range([M1.l, W1 - M1.r]).paddingInner(0.22);

  const worksPerYear = new Map(yearly.map(d => [d.year, d.works]));
  const genreCounts = { all: new Map(), of: new Map(), other: new Map() };
  const yearMechanisms = { all: new Map(), of: new Map(), other: new Map() };

  for (const e of infl) {
    const src = works.get(e.t);
    if (!src || !works.has(e.s)) continue;
    const g = src.genre === "Oceanus Folk" ? "of" : "other";
    for (const k of ["all", g]) {
      genreCounts[k].set(e.year, (genreCounts[k].get(e.year) || 0) + 1);
      if (!yearMechanisms[k].has(e.year)) yearMechanisms[k].set(e.year, new Map());
      const m = yearMechanisms[k].get(e.year);
      m.set(e.code, (m.get(e.code) || 0) + 1);
    }
  }

  const yearlyFor = g => YEARS.map(year => {
    const edges = genreCounts[g].get(year) || 0, n = worksPerYear.get(year) || 0;
    return { year, edges, works: n, per100: n ? 100 * edges / n : null, mechs: yearMechanisms[g].get(year) || null };
  });

  let yearData = new Map();
  const yBar = d3.scaleLinear().range([H1 - M1.b, M1.t]);
  const yLine = d3.scaleLinear().range([H1 - M1.b, M1.t]);

  // Gradient for the diffusion rate area
  const defs1 = yearSvg.append("defs");
  const areaGrad = defs1.append("linearGradient").attr("id", "rateAreaGrad").attr("x1", "0%").attr("y1", "0%").attr("x2", "0%").attr("y2", "100%");
  areaGrad.append("stop").attr("offset", "0%").attr("stop-color", COLORS.line).attr("stop-opacity", 0.22);
  areaGrad.append("stop").attr("offset", "100%").attr("stop-color", COLORS.line).attr("stop-opacity", 0.01);

  const shade = yearSvg.append("rect").attr("y", M1.t - 2).attr("height", H1 - M1.b - M1.t + 2)
    .attr("fill", COLORS.highlight).attr("display", "none");

  const gGrid1 = yearSvg.append("g").attr("class", "grid");
  const gBars = yearSvg.append("g");
  const gRateArea = yearSvg.append("path").attr("fill", "url(#rateAreaGrad)");

  yearSvg.append("g").attr("class", "axis").attr("transform", `translate(0,${H1 - M1.b})`)
    .call(d3.axisBottom(xb).tickValues(YEARS.filter(y => y % 5 === 0)).tickSizeOuter(0));
  const gAxL = yearSvg.append("g").attr("class", "axis").attr("transform", `translate(${M1.l},0)`);
  const gAxR = yearSvg.append("g").attr("class", "axis").attr("transform", `translate(${W1 - M1.r},0)`);

  yearSvg.append("text").attr("x", 10).attr("y", 17).attr("text-anchor", "start").attr("font-size", 10).attr("font-weight", 750).attr("fill", COLORS.bar).text("Influence links (count)");
  yearSvg.append("text").attr("x", W1 - 10).attr("y", 17).attr("text-anchor", "end").attr("font-size", 10).attr("font-weight", 750).attr("fill", COLORS.line).text("Rate per 100 works");
  yearSvg.append("text").attr("x", (M1.l + W1 - M1.r) / 2).attr("y", H1 - 8).attr("text-anchor", "middle").attr("font-size", 10).attr("font-weight", 700).attr("fill", COLORS.muted).text("Year of influenced work release");

  const cx = y => xb(y) + xb.bandwidth() / 2;

  // Sailor release years marks + milestone pills
  const sailorYears = [...new Set((artistCredits.get(SAILOR) || []).filter(c => c.role !== "R").map(c => works.get(c.w)?.year))].filter(y => y >= Y0 && y <= Y1);
  const gMarks = yearSvg.append("g").attr("display", null);
  gMarks.selectAll("line").data(sailorYears).join("line")
    .attr("x1", cx).attr("x2", cx).attr("y1", M1.t - 4).attr("y2", H1 - M1.b)
    .attr("stroke", COLORS.mark).attr("stroke-width", 1.7).attr("stroke-dasharray", "3 3");

  const milestones = [
    { year: 2024, label: "2024 Debut", dy: M1.t - 8 },
    { year: 2028, label: "2028 Breakout", dy: M1.t + 6 }
  ].filter(m => sailorYears.includes(m.year));

  const gMilestoneTags = gMarks.selectAll("g.ms-tag").data(milestones).join("g").attr("class", "ms-tag")
    .attr("transform", d => `translate(${cx(d.year)},${d.dy})`);
  gMilestoneTags.append("rect")
    .attr("x", -38).attr("y", -11).attr("width", 76).attr("height", 14).attr("rx", 2)
    .attr("fill", "#f5f3ff").attr("stroke", COLORS.mark).attr("stroke-width", 0.9);
  gMilestoneTags.append("text")
    .attr("text-anchor", "middle").attr("y", -1)
    .attr("font-size", 8.8).attr("font-weight", 750).attr("fill", COLORS.mark)
    .text(d => d.label);

  const areaGen = d3.area().defined(d => d.per100 != null).x(d => cx(d.year)).y0(H1 - M1.b).y1(d => yLine(d.per100)).curve(d3.curveMonotoneX);
  const line = d3.line().defined(d => d.per100 != null).x(d => cx(d.year)).y(d => yLine(d.per100)).curve(d3.curveMonotoneX);
  const linePath = yearSvg.append("path").attr("fill", "none").attr("stroke", COLORS.line).attr("stroke-width", 2.3);
  const gDots = yearSvg.append("g");
  const hoverLine1 = yearSvg.append("line")
    .attr("y1", M1.t).attr("y2", H1 - M1.b)
    .attr("stroke", COLORS.ink).attr("stroke-width", 1).attr("stroke-dasharray", "2 2")
    .style("opacity", 0).style("pointer-events", "none");

  let data1 = [], bars = gBars.selectAll("rect");

  function drawOverview() {
    data1 = yearlyFor(state.srcGenre);
    yearData = new Map(data1.map(d => [d.year, d]));
    yBar.domain([0, Math.max(1, d3.max(data1, d => d.edges)) * 1.12]);
    yLine.domain([0, Math.max(1, d3.max(data1, d => d.per100)) * 1.15]);

    gGrid1.selectAll("line").data(yBar.ticks(5)).join("line")
      .attr("class", "grid-line")
      .attr("x1", M1.l).attr("x2", W1 - M1.r)
      .attr("y1", d => yBar(d)).attr("y2", d => yBar(d));

    gAxL.call(d3.axisLeft(yBar).ticks(5));
    gAxR.call(d3.axisRight(yLine).ticks(5));
    gRateArea.attr("d", areaGen(data1));
    linePath.attr("d", line(data1));

    gDots.selectAll("circle").data(data1.filter(d => d.per100 != null)).join("circle")
      .attr("cx", d => cx(d.year)).attr("cy", d => yLine(d.per100)).attr("r", 3.2)
      .attr("fill", COLORS.line).attr("stroke", "#fdfaf4").attr("stroke-width", 1);

    bars = gBars.selectAll("rect").data(data1).join("rect")
      .attr("x", d => xb(d.year)).attr("width", xb.bandwidth())
      .attr("y", d => yBar(d.edges)).attr("height", d => Math.max(0, yBar(0) - yBar(d.edges)))
      .attr("rx", 1)
      .attr("fill", COLORS.bar).attr("fill-opacity", 0.8);
  }

  function updateKpis() {
    const activeData = data1.filter(d => inRange(d.year));
    const totalWorks = d3.sum(activeData, d => d.works);
    const totalLinks = d3.sum(activeData, d => d.edges);
    const peak = activeData.reduce((best, d) => (d.per100 != null && (!best || d.per100 > best.per100) ? d : best), null);

    let ofLinks = 0, allLinks = 0;
    for (const y of YEARS) {
      if (!inRange(y)) continue;
      ofLinks += genreCounts.of.get(y) || 0;
      allLinks += genreCounts.all.get(y) || 0;
    }
    const pct = allLinks ? (100 * ofLinks) / allLinks : 0;
    const ofShare = allLinks ? pct.toFixed(1) + "%" : "0%";
    const winTxt = state.range ? `${state.range[0]}–${state.range[1]}` : "2010–2040";

    if ($("#sleeveWindowTag")) $("#sleeveWindowTag").textContent = winTxt;
    if ($("#kpiWorks")) $("#kpiWorks").textContent = totalWorks.toLocaleString();
    if ($("#kpiWorksSub")) $("#kpiWorksSub").textContent = `Released in ${winTxt}`;
    if ($("#kpiLinks")) $("#kpiLinks").textContent = totalLinks.toLocaleString();
    if ($("#kpiLinksSub")) $("#kpiLinksSub").textContent = state.srcGenre === "all" ? "Across all origin genres" : (state.srcGenre === "of" ? "From Oceanus Folk" : "From non-Oceanus genres");
    if ($("#kpiPeak")) $("#kpiPeak").textContent = peak ? String(peak.year) : "—";
    if ($("#kpiPeakSub")) $("#kpiPeakSub").textContent = peak ? `${peak.per100.toFixed(1)} links / 100 works` : "No works in window";
    if ($("#kpiOfShare")) $("#kpiOfShare").textContent = ofShare;
    if ($("#kpiOfShareSub")) $("#kpiOfShareSub").textContent = `${ofLinks.toLocaleString()} of ${allLinks.toLocaleString()} links`;

    // Render vinyl-groove circular share gauge
    const gauge = d3.select("#ofShareGauge");
    if (!gauge.empty()) {
      gauge.selectAll("*").remove();
      const g = gauge.append("g").attr("transform", "translate(60,60)");
      // Outer vinyl disc
      g.append("circle").attr("r", 54).attr("fill", "#171421");
      g.append("circle").attr("r", 47).attr("fill", "none").attr("stroke", "rgba(255,255,255,0.12)").attr("stroke-width", 0.9);
      g.append("circle").attr("r", 38).attr("fill", "none").attr("stroke", "rgba(255,255,255,0.12)").attr("stroke-width", 0.9);

      // Background ring + Oceanus Folk share arc
      const arcBg = d3.arc().innerRadius(39).outerRadius(50).startAngle(0).endAngle(2 * Math.PI);
      const arcVal = d3.arc().innerRadius(39).outerRadius(50).startAngle(0).endAngle((pct / 100) * 2 * Math.PI).cornerRadius(4);
      g.append("path").attr("d", arcBg()).attr("fill", "rgba(255,255,255,0.14)");
      if (pct > 0) {
        g.append("path").attr("d", arcVal()).attr("fill", COLORS.of);
      }

      // Center vinyl label + spindle hole
      g.append("circle").attr("r", 22).attr("fill", "#d97706");
      g.append("circle").attr("r", 5).attr("fill", "#171421");
    }
  }

  // Interactive Brush on Year Chart
  const idxOf = px => Math.max(0, Math.min(YEARS.length - 1, Math.floor((px - M1.l) / xb.step())));
  const brush = d3.brushX().extent([[M1.l, M1.t], [W1 - M1.r, H1 - M1.b]])
    .on("brush", ev => {
      if (!ev.sourceEvent) return;
      if (!ev.selection) return;
      const a = YEARS[idxOf(ev.selection[0])], b = YEARS[idxOf(ev.selection[1] - 1)];
      const min = Math.min(a, b), max = Math.max(a, b);
      const sel = data1.filter(d => d.year >= min && d.year <= max);
      const tot = d3.sum(sel, d => d.edges);
      $("#rangeText").textContent = `Selected: ${min} to ${max} (${tot} influence links)`;
      bars.attr("fill-opacity", d => (d.year >= min && d.year <= max) ? 0.92 : 0.24);
    })
    .on("end", ev => {
      if (!ev.sourceEvent) return;
      if (!ev.selection) {
        setRange(null);
        return;
      }
      const a = YEARS[idxOf(ev.selection[0])], b = YEARS[idxOf(ev.selection[1] - 1)];
      setRange([Math.min(a, b), Math.max(a, b)]);
    });

  const gBrush = yearSvg.append("g").attr("class", "brush").call(brush);

  // Attach tooltip + crosshair on yearSvg so hovering works EVEN over active brush selection!
  yearSvg.on("mousemove.tip", ev => {
    const [px, py] = d3.pointer(ev, yearSvg.node());
    if (px < M1.l || px > W1 - M1.r || py < M1.t || py > H1 - M1.b) {
      hoverLine1.style("opacity", 0);
      hideTip();
      return;
    }
    const y = YEARS[idxOf(px)], d = yearData.get(y);
    if (!d) return;
    hoverLine1.attr("x1", cx(y)).attr("x2", cx(y)).style("opacity", 0.6);

    let mechHtml = "";
    if (d.mechs && d.mechs.size) {
      const parts = [...d.mechs.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => `${n}× ${TYPE_LABEL[c] || c}`);
      mechHtml = `<br><span style="opacity:0.85">${parts.join(" · ")}</span>`;
    }
    const noteTag = y === 2024 ? " <i>(Sailor Debut)</i>" : (y === 2028 ? " <i>(Sailor Breakout)</i>" : "");
    showTip(ev, `<b>Year ${y}${noteTag}</b><br>${d.edges} influence link(s)<br>${d.per100 == null ? "No works released" : d.per100.toFixed(1) + " per 100 works"} (${d.works} total works)${mechHtml}`);
  }).on("mouseleave.tip", () => {
    hoverLine1.style("opacity", 0);
    hideTip();
  });

  // ------------------------------------------------------------------ GENRES & ARTISTS INFLUENCED
  function renderGenreDiffusion() {
    const genreSvg = d3.select("#genreChart");
    const Wg = 530, Hg = 330, Mg = { t: 18, r: 108, b: 36, l: 146 };

    const winBadge = $("#genreWindowBadge");
    if (winBadge) {
      winBadge.textContent = state.range ? `Window: ${state.range[0]}–${state.range[1]}` : "Window: 2010–2040";
    }

    const genreTotalWorks = d3.rollup(
      [...works.values()].filter(w => inRange(w.year)),
      v => v.length,
      w => w.genre
    );
    const ofToGenre = new Map();
    const ofToArtists = new Map();
    const ofToArtistsByGenre = new Map();

    for (const e of infl) {
      if (!inRange(e.year)) continue;
      const srcW = works.get(e.t);
      const dstW = works.get(e.s);
      if (srcW && dstW && srcW.genre === "Oceanus Folk" && dstW.genre && dstW.genre !== "Oceanus Folk") {
        ofToGenre.set(dstW.genre, (ofToGenre.get(dstW.genre) || 0) + 1);
        const creds = workCredits.get(e.s) || [];
        for (const c of new Set(creds.filter(x => x.role !== "R").map(x => x.a))) {
          ofToArtists.set(c, (ofToArtists.get(c) || 0) + 1);
          if (!ofToArtistsByGenre.has(dstW.genre)) ofToArtistsByGenre.set(dstW.genre, new Map());
          const gm = ofToArtistsByGenre.get(dstW.genre);
          gm.set(c, (gm.get(c) || 0) + 1);
        }
      }
    }

    if (state.genreFilter && !ofToGenre.has(state.genreFilter)) {
      state.genreFilter = null;
    }

    const genreData = [...ofToGenre.entries()].map(([g, count]) => {
      const tot = genreTotalWorks.get(g) || 1;
      return { genre: g, count, totalWorks: tot, rate: +(100 * count / tot).toFixed(1) };
    }).sort((a, b) => b.count - a.count).slice(0, 8);

    genreSvg.selectAll("*").remove();

    if (!genreData.length) {
      genreSvg.append("text").attr("class", "emptymsg").attr("x", Wg / 2).attr("y", Hg / 2).attr("text-anchor", "middle")
        .text("No cross-genre Oceanus Folk influence links in this year window.");
    } else {
      const maxC = Math.max(1, d3.max(genreData, d => d.count) || 1);
      const y = d3.scaleBand().domain(genreData.map(d => d.genre)).range([Mg.t, Hg - Mg.b]).padding(0.26);
      const x = d3.scaleLinear().domain([0, maxC * 1.12]).range([Mg.l, Wg - Mg.r]);
      const intTicks = x.ticks(Math.min(5, maxC)).filter(Number.isInteger);
      const ticks = intTicks.length ? intTicks : [0, maxC];

      genreSvg.append("g").selectAll("line").data(ticks).join("line")
        .attr("class", "grid-line")
        .attr("x1", d => x(d)).attr("x2", d => x(d))
        .attr("y1", Mg.t).attr("y2", Hg - Mg.b);

      genreSvg.append("g").attr("class", "axis").attr("transform", `translate(${Mg.l},0)`).call(d3.axisLeft(y));
      genreSvg.append("g").attr("class", "axis").attr("transform", `translate(0,${Hg - Mg.b})`)
        .call(d3.axisBottom(x).tickValues(ticks).tickFormat(d3.format("d")));

      genreSvg.append("text")
        .attr("x", (Mg.l + Wg - Mg.r) / 2)
        .attr("y", Hg - 6)
        .attr("text-anchor", "middle")
        .attr("font-size", 10)
        .attr("font-weight", 700)
        .attr("fill", COLORS.muted)
        .text("Total influence links from Oceanus Folk");

      const gRow = genreSvg.selectAll(".genre-bar-g").data(genreData).join("g").attr("class", "genre-bar-g")
        .attr("tabindex", 0)
        .attr("role", "button")
        .attr("aria-label", d => `Filter musicians by ${d.genre}: ${d.count} links`);

      gRow.append("rect")
        .attr("x", Mg.l)
        .attr("y", d => y(d.genre))
        .attr("width", Wg - Mg.l - Mg.r)
        .attr("height", y.bandwidth())
        .attr("fill", "transparent");

      gRow.append("rect")
        .attr("x", Mg.l)
        .attr("y", d => y(d.genre))
        .attr("width", d => Math.max(2, x(d.count) - Mg.l))
        .attr("height", y.bandwidth())
        .attr("fill", (d, i) => COLORS.dark2[i % COLORS.dark2.length])
        .attr("rx", 2)
        .attr("opacity", d => !state.genreFilter || state.genreFilter === d.genre ? 0.9 : 0.28)
        .attr("stroke", d => state.genreFilter === d.genre ? COLORS.ink : "none")
        .attr("stroke-width", 1.5);

      gRow.append("text")
        .attr("x", d => x(d.count) + 7)
        .attr("y", d => y(d.genre) + y.bandwidth() / 2 + 3.5)
        .attr("font-size", 10.5)
        .attr("font-weight", "700")
        .attr("fill", COLORS.ink)
        .attr("opacity", d => !state.genreFilter || state.genreFilter === d.genre ? 1 : 0.45)
        .text(d => `${d.count} (${d.rate}/100)`);

      const toggleGenre = d => {
        state.genreFilter = (state.genreFilter === d.genre) ? null : d.genre;
        renderGenreDiffusion();
      };

      gRow.on("click", (_, d) => toggleGenre(d))
        .on("keydown", (ev, d) => {
          if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); toggleGenre(d); }
        })
        .on("mousemove", (ev, d) => {
          showTip(ev, `<b>${d.genre}</b><br>${d.count} influence link(s) from Oceanus Folk<br>${d.rate} per 100 works in genre (${d.totalWorks} total works)<br><i>Click to filter musicians list</i>`);
        })
        .on("mouseleave", hideTip);
    }

    const clearGenreBtn = $("#clearGenreFilter");
    if (clearGenreBtn) {
      clearGenreBtn.hidden = !state.genreFilter;
    }
    const topTitle = $("#topInfluencedTitle");
    if (topTitle) {
      topTitle.textContent = state.genreFilter
        ? `Top ${state.genreFilter} Musicians Influenced`
        : "Top Musicians Influenced by Oceanus Folk";
    }

    const topArtList = $("#topInfluencedList");
    if (topArtList) {
      const sourceMap = state.genreFilter ? (ofToArtistsByGenre.get(state.genreFilter) || new Map()) : ofToArtists;
      const topArtists = [...sourceMap.entries()]
        .map(([id, cnt]) => ({ id, name: aName(id), genre: mainGenre.get(id) || "Other", count: cnt }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        .slice(0, 10);

      if (!topArtists.length) {
        topArtList.innerHTML = `<p class="section-note">No influenced musicians found for this filter.</p>`;
      } else {
        topArtList.innerHTML = topArtists.map((a, i) => `
          <div class="ranking-row" data-id="${a.id}" tabindex="0" role="button" aria-label="Inspect ${a.name} in network">
            <div class="ranking-meta">
              <b>${i + 1}. ${a.name}</b>
              <span>${a.genre} · Id #${a.id}</span>
            </div>
            <span class="ranking-count">${a.count} link${a.count === 1 ? "" : "s"}</span>
          </div>
        `).join("");

        const openArtistNet = row => {
          const id = +row.dataset.id;
          setCenter(id);
          state.mode = "by";
          updateModeUI();
          switchTab("network");
        };

        topArtList.querySelectorAll(".ranking-row").forEach(item => {
          item.addEventListener("click", () => openArtistNet(item));
          item.addEventListener("keydown", ev => {
            if (ev.key === "Enter" || ev.key === " ") {
              ev.preventDefault();
              openArtistNet(item);
            }
          });
        });
      }
    }
  }

  if ($("#clearGenreFilter")) {
    $("#clearGenreFilter").addEventListener("click", () => {
      state.genreFilter = null;
      renderGenreDiffusion();
    });
  }

  // ------------------------------------------------------------------ STRIP CHART (SELECTED ARTIST)
  const W2 = 460, H2 = 155, M2 = { t: 20, r: 44, b: 26, l: 38 };
  const stripSvg = d3.select("#stripChart");
  const xs = d3.scaleBand().domain(YEARS).range([M2.l, W2 - M2.r]).paddingInner(0.2);

  function drawStrip() {
    const c = state.center;
    stripSvg.selectAll("*").remove();

    if (c == null) {
      stripSvg.append("text").attr("x", W2 / 2).attr("y", H2 / 2).attr("text-anchor", "middle").attr("fill", COLORS.muted).attr("font-size", 11)
        .text("Select an artist to view timeline.");
      $("#stripTitle").textContent = "Selected Artist Timeline";
      return;
    }

    const { series } = getArtistYearlySeries(c);
    const maxW = Math.max(1, d3.max(series, d => d.works));
    const maxL = Math.max(1, d3.max(series, d => d.links));
    const yw = d3.scaleLinear().domain([0, maxW]).range([H2 - M2.b, M2.t]);
    const yl = d3.scaleLinear().domain([0, maxL]).range([H2 - M2.b, M2.t]);
    const intTicks = mx => { const step = Math.max(1, Math.ceil(mx / 3)); return d3.range(0, mx + 1, step); };

    if (state.range) {
      stripSvg.append("rect")
        .attr("x", xs(state.range[0]))
        .attr("width", xs(state.range[1]) + xs.bandwidth() - xs(state.range[0]))
        .attr("y", M2.t - 2).attr("height", H2 - M2.b - M2.t + 2)
        .attr("fill", COLORS.highlight);
    }

    stripSvg.append("g").selectAll("line").data(intTicks(maxW)).join("line")
      .attr("class", "grid-line")
      .attr("x1", M2.l).attr("x2", W2 - M2.r)
      .attr("y1", d => yw(d)).attr("y2", d => yw(d));

    stripSvg.append("g").attr("class", "axis").attr("transform", `translate(0,${H2 - M2.b})`)
      .call(d3.axisBottom(xs).tickValues(YEARS.filter(y => y % 5 === 0)).tickSizeOuter(0));
    stripSvg.append("g").attr("class", "axis").attr("transform", `translate(${M2.l},0)`)
      .call(d3.axisLeft(yw).tickValues(intTicks(maxW)).tickFormat(d3.format("d")));
    stripSvg.append("g").attr("class", "axis").attr("transform", `translate(${W2 - M2.r},0)`)
      .call(d3.axisRight(yl).tickValues(intTicks(maxL)).tickFormat(d3.format("d")));

    stripSvg.append("text").attr("x", 6).attr("y", 11).attr("font-size", 8.5).attr("font-weight", 750).attr("fill", COLORS.bar2).text("Works");
    stripSvg.append("text").attr("x", W2 - 6).attr("y", 11).attr("text-anchor", "end").attr("font-size", 8.5).attr("font-weight", 750).attr("fill", COLORS.line).text("Links");

    stripSvg.append("g").selectAll("rect").data(series.filter(d => d.works > 0)).join("rect")
      .attr("x", d => xs(d.year)).attr("width", xs.bandwidth())
      .attr("y", d => yw(d.works)).attr("height", d => yw(0) - yw(d.works))
      .attr("rx", 1.5).attr("fill", COLORS.bar2).attr("fill-opacity", 0.84);

    // Honest continuous path across all years (0 when inactive)
    const stripArea = d3.area()
      .x(d => xs(d.year) + xs.bandwidth() / 2)
      .y0(H2 - M2.b)
      .y1(d => yl(d.links));
    stripSvg.append("path").attr("fill", COLORS.line).attr("fill-opacity", 0.1).attr("d", stripArea(series));

    stripSvg.append("path").attr("fill", "none").attr("stroke", COLORS.line).attr("stroke-width", 2.0)
      .attr("d", d3.line().x(d => xs(d.year) + xs.bandwidth() / 2).y(d => yl(d.links))(series));

    stripSvg.append("g").selectAll("circle").data(series.filter(d => d.links > 0)).join("circle")
      .attr("cx", d => xs(d.year) + xs.bandwidth() / 2).attr("cy", d => yl(d.links)).attr("r", 3)
      .attr("fill", COLORS.line).attr("stroke", "#fdfaf4").attr("stroke-width", 0.9);

    const hoverStrip = stripSvg.append("line")
      .attr("y1", M2.t).attr("y2", H2 - M2.b)
      .attr("stroke", COLORS.ink).attr("stroke-width", 1).attr("stroke-dasharray", "2 2")
      .style("opacity", 0).style("pointer-events", "none");

    stripSvg.append("rect")
      .attr("x", M2.l).attr("y", M2.t).attr("width", W2 - M2.l - M2.r).attr("height", H2 - M2.t - M2.b)
      .attr("fill", "transparent")
      .on("mousemove", ev => {
        const [px] = d3.pointer(ev, stripSvg.node());
        const idx = Math.max(0, Math.min(YEARS.length - 1, Math.floor((px - M2.l) / xs.step())));
        const pt = series[idx];
        const xPos = xs(pt.year) + xs.bandwidth() / 2;
        hoverStrip.attr("x1", xPos).attr("x2", xPos).style("opacity", 0.55);
        showTip(ev, `<b>${aName(c)} (${pt.year})</b><br>${pt.works} work(s) released<br>${pt.links} influence link(s)`);
      })
      .on("mouseleave", () => {
        hoverStrip.style("opacity", 0);
        hideTip();
      });

    $("#stripTitle").textContent = `${aName(c)}: Output & Influence Timeline`;
  }

  // ------------------------------------------------------------------ NETWORK DRAWING (ZOOM, PAN, VINYL GROOVES, PROPER ARROWHEADS)
  const W3 = 680, H3 = 500;
  const netSvg = d3.select("#net");

  const defs = netSvg.append("defs");
  defs.selectAll("marker").data([
    { id: "arr-out", color: COLORS.center },
    { id: "arr-in", color: COLORS.other }
  ]).join("marker")
    .attr("id", d => d.id)
    .attr("viewBox", "0 -5 10 10")
    .attr("markerUnits", "userSpaceOnUse")
    .attr("refX", 9).attr("refY", 0)
    .attr("markerWidth", 10).attr("markerHeight", 10)
    .attr("orient", "auto")
    .append("path")
    .attr("d", "M0,-4.5L10,0L0,4.5Z")
    .attr("fill", d => d.color)
    .attr("stroke", "#fdfaf4")
    .attr("stroke-width", 0.8);

  const zoomLayer = netSvg.append("g").attr("class", "net-zoom-root");
  const layer = zoomLayer.append("g");

  const zoomBehavior = d3.zoom()
    .scaleExtent([0.45, 3.2])
    .filter(ev => !ev.button && !(ev.target && ev.target.closest && ev.target.closest(".node")))
    .on("zoom", ev => {
      zoomLayer.attr("transform", ev.transform);
    });
  netSvg.call(zoomBehavior).on("dblclick.zoom", null);

  if ($("#zoomIn")) $("#zoomIn").addEventListener("click", () => netSvg.transition().duration(220).call(zoomBehavior.scaleBy, 1.3));
  if ($("#zoomOut")) $("#zoomOut").addEventListener("click", () => netSvg.transition().duration(220).call(zoomBehavior.scaleBy, 0.77));
  if ($("#zoomReset")) $("#zoomReset").addEventListener("click", () => {
    netSvg.transition().duration(250).call(zoomBehavior.transform, d3.zoomIdentity);
    drawNet();
  });

  const colorOf = id => {
    const g = mainGenre.get(id);
    return !g ? COLORS.none : (g === "Oceanus Folk" ? COLORS.of : COLORS.other);
  };
  const radius = d => d.isCenter ? 17 : Math.min(18, 6 + 3.1 * Math.sqrt(d.weight));

  let currentTopIds = new Set();

  function drawNet() {
    const ego = buildEgo();
    netSvg.call(zoomBehavior.transform, d3.zoomIdentity);

    if (state.center == null) {
      layer.selectAll("*").remove();
      netSvg.selectAll(".emptymsg").remove();
      netSvg.append("text").attr("class", "emptymsg").attr("x", W3 / 2).attr("y", H3 / 2).attr("text-anchor", "middle").attr("fill", COLORS.muted)
        .text("Select an artist to inspect their network.");
      $("#status").textContent = "";
      return;
    }

    const nodes = ego.nodes.map(d => ({ ...d }));
    const links = ego.links.map(d => ({ ...d }));
    const cxn = W3 / 2, cyn = H3 / 2;

    nodes[0].fx = cxn; nodes[0].fy = cyn;
    nodes.slice(1).forEach((d, i) => {
      const ang = (i / Math.max(1, nodes.length - 1)) * 2 * Math.PI - Math.PI / 2;
      const ringR = 140 + (i % 2) * 35;
      d.x = cxn + ringR * Math.cos(ang);
      d.y = cyn + ringR * Math.sin(ang);
    });

    const sim = d3.forceSimulation(nodes)
      .force("link", d3.forceLink(links).id(d => d.id).distance(d => d.center ? 175 - 12 * Math.min(d.weight, 6) : 70).strength(d => d.center ? 0.55 : 0.04))
      .force("charge", d3.forceManyBody().strength(-165))
      .force("collide", d3.forceCollide().radius(d => radius(d) + 14).iterations(2))
      .force("x", d3.forceX(cxn).strength(0.045)).force("y", d3.forceY(cyn).strength(0.045))
      .stop();

    for (let i = 0; i < 320; i++) sim.tick();
    for (const d of nodes) {
      d.x = Math.max(38, Math.min(W3 - 38, d.x));
      d.y = Math.max(34, Math.min(H3 - 34, d.y));
    }

    const pos = new Map(nodes.map(d => [d.id, d]));
    layer.selectAll("*").remove();

    const directed = state.mode !== "collab";
    const markerId = state.mode === "by" ? "url(#arr-in)" : (state.mode === "out" ? "url(#arr-out)" : null);

    const weightStroke = w => {
      if (w <= 1) return 1.8;
      if (w <= 2) return 2.8;
      if (w <= 4) return 4.0;
      if (w <= 7) return 5.2;
      return 6.5;
    };
    const weightOpacity = w => {
      if (w <= 1) return 0.52;
      if (w <= 2) return 0.68;
      if (w <= 4) return 0.82;
      return 0.94;
    };

    const linkPathD = d => {
      const a = pos.get(d.source.id ?? d.source);
      const b = pos.get(d.target.id ?? d.target);
      if (!a || !b) return "";

      let from = a, to = b;
      if (directed && d.center && state.mode === "by") {
        from = b; to = a;
      }
      const dx = to.x - from.x, dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const startOff = radius(from) + 1;
      const endOff = (directed && d.center) ? (radius(to) + 10) : (radius(to) + 1);
      const sx = from.x + (dx / len) * startOff;
      const sy = from.y + (dy / len) * startOff;
      const tx = to.x - (dx / len) * endOff;
      const ty = to.y - (dy / len) * endOff;

      if (!d.center) {
        // Gentle quadratic arc for alter-to-alter collaboration links
        const mx = (sx + tx) / 2 - (dy / len) * 18;
        const my = (sy + ty) / 2 + (dx / len) * 18;
        return `M${sx},${sy}Q${mx},${my} ${tx},${ty}`;
      }
      return `M${sx},${sy}L${tx},${ty}`;
    };

    const lg = layer.append("g").selectAll("path").data(links).join("path").attr("class", "link")
      .attr("d", linkPathD)
      .attr("stroke-width", d => d.center ? weightStroke(d.weight) : 1.05)
      .attr("stroke-opacity", d => d.center ? weightOpacity(d.weight) : 0.24)
      .attr("stroke-dasharray", d => d.center ? null : "3,2")
      .attr("marker-end", d => directed && d.center ? markerId : null);

    lg.on("mouseenter", (ev, d) => {
      const s = pos.get(d.source.id ?? d.source);
      const t = pos.get(d.target.id ?? d.target);
      if (!s || !t) return;
      d3.select(ev.currentTarget).classed("hi", true);

      let tooltipText = "";
      if (state.mode === "collab") {
        tooltipText = `<b>${aName(s.id)} &amp; ${aName(t.id)}</b><br>${d.weight} co-credited collaboration work(s)`;
      } else {
        const mechCounts = d3.rollup(d.rels || [], v => v.length, r => r.code);
        const mechList = [...mechCounts.entries()].map(([c, n]) => `${n}× ${TYPE_LABEL[c] || c}`).join(" · ");
        if (state.mode === "by") {
          tooltipText = `<b>${aName(s.id === state.center ? t.id : s.id)} → ${aName(state.center)}</b><br>${d.weight} predecessor influence link(s)${mechList ? `<br><span style="opacity:0.85">${mechList}</span>` : ""}`;
        } else {
          tooltipText = `<b>${aName(state.center)} → ${aName(s.id === state.center ? t.id : s.id)}</b><br>${d.weight} successor influence link(s)${mechList ? `<br><span style="opacity:0.85">${mechList}</span>` : ""}`;
        }
      }
      showTip(ev, tooltipText);
    }).on("mouseleave", ev => {
      d3.select(ev.currentTarget).classed("hi", false);
      hideTip();
    });

    currentTopIds = new Set(nodes.slice(1).sort((p, q) => q.weight - p.weight).slice(0, 10).map(d => d.id));
    const ng = layer.append("g").selectAll("g").data(nodes).join("g")
      .attr("class", d => "node" + (d.isCenter ? " center" : ""))
      .attr("transform", d => `translate(${d.x},${d.y})`)
      .attr("tabindex", 0).attr("role", "button")
      .attr("aria-label", d => `${aName(d.id)}${d.isCenter ? ", selected center artist" : `, ${d.weight} link(s)`}`);

    ng.filter(d => d.isCenter).append("circle")
      .attr("class", "node-halo")
      .attr("r", d => radius(d) + 5);

    ng.append("circle").attr("class", "node-core").attr("r", radius).attr("fill", d => d.isCenter ? COLORS.center : colorOf(d.id));

    const positionLabels = () => {
      ng.selectAll("text").each(function (d) {
        const ang = d.isCenter ? -Math.PI / 2 : Math.atan2(d.y - cyn, d.x - cxn);
        const co = Math.cos(ang), r = radius(d) + 6;
        d3.select(this)
          .attr("x", co * r).attr("y", Math.sin(ang) * r + 4)
          .attr("text-anchor", d.isCenter ? "middle" : (co > 0.25 ? "start" : co < -0.25 ? "end" : "middle"));
      });
    };

    ng.append("text").text(d => (d.isCenter || d.id === state.selected || currentTopIds.has(d.id)) ? aName(d.id) : "");
    positionLabels();

    // Drag non-center nodes to detangle clusters
    const drag = d3.drag()
      .filter(ev => !ev.ctrlKey && !ev.button)
      .on("start", function (ev, d) {
        if (d.isCenter) return;
        d3.select(this).raise();
      })
      .on("drag", function (ev, d) {
        if (d.isCenter) return;
        d.x = ev.x;
        d.y = ev.y;
        d3.select(this).attr("transform", `translate(${d.x},${d.y})`);
        lg.attr("d", linkPathD);
        positionLabels();
      });
    ng.call(drag);

    const act = (ev, d) => {
      state.selected = d.id;
      markSelected();
      showInfo(d);
    };

    ng.on("click", act)
      .on("dblclick", (ev, d) => {
        ev.stopPropagation();
        if (!d.isCenter) setCenter(d.id);
      })
      .on("keydown", (ev, d) => {
        if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); act(ev, d); }
      })
      .on("mouseenter", (ev, d) => {
        const ids = new Set([d.id]);
        links.forEach(l => {
          const s = l.source.id ?? l.source, t = l.target.id ?? l.target;
          if (s === d.id || t === d.id) { ids.add(s); ids.add(t); }
        });
        ng.classed("dim", n => !ids.has(n.id));
        lg.classed("dim", l => (l.source.id ?? l.source) !== d.id && (l.target.id ?? l.target) !== d.id)
          .classed("hi", l => (l.source.id ?? l.source) === d.id || (l.target.id ?? l.target) === d.id);

        const relLabel = state.mode === "collab" ? "shared collaboration(s)" : (state.mode === "by" ? "incoming influence link(s)" : "outgoing influence link(s)");
        showTip(ev, `<b>${aName(d.id)}</b>${d.isCenter ? " (Active Center)" : `<br>${d.weight} ${relLabel}`}<br>Primary Genre: ${mainGenre.get(d.id) || "Unlisted"}${d.isCenter ? "" : "<br><i>Click to inspect · Double-click to center</i>"}`);
      })
      .on("mousemove", ev => {
        tip.style("left", Math.min(ev.clientX + 14, window.innerWidth - 315) + "px")
          .style("top", Math.min(ev.clientY + 14, window.innerHeight - 130) + "px");
      })
      .on("mouseleave", () => {
        ng.classed("dim", false);
        lg.classed("dim", false).classed("hi", false);
        hideTip();
      });

    layer.style("opacity", 1);
    netSvg.selectAll(".emptymsg").remove();

    if (!ego.total) {
      netSvg.append("text").attr("class", "emptymsg").attr("x", W3 / 2).attr("y", H3 / 2 + 72).attr("text-anchor", "middle").attr("fill", COLORS.muted)
        .text("No connections found for this artist under current filters.");
    }

    const modeLabels = {
      collab: "Collaborators (co-credited)",
      by: "Influenced by (predecessors)",
      out: "Influenced (successors)"
    };
    const yrs = state.range ? `${state.range[0]}–${state.range[1]}` : "all years";
    const gText = state.genre === "all" ? "" : ` · Genre: ${state.genre === "of" ? "Oceanus Folk" : "Other"}`;
    const tText = state.type === "all" || state.mode === "collab" ? "" : ` · Link: ${TYPE_LABEL[state.type] || state.type}`;

    $("#status").textContent = `${aName(state.center)} (${mainGenre.get(state.center) || "no works listed"}) · ${modeLabels[state.mode]} · showing ${ego.shown} of ${ego.total}${gText}${tText} · ${yrs}`;

    const typeWrapper = $("#typeSelWrapper");
    const typeSelect = $("#typeSel");
    if (state.mode === "collab") {
      typeSelect.disabled = true;
      typeWrapper.title = "Link mechanism filtering applies to influence relationship modes";
    } else {
      typeSelect.disabled = false;
      typeWrapper.title = "Filter by influence connection mechanism";
    }

    const ewArrowSample = $("#ewArrowSample");
    if (ewArrowSample) {
      ewArrowSample.style.display = state.mode === "collab" ? "none" : "inline-flex";
    }
  }

  function markSelected() {
    layer.selectAll(".node").classed("sel", d => d.id === state.selected && !d.isCenter);
    // Reveal label dynamically for newly selected node even if outside top 10
    layer.selectAll(".node text").text(d => (d.isCenter || d.id === state.selected || currentTopIds.has(d.id)) ? aName(d.id) : "");
  }

  // ------------------------------------------------------------------ DETAILS PANEL (TAB 2)
  const wLabel = id => {
    const w = works.get(id);
    return w ? `"${w.name}" (${w.type}, ${w.genre}, ${w.year})` : aName(id);
  };

  function openInComparison(artistId) {
    if (!state.compareIds.includes(artistId)) {
      state.compareIds = [artistId, state.compareIds[0], state.compareIds[1]];
      document.querySelectorAll(".comparison-search").forEach((inp, i) => {
        inp.value = aName(state.compareIds[i]);
      });
    }
    switchTab("compare");
  }

  function showInfo(d) {
    const body = d3.select("#infoBody");
    body.html("");
    if (!d) {
      body.append("p").attr("class", "section-note").text("Select a network node to view details.");
      return;
    }

    const id = d.id, a = artists.get(id);
    const cs = artistCredits.get(id) || [];
    const ws = [...new Set(cs.filter(c => c.role !== "R").map(c => works.get(c.w)))].filter(Boolean);
    const years = ws.map(w => w.year).filter(Boolean);
    const g = mainGenre.get(id) || "Unlisted";
    const roles = [...new Set(cs.map(c => ROLE_NAME[c.role]).filter(Boolean))];

    body.append("h3").text(a.name + (a.stage ? ` (${a.stage})` : ""));
    const metadata = [
      ["Artist type", a.kind],
      ["Primary genre", g],
      ["Works", ws.length],
      ...(years.length ? [["Active", `${d3.min(years)}–${d3.max(years)}`]] : []),
      ...(roles.length ? [["Roles", roles.join(", ")]] : []),
      ["Artist id", `#${id}`]
    ];
    const metadataGrid = body.append("div").attr("class", "artist-meta");
    metadata.forEach(([label, value]) => {
      const item = metadataGrid.append("div").attr("class", "artist-meta-item");
      item.append("span").attr("class", "artist-meta-label").text(label);
      item.append("span").attr("class", "artist-meta-value").text(value);
    });

    if (d.isCenter) {
      const groups = (memberOf.get(id) || []).map(aName);
      if (groups.length) {
        body.append("p").html(`<b>Band Affiliation:</b> Member of ${groups.join(", ")}`);
      }

      const cWorks = [...new Set((artistCredits.get(id) || []).map(x => x.w))];
      const partnerIds = new Set();
      for (const w of cWorks) {
        for (const cr of workCredits.get(w) || []) {
          if (cr.a !== id) partnerIds.add(cr.a);
        }
      }

      const inflBySet = new Set();
      for (const w of cWorks) {
        for (const e of bySource.get(w) || []) {
          for (const pa of creditedArtists(e.t)) inflBySet.add(pa);
        }
      }
      for (const e of bySource.get(id) || []) {
        for (const pa of creditedArtists(e.t)) inflBySet.add(pa);
      }

      const inflOutSet = new Set();
      for (const w of cWorks) {
        for (const e of byTarget.get(w) || []) {
          for (const pa of creditedArtists(e.s)) inflOutSet.add(pa);
        }
      }
      for (const e of byTarget.get(id) || []) {
        for (const pa of creditedArtists(e.s)) inflOutSet.add(pa);
      }

      const pillsDiv = body.append("div").attr("class", "metric-strip");
      pillsDiv.append("span").attr("class", "metric-tag").text(`${ws.length} Total Works`);
      pillsDiv.append("span").attr("class", "metric-tag").text(`${partnerIds.size} Collaborators`);
      pillsDiv.append("span").attr("class", "metric-tag").text(`${inflBySet.size} Predecessors`);
      pillsDiv.append("span").attr("class", "metric-tag").text(`${inflOutSet.size} Successors`);

      const actions = body.append("div").attr("class", "dossier-actions");
      actions.append("button")
        .attr("type", "button")
        .attr("class", "btn-compare-shortcut")
        .text(`Compare ${a.name} in Career View →`)
        .on("click", () => openInComparison(id));

      body.append("p").attr("class", "section-note").style("margin-top", "10px").text(
        "Click any node in the network to inspect shared songs, credit roles, and stylistic links."
      );
      return;
    }

    const verbs = r => {
      if (r.kind === "collab") {
        const rlist = r.roles.map(x => ROLE_NAME[x]).filter((v, i, arr) => arr.indexOf(v) === i).join(" & ");
        return `${wLabel(r.work)} (Roles: ${rlist})`;
      }
      if (r.mine == null) {
        return state.mode === "by"
          ? `${aName(state.center)} was influenced by ${aName(id)} (artist-level stylistic link)`
          : `${aName(id)} was influenced by ${aName(state.center)} (artist-level stylistic link)`;
      }
      return state.mode === "by"
        ? `${wLabel(r.mine)} ${TYPE_VERB[r.code] || "influenced by"} ${wLabel(r.theirs)}`
        : `${wLabel(r.theirs)} ${TYPE_VERB[r.code] || "influenced by"} ${wLabel(r.mine)}`;
    };

    body.append("p").html(`<b>${d.weight} connection(s)</b> with <b>${aName(state.center)}</b>:`);
    const ul = body.append("ul");
    d.rels.slice(0, 8).forEach(r => ul.append("li").text(verbs(r)));
    if (d.rels.length > 8) {
      body.append("p").attr("class", "meta-byline").text(`+ ${d.rels.length - 8} additional connection(s)`);
    }

    const actions = body.append("div").attr("class", "dossier-actions");
    actions.append("button")
      .attr("type", "button")
      .attr("class", "btn-center")
      .text(`Center Network on ${a.name}`)
      .on("click", () => setCenter(id));

    actions.append("button")
      .attr("type", "button")
      .attr("class", "btn-compare-shortcut")
      .text("Compare in Career View →")
      .on("click", () => openInComparison(id));
  }

  // ------------------------------------------------------------------ CAREER COMPARISON WITH SHARED SCALE & OVERLAY CHART
  function renderCareerComparison() {
    const grid = $("#comparisonGrid");
    if (!grid) return;

    grid.innerHTML = "";

    const seriesList = state.compareIds.map(id => {
      const a = artists.get(id);
      if (!a) return null;
      return { id, artist: a, ...getArtistYearlySeries(id) };
    }).filter(Boolean);

    const globalMaxW = Math.max(1, d3.max(seriesList, item => d3.max(item.series, d => d.works)) || 1);
    const globalMaxL = Math.max(1, d3.max(seriesList, item => d3.max(item.series, d => d.links)) || 1);

    seriesList.forEach((item, colIdx) => {
      const { id, artist: a, ws, series } = item;
      const years = ws.map(w => w.year).filter(Boolean);
      const g = mainGenre.get(id) || a.kind;
      const trackColor = COLORS.compare[colIdx % COLORS.compare.length];

      const partnerIds = new Set();
      for (const w of ws) {
        for (const cr of workCredits.get(w.id) || []) {
          if (cr.a !== id) partnerIds.add(cr.a);
        }
      }

      const inflBySet = new Set();
      for (const w of ws) {
        for (const e of bySource.get(w.id) || []) {
          for (const pa of creditedArtists(e.t)) inflBySet.add(pa);
        }
      }
      for (const e of bySource.get(id) || []) {
        for (const pa of creditedArtists(e.t)) inflBySet.add(pa);
      }

      const inflOutSet = new Set();
      for (const w of ws) {
        for (const e of byTarget.get(w.id) || []) {
          for (const pa of creditedArtists(e.s)) inflOutSet.add(pa);
        }
      }
      for (const e of byTarget.get(id) || []) {
        for (const pa of creditedArtists(e.s)) inflOutSet.add(pa);
      }

      const isActive = (id === state.center);
      const card = document.createElement("div");
      card.className = `dossier-card ${isActive ? "active-center" : ""}`;

      card.innerHTML = `
        <div>
          <div class="card-masthead">
            <h4>
              <i class="track-swatch" style="background:${trackColor}"></i>
              <span>${a.name}${a.stage ? ` (${a.stage})` : ""}</span>
              ${isActive ? "<span class='chip-tag' title='Active center artist' aria-label='Active center artist'>&#10003;</span>" : ""}
            </h4>
            <span>${a.kind} · Genre: <b>${g}</b> · Active ${years.length ? `${d3.min(years)}–${d3.max(years)}` : "Unlisted"}</span>
          </div>

          <div class="card-grid">
            <div class="card-cell">
              <span class="cell-num">${ws.length}</span>
              <span class="cell-lbl">Total Works</span>
            </div>
            <div class="card-cell">
              <span class="cell-num">${partnerIds.size}</span>
              <span class="cell-lbl">Collaborators</span>
            </div>
            <div class="card-cell">
              <span class="cell-num">${inflBySet.size}</span>
              <span class="cell-lbl">Influenced By</span>
            </div>
            <div class="card-cell ${inflOutSet.size > 100 ? "highlight-cell" : ""}">
              <span class="cell-num">${inflOutSet.size}</span>
              <span class="cell-lbl">Influenced Others</span>
            </div>
          </div>

          <div class="card-curve-wrap">
            <div class="curve-header">
              <span>Trajectory (${state.compareSharedScale ? "Shared" : "Own"} Scale)</span>
              <div>
                <span><i class="curve-legend-dot" style="background:${COLORS.bar2}"></i>Works</span>
                <span style="margin-left:6px;"><i class="curve-legend-dot" style="background:${trackColor}"></i>Influence</span>
              </div>
            </div>
            <svg class="comp-sparkline" id="spark-${colIdx}" viewBox="0 0 320 100" role="img" aria-label="${a.name} timeline sparkline"></svg>
          </div>
        </div>

        <button type="button" class="btn-subtle comp-jump-btn" data-id="${id}">
          Inspect ${a.name} in Network
        </button>
      `;

      grid.appendChild(card);

      drawComparisonSparkline(
        `#spark-${colIdx}`,
        id,
        series,
        trackColor,
        state.compareSharedScale ? globalMaxW : null,
        state.compareSharedScale ? globalMaxL : null
      );
    });

    grid.querySelectorAll(".comp-jump-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        setCenter(+btn.dataset.id);
        switchTab("network");
      });
    });

    drawComparisonOverlay(seriesList);
  }

  function syncSparkCrosshairs(year) {
    d3.selectAll(".comp-crosshair").each(function () {
      const lineEl = d3.select(this);
      if (year == null) {
        lineEl.style("opacity", 0);
      } else {
        const xPos = +lineEl.attr(`data-x-${year}`);
        if (!Number.isNaN(xPos)) lineEl.attr("x1", xPos).attr("x2", xPos).style("opacity", 0.55);
      }
    });
  }

  function drawComparisonSparkline(svgSelector, artistId, series, lineColor, forcedMaxW, forcedMaxL) {
    const svg = d3.select(svgSelector);
    if (svg.empty()) return;

    const Ws = 320, Hs = 100, Ms = { t: 10, r: 28, b: 20, l: 26 };
    const x = d3.scaleBand().domain(YEARS).range([Ms.l, Ws - Ms.r]).paddingInner(0.18);

    const maxW = forcedMaxW || Math.max(1, d3.max(series, d => d.works));
    const maxL = forcedMaxL || Math.max(1, d3.max(series, d => d.links));

    const yWorks = d3.scaleLinear().domain([0, maxW]).range([Hs - Ms.b, Ms.t]);
    const yLinks = d3.scaleLinear().domain([0, maxL]).range([Hs - Ms.b, Ms.t]);

    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Hs - Ms.b})`)
      .call(d3.axisBottom(x).tickValues([2010, 2020, 2030, 2040]).tickSize(3));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${Ms.l},0)`)
      .call(d3.axisLeft(yWorks).ticks(2).tickFormat(d3.format("d")));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${Ws - Ms.r},0)`)
      .call(d3.axisRight(yLinks).ticks(2).tickFormat(d3.format("d")));

    svg.append("g").selectAll("rect").data(series.filter(d => d.works > 0)).join("rect")
      .attr("x", d => x(d.year)).attr("width", x.bandwidth())
      .attr("y", d => yWorks(d.works))
      .attr("height", d => yWorks(0) - yWorks(d.works))
      .attr("fill", COLORS.bar2).attr("opacity", 0.8);

    svg.append("path").attr("fill", lineColor).attr("fill-opacity", 0.1)
      .attr("d", d3.area().x(d => x(d.year) + x.bandwidth() / 2).y0(Hs - Ms.b).y1(d => yLinks(d.links))(series));

    svg.append("path").attr("fill", "none").attr("stroke", lineColor).attr("stroke-width", 2.0)
      .attr("d", d3.line().x(d => x(d.year) + x.bandwidth() / 2).y(d => yLinks(d.links))(series));

    svg.append("g").selectAll("circle").data(series.filter(d => d.links > 0)).join("circle")
      .attr("cx", d => x(d.year) + x.bandwidth() / 2)
      .attr("cy", d => yLinks(d.links))
      .attr("r", 2.4).attr("fill", lineColor);

    const ch = svg.append("line")
      .attr("class", "comp-crosshair")
      .attr("y1", Ms.t).attr("y2", Hs - Ms.b)
      .attr("stroke", COLORS.ink).attr("stroke-width", 1).attr("stroke-dasharray", "2 2")
      .style("opacity", 0).style("pointer-events", "none");
    YEARS.forEach(y => ch.attr(`data-x-${y}`, x(y) + x.bandwidth() / 2));

    svg.append("rect")
      .attr("x", Ms.l).attr("y", Ms.t).attr("width", Ws - Ms.l - Ms.r).attr("height", Hs - Ms.t - Ms.b)
      .attr("fill", "transparent")
      .on("mousemove", ev => {
        const [px] = d3.pointer(ev, svg.node());
        const idx = Math.max(0, Math.min(YEARS.length - 1, Math.floor((px - Ms.l) / x.step())));
        const pt = series[idx];
        syncSparkCrosshairs(pt.year);
        showTip(ev, `<b>${aName(artistId)} (${pt.year})</b><br>${pt.works} work(s) released<br>${pt.links} influence link(s)`);
      })
      .on("mouseleave", () => {
        syncSparkCrosshairs(null);
        hideTip();
      });
  }

  function drawComparisonOverlay(seriesList) {
    const svg = d3.select("#compareOverlayChart");
    const leg = $("#compareOverlayLegend");
    if (svg.empty()) return;

    svg.selectAll("*").remove();
    if (leg) {
      leg.innerHTML = seriesList.map((item, idx) => `
        <span class="legend-item">
          <i class="key-rule" style="background:${COLORS.compare[idx % COLORS.compare.length]}; height:3px;"></i>
          ${item.artist.name}
        </span>
      `).join("");
    }

    const Wo = 820, Ho = 220, Mo = { t: 22, r: 28, b: 32, l: 48 };
    const x = d3.scaleBand().domain(YEARS).range([Mo.l, Wo - Mo.r]).paddingInner(0.15);
    const maxL = Math.max(1, d3.max(seriesList, item => d3.max(item.series, d => d.links)) || 1);
    const y = d3.scaleLinear().domain([0, maxL * 1.12]).range([Ho - Mo.b, Mo.t]);

    svg.append("g").selectAll("line").data(y.ticks(5)).join("line")
      .attr("class", "grid-line")
      .attr("x1", Mo.l).attr("x2", Wo - Mo.r)
      .attr("y1", d => y(d)).attr("y2", d => y(d));

    svg.append("g").attr("class", "axis").attr("transform", `translate(0,${Ho - Mo.b})`)
      .call(d3.axisBottom(x).tickValues(YEARS.filter(yr => yr % 5 === 0)).tickSizeOuter(0));
    svg.append("g").attr("class", "axis").attr("transform", `translate(${Mo.l},0)`)
      .call(d3.axisLeft(y).ticks(5).tickFormat(d3.format("d")));

    svg.append("text").attr("x", 10).attr("y", 14).attr("font-size", 9.5).attr("font-weight", 750).attr("fill", COLORS.muted)
      .text("Yearly influence links (incoming + outgoing)");

    const lineGen = d3.line().x(d => x(d.year) + x.bandwidth() / 2).y(d => y(d.links)).curve(d3.curveMonotoneX);

    seriesList.forEach((item, idx) => {
      const col = COLORS.compare[idx % COLORS.compare.length];
      svg.append("path")
        .attr("fill", "none")
        .attr("stroke", col)
        .attr("stroke-width", 2.4)
        .attr("d", lineGen(item.series));

      svg.append("g").selectAll("circle").data(item.series.filter(d => d.links > 0)).join("circle")
        .attr("cx", d => x(d.year) + x.bandwidth() / 2)
        .attr("cy", d => y(d.links))
        .attr("r", 3)
        .attr("fill", col)
        .attr("stroke", "#fdfaf4")
        .attr("stroke-width", 0.9);
    });

    const ch = svg.append("line")
      .attr("y1", Mo.t).attr("y2", Ho - Mo.b)
      .attr("stroke", COLORS.ink).attr("stroke-width", 1).attr("stroke-dasharray", "2 2")
      .style("opacity", 0).style("pointer-events", "none");

    svg.append("rect")
      .attr("x", Mo.l).attr("y", Mo.t).attr("width", Wo - Mo.l - Mo.r).attr("height", Ho - Mo.t - Mo.b)
      .attr("fill", "transparent")
      .on("mousemove", ev => {
        const [px] = d3.pointer(ev, svg.node());
        const idx = Math.max(0, Math.min(YEARS.length - 1, Math.floor((px - Mo.l) / x.step())));
        const yr = YEARS[idx];
        const xPos = x(yr) + x.bandwidth() / 2;
        ch.attr("x1", xPos).attr("x2", xPos).style("opacity", 0.55);

        const rows = seriesList.map((item, i) => {
          const pt = item.series[idx];
          return `<span style="color:${COLORS.compare[i]}">●</span> <b>${item.artist.name}</b>: ${pt.links} link(s), ${pt.works} work(s)`;
        }).join("<br>");
        showTip(ev, `<b>Year ${yr}</b><br>${rows}`);
      })
      .on("mouseleave", () => {
        ch.style("opacity", 0);
        hideTip();
      });
  }

  function populateComparisonSelectors() {
    document.querySelectorAll(".comparison-search").forEach((input, index) => {
      const results = document.getElementById(input.getAttribute("aria-controls"));
      if (!results) return;
      let hits = [];
      let active = -1;
      input.value = aName(state.compareIds[index]);

      const closeResults = () => {
        results.hidden = true;
        input.setAttribute("aria-expanded", "false");
      };
      const chooseArtist = artist => {
        state.compareIds[index] = artist.id;
        input.value = artist.name;
        closeResults();
        renderCareerComparison();
      };

      const updateResults = value => {
        const term = value.trim().toLowerCase();
        if (term.length === 1) {
          closeResults();
          hits = [];
          return;
        }

        hits = searchArtists(term);
        active = hits.length ? 0 : -1;
        results.replaceChildren();
        hits.forEach((artist, hitIndex) => {
          const item = document.createElement("li");
          item.setAttribute("role", "option");
          item.setAttribute("aria-selected", hitIndex === active);
          item.dataset.index = hitIndex;
          item.textContent = `${artist.name} · ${mainGenre.get(artist.id) || artist.kind} · ${workCount.get(artist.id) || 0} works`;
          results.appendChild(item);
        });
        if (!hits.length) {
          const item = document.createElement("li");
          item.textContent = "No matching artist found";
          results.appendChild(item);
        }
        results.hidden = false;
        input.setAttribute("aria-expanded", "true");
      };

      input.addEventListener("input", () => updateResults(input.value));
      input.addEventListener("focus", () => {
        const currentArtist = input.value.trim() === aName(state.compareIds[index]);
        updateResults(currentArtist ? "" : input.value);
      });

      input.addEventListener("keydown", event => {
        if (event.key === "Escape") {
          input.value = aName(state.compareIds[index]);
          closeResults();
        } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          if (!hits.length) return;
          event.preventDefault();
          active = (active + (event.key === "ArrowDown" ? 1 : -1) + hits.length) % hits.length;
          [...results.children].forEach((item, itemIndex) => {
            item.setAttribute("aria-selected", itemIndex === active);
          });
        } else if (event.key === "Enter" && hits.length) {
          event.preventDefault();
          chooseArtist(hits[Math.max(0, active)]);
        }
      });

      results.addEventListener("mousedown", event => event.preventDefault());
      results.addEventListener("click", event => {
        const item = event.target.closest("li[data-index]");
        if (item) chooseArtist(hits[+item.dataset.index]);
      });
      input.addEventListener("blur", () => {
        closeResults();
        input.value = aName(state.compareIds[index]);
      });
    });

    const resetBtn = $("#resetCanonicalTrio");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.compareIds = [SAILOR, CHAO, MAYA];
        document.querySelectorAll(".comparison-search").forEach((inp, i) => {
          inp.value = aName(state.compareIds[i]);
        });
        renderCareerComparison();
      });
    }

    const scaleToggle = $("#compareScaleToggle");
    const scaleExplainer = $("#scaleExplainer");
    if (scaleToggle) {
      scaleToggle.addEventListener("click", () => {
        state.compareSharedScale = !state.compareSharedScale;
        scaleToggle.setAttribute("aria-pressed", state.compareSharedScale ? "true" : "false");
        scaleToggle.textContent = state.compareSharedScale ? "Scale: Shared axis" : "Scale: Individual axis";
        if (scaleExplainer) {
          scaleExplainer.innerHTML = state.compareSharedScale
            ? "<b>Y-axis scale — Shared axis:</b> All three artist sparklines use the same vertical axis range (set by the highest peak among the three). This lets you compare true volume and reach fairly; switch to <em>Individual axis</em> to zoom each chart to its own peak and inspect quieter careers in detail."
            : "<b>Y-axis scale — Individual axis:</b> Each artist sparkline zooms to its own personal peak on the vertical axis. This makes it easy to inspect the timing and shape of quieter careers without flattening smaller waves; switch to <em>Shared axis</em> to compare absolute magnitudes fairly.";
        }
        renderCareerComparison();
      });
    }
  }

  // ------------------------------------------------------------------ CONTROLS & EVENTS
  function writeHash() {
    const p = new URLSearchParams({
      tab: state.activeTab,
      mode: state.mode
    });
    if (state.center != null) p.set("artist", state.center);
    if (state.range) p.set("years", state.range.join("-"));
    history.replaceState(null, "", "#" + p);
  }

  function updateOverview() {
    bars.attr("fill-opacity", d => !state.range || (d.year >= state.range[0] && d.year <= state.range[1]) ? 0.85 : 0.24);
    if (state.range) {
      shade.attr("display", null)
        .attr("x", xb(state.range[0]) - 2)
        .attr("width", xb(state.range[1]) + xb.bandwidth() - xb(state.range[0]) + 4);
      const sel = data1.filter(d => d.year >= state.range[0] && d.year <= state.range[1]);
      const tot = d3.sum(sel, d => d.edges);
      $("#rangeText").textContent = `Selected: ${state.range[0]} to ${state.range[1]} (${tot} influence links)`;
      gBrush.call(brush.move, [xb(state.range[0]), xb(state.range[1]) + xb.bandwidth()]);
    } else {
      shade.attr("display", "none");
      $("#rangeText").textContent = "All years displayed (2010–2040)";
      gBrush.call(brush.move, null);
    }
    const yf = $("#yFrom"), yt = $("#yTo");
    if (yf) yf.value = state.range ? state.range[0] : Y0;
    if (yt) yt.value = state.range ? state.range[1] : Y1;

    const nyf = $("#netYearFrom"), nyt = $("#netYearTo");
    if (nyf) nyf.value = state.range ? state.range[0] : Y0;
    if (nyt) nyt.value = state.range ? state.range[1] : Y1;

    document.querySelectorAll(".btn-preset").forEach(btn => {
      const rng = btn.dataset.range;
      if (rng === "all") {
        btn.classList.toggle("active", state.range == null);
      } else {
        const [a, b] = rng.split("-").map(Number);
        btn.classList.toggle("active", state.range && state.range[0] === a && state.range[1] === b);
      }
    });

    updateKpis();
  }

  function refresh(keepSelection) {
    if (!keepSelection) state.selected = null;
    updateOverview();
    renderGenreDiffusion();
    updateModeUI();
    updatePresetChipsUI();
    drawStrip();
    drawNet();
    renderCareerComparison();
    writeHash();

    const centerNode = layer.selectAll(".node").filter(d => d.isCenter);
    if (state.selected == null) {
      showInfo(centerNode.empty() ? null : centerNode.datum());
    } else {
      markSelected();
    }
  }

  function setRange(r) {
    state.range = r;
    refresh(false);
  }

  function setCenter(id) {
    state.center = id;
    refresh(false);
  }

  const yearOpts = YEARS.map(y => `<option value="${y}">${y}</option>`).join("");
  ["#yFrom", "#yTo", "#netYearFrom", "#netYearTo"].forEach(selId => {
    const el = $(selId);
    if (el) el.innerHTML = yearOpts;
  });
  if ($("#yTo")) $("#yTo").value = Y1;
  if ($("#netYearTo")) $("#netYearTo").value = Y1;

  const rangeFromOverview = () => {
    const a = +$("#yFrom").value, b = +$("#yTo").value;
    const full = a === Y0 && b === Y1;
    setRange(full ? null : [Math.min(a, b), Math.max(a, b)]);
  };

  const rangeFromNetwork = () => {
    const a = +$("#netYearFrom").value, b = +$("#netYearTo").value;
    const full = a === Y0 && b === Y1;
    setRange(full ? null : [Math.min(a, b), Math.max(a, b)]);
  };

  if ($("#yFrom")) $("#yFrom").addEventListener("change", rangeFromOverview);
  if ($("#yTo")) $("#yTo").addEventListener("change", rangeFromOverview);
  if ($("#clearRange")) $("#clearRange").addEventListener("click", () => setRange(null));

  if ($("#netYearFrom")) $("#netYearFrom").addEventListener("change", rangeFromNetwork);
  if ($("#netYearTo")) $("#netYearTo").addEventListener("change", rangeFromNetwork);
  if ($("#netResetYear")) $("#netResetYear").addEventListener("click", () => setRange(null));

  document.querySelectorAll(".btn-preset").forEach(btn => {
    btn.addEventListener("click", () => {
      const rng = btn.dataset.range;
      if (rng === "all") {
        setRange(null);
      } else {
        const [a, b] = rng.split("-").map(Number);
        setRange([a, b]);
      }
    });
  });

  if ($("#genreSel")) {
    $("#genreSel").addEventListener("change", e => {
      state.genre = e.target.value;
      refresh(false);
    });
  }

  if ($("#typeSel")) {
    $("#typeSel").addEventListener("change", e => {
      state.type = e.target.value;
      refresh(false);
    });
  }

  if ($("#cap")) {
    $("#cap").addEventListener("change", e => {
      state.cap = +e.target.value;
      refresh(false);
    });
  }

  if ($("#srcGenre")) {
    $("#srcGenre").addEventListener("change", e => {
      state.srcGenre = e.target.value;
      drawOverview();
      updateOverview();
    });
  }

  if ($("#markRel")) {
    $("#markRel").addEventListener("change", e => {
      gMarks.attr("display", e.target.checked ? null : "none");
      const leg = $("#markLegend");
      if (leg) leg.style.display = e.target.checked ? "inline-flex" : "none";
    });
  }

  // ------------------------------------------------------------------ INITIALIZATION & HASH PARSING
  function applyHash() {
    const hp = new URLSearchParams(location.hash.slice(1));
    state.center = hp.get("artist") && artists.has(+hp.get("artist")) ? +hp.get("artist") : SAILOR;
    if (["collab", "by", "out"].includes(hp.get("mode"))) {
      state.mode = hp.get("mode");
    }
    if (["timeline", "network", "compare"].includes(hp.get("tab"))) {
      state.activeTab = hp.get("tab");
    }
    state.range = null;
    if (/^\d{4}-\d{4}$/.test(hp.get("years") || "")) {
      const [a, b] = hp.get("years").split("-").map(Number);
      if (a >= Y0 && b <= Y1 && a <= b) state.range = [a, b];
    }
  }

  window.addEventListener("hashchange", () => {
    applyHash();
    switchTab(state.activeTab);
    refresh(false);
  });

  applyHash();
  populateComparisonSelectors();
  drawOverview();
  renderGenreDiffusion();
  switchTab(state.activeTab);
  refresh(false);
})();
