(() => {
  const grid = document.getElementById("digest-grid");
  const status = document.getElementById("system-status");
  const search = document.getElementById("search-input");
  const topicFilter = document.getElementById("topic-filter");
  const channelFilter = document.getElementById("channel-filter");
  const resultsCount = document.getElementById("results-count");
  const refreshButton = document.getElementById("refresh-button");
  const loadMore = document.getElementById("load-more");
  const pageSize = 5;
  let allItems = [];
  let visibleItems = [];
  let shown = pageSize;

  const dateLabel = (value) => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Recently";
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date);
  };
  const relativeTime = (value) => {
    if (!value) return "Waiting for first run";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Recently";
    const hours = Math.max(0, Math.floor((Date.now() - date.getTime()) / 3600000));
    if (hours < 1) return "Just now";
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };
  const setStatus = (state, text) => { status.dataset.state = state; status.lastElementChild.textContent = text; };
  const make = (tag, className, text) => { const el = document.createElement(tag); if (className) el.className = className; if (text !== undefined) el.textContent = text; return el; };
  const emptyState = (title, message, actionText = "Try again", onAction = fetchDigest) => {
    grid.replaceChildren();
    const card = make("section", "empty-state");
    card.append(make("span", "empty-icon", "✳"), make("h3", "", title), make("p", "", message));
    const actions = make("div", "empty-actions");
    const retry = make("button", "retry-link", actionText); retry.type = "button"; retry.addEventListener("click", onAction); actions.append(retry); card.append(actions); grid.append(card); loadMore.hidden = true;
  };
  const buildCard = (video) => {
    const card = make("article", "video-card"); const thumbWrap = make("div", "thumb-wrap"); const image = make("img", "video-thumb");
    image.src = video.thumbnail_url || `https://i.ytimg.com/vi/${encodeURIComponent(video.video_id)}/hqdefault.jpg`; image.alt = `Thumbnail for ${video.title}`; image.loading = "lazy"; image.referrerPolicy = "no-referrer"; image.addEventListener("error", () => { image.hidden = true; });
    const thumbnailLink = make("a", "thumbnail-link"); thumbnailLink.href = video.video_url; thumbnailLink.target = "_blank"; thumbnailLink.rel = "noopener noreferrer"; thumbnailLink.setAttribute("aria-label", `Watch ${video.title} on YouTube`); thumbnailLink.append(image, make("span", "watch-time", "▶ WATCH")); const backdrop = make("img", "thumb-backdrop"); backdrop.src = image.src; backdrop.alt = ""; backdrop.loading = "lazy"; backdrop.referrerPolicy = "no-referrer"; thumbWrap.append(backdrop, thumbnailLink);
    const content = make("div", "card-content"); const meta = make("div", "card-meta"); meta.append(make("span", "", `${video.channel_name} · ${dateLabel(video.published_at)}`), make("span", "topic-badge", video.topic || "Other")); meta.lastElementChild.dataset.topic = video.topic || "Other";
    const points = make("ul", "points"); (Array.isArray(video.key_points) ? video.key_points : []).slice(0, 5).forEach((point) => points.append(make("li", "", point)));
    const tools = make("div", "tools-row"); (Array.isArray(video.tools) ? video.tools : []).slice(0, 8).forEach((tool) => tools.append(make("span", "tool-chip", tool)));
    const footer = make("div", "card-footer"); footer.append(make("span", "", "SOURCE-GROUNDED")); const link = make("a", "watch-link", "Watch original ↗"); link.href = video.video_url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.setAttribute("aria-label", `Watch ${video.title} on YouTube`); footer.append(link);
    content.append(meta, make("h3", "video-title", video.title), make("div", "channel-line", "QUICK TAKE"), make("p", "tldr", video.tldr), points); if (tools.childElementCount) content.append(tools); content.append(footer); card.append(thumbWrap, content); return card;
  };
  const updateMetrics = () => { document.getElementById("metric-videos").textContent = String(allItems.length); document.getElementById("metric-channels").textContent = "6"; document.getElementById("metric-updated").textContent = relativeTime(allItems[0]?.published_at); };
  const render = () => {
    const needle = search.value.trim().toLowerCase(); const topic = topicFilter.value; const channel = channelFilter.value;
    visibleItems = allItems.filter((item) => { const matchesTopic = topic === "All topics" || item.topic === topic; const matchesChannel = !channel || item.channel_name === channel; const searchable = [item.title, item.tldr, item.channel_name, item.topic, ...(item.tools || []), ...(item.key_points || [])].join(" ").toLowerCase(); return matchesTopic && matchesChannel && (!needle || searchable.includes(needle)); });
    grid.replaceChildren(); if (!visibleItems.length) { const hasFilters = Boolean(needle || channel || (topic && topic !== "All topics")); emptyState(hasFilters ? "No matches this time." : "Your digest is warming up.", hasFilters ? "Try a different search, channel or topic." : "The scheduled worker is looking for new public videos and usable captions. Summaries will appear here as soon as the first successful run finishes.", hasFilters ? "Clear filters" : "Check again", hasFilters ? () => { search.value = ""; topicFilter.value = "All topics"; channelFilter.value = ""; render(); } : fetchDigest); resultsCount.textContent = hasFilters ? "No results" : "Waiting for first summaries"; return; }
    visibleItems.slice(0, shown).forEach((item) => grid.append(buildCard(item))); resultsCount.textContent = `${visibleItems.length} ${visibleItems.length === 1 ? "video" : "videos"}`; loadMore.hidden = visibleItems.length <= shown; updateMetrics();
  };
  const populateFilters = (data) => { const topics = [...new Set([...(data.topics || []), ...allItems.map((i) => i.topic)])].filter(Boolean).sort(); const channels = [...new Set([...(data.channels || []), ...allItems.map((i) => i.channel_name)])].filter(Boolean).sort(); topicFilter.replaceChildren(new Option("All topics", "All topics")); channelFilter.replaceChildren(new Option("All channels", "")); topics.forEach((v) => topicFilter.add(new Option(v, v))); channels.forEach((v) => channelFilter.add(new Option(v, v))); };
  async function fetchDigest() {
    refreshButton.disabled = true; grid.setAttribute("aria-busy", "true"); if (!allItems.length) setStatus("loading", "Checking the digest…");
    try { const response = await fetch("/.netlify/functions/digest", { headers: { accept: "application/json" }, cache: "no-store" }); const data = await response.json(); if (!response.ok) { setStatus("error", "Setup needed"); emptyState("A small setup step remains.", data.error || "Digest service is unavailable."); resultsCount.textContent = "Digest unavailable"; return; } allItems = Array.isArray(data.items) ? data.items : []; populateFilters(data); updateMetrics(); setStatus("ready", data.status === "preview" ? "Sample preview" : allItems.length ? "Digest is live" : "Worker is ready"); render(); }
    catch (error) { console.error("Could not load digest.", error?.name || "unknown"); setStatus("error", "Connection issue"); emptyState("We lost the signal.", "Could not reach the digest service. Check the site connection and try again."); resultsCount.textContent = "Digest unavailable"; }
    finally { refreshButton.disabled = false; grid.setAttribute("aria-busy", "false"); }
  }

  const suggestionBox = make("div", "search-suggestions"); suggestionBox.hidden = true; search.closest(".search-box").append(suggestionBox);
  const updateSuggestions = () => { const query = search.value.trim().toLowerCase(); suggestionBox.replaceChildren(); const matches = query ? allItems.filter((item) => [item.title, item.channel_name, item.topic, ...(item.tools || [])].join(" ").toLowerCase().includes(query)).slice(0, 5) : []; suggestionBox.hidden = !matches.length; matches.forEach((video) => { const option = make("button", "search-suggestion"); option.type = "button"; const preview = make("img", "search-suggestion-thumb"); preview.src = video.thumbnail_url || `https://i.ytimg.com/vi/${encodeURIComponent(video.video_id)}/hqdefault.jpg`; preview.alt = ""; preview.loading = "lazy"; preview.referrerPolicy = "no-referrer"; const copy = make("span", "search-suggestion-copy"); copy.append(make("strong", "", video.title), make("small", "", video.channel_name)); option.append(preview, copy); option.addEventListener("mousedown", (event) => event.preventDefault()); option.addEventListener("click", () => window.open(video.video_url, "_blank", "noopener,noreferrer")); suggestionBox.append(option); }); };
  search.addEventListener("input", () => { shown = pageSize; render(); updateSuggestions(); }); search.addEventListener("focus", updateSuggestions); search.addEventListener("blur", () => setTimeout(() => { suggestionBox.hidden = true; }, 150));
  [topicFilter, channelFilter].forEach((control) => { control.addEventListener("input", () => { shown = pageSize; render(); }); control.addEventListener("change", () => { shown = pageSize; render(); }); });
  refreshButton.addEventListener("click", fetchDigest); loadMore.addEventListener("click", () => { shown += pageSize; render(); }); fetchDigest();
})();
