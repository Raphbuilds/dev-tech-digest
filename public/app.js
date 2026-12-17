(() => {
  const grid = document.getElementById("digest-grid");
  const status = document.getElementById("system-status");
  const search = document.getElementById("search-input");
  const topicFilter = document.getElementById("topic-filter");
  const channelFilter = document.getElementById("channel-filter");
  const resultsCount = document.getElementById("results-count");
  const refreshButton = document.getElementById("refresh-button");
  const loadMore = document.getElementById("load-more");
  const pageSize = 9;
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
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  const setStatus = (state, text) => {
    status.dataset.state = state;
    status.lastElementChild.textContent = text;
  };

  const make = (tag, className, text) => {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  };

  const emptyState = (title, message, actionText = "Try again", onAction = fetchDigest) => {
    grid.replaceChildren();
    const card = make("section", "empty-state");
    card.append(make("span", "empty-icon", "✳"), make("h3", "", title), make("p", "", message));
    const actions = make("div", "empty-actions");
    const retry = make("button", "retry-link", actionText);
    retry.type = "button";
    retry.addEventListener("click", onAction);
    actions.append(retry);
    card.append(actions);
    grid.append(card);
    loadMore.hidden = true;
  };

  const buildCard = (video) => {
    const card = make("article", "video-card");
    const thumbWrap = make("div", "thumb-wrap");
    const image = make("img", "video-thumb");
    image.src = video.thumbnail_url || `https://i.ytimg.com/vi/${encodeURIComponent(video.video_id)}/hqdefault.jpg`;
    image.alt = `Thumbnail for ${video.title}`;
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => { image.hidden = true; });
    const thumbnailLink = make("a", "thumbnail-link");
    thumbnailLink.href = video.video_url;
    thumbnailLink.target = "_blank";
    thumbnailLink.rel = "noopener noreferrer";
    thumbnailLink.setAttribute("aria-label", `Watch ${video.title} on YouTube`);
    const watchTime = make("span", "watch-time", "▶ WATCH");
    thumbnailLink.append(image, watchTime);
    thumbWrap.append(thumbnailLink);

    const content = make("div", "card-content");
    const meta = make("div", "card-meta");
    meta.append(
      make("span", "", `${video.channel_name} · ${dateLabel(video.published_at)}`),
      make("span", "topic-badge", video.topic || "Other"),
    );
    meta.lastElementChild.dataset.topic = video.topic || "Other";
    const title = make("h3", "video-title", video.title);
    const tldr = make("p", "tldr", video.tldr);
    const points = make("ul", "points");
    (Array.isArray(video.key_points) ? video.key_points : []).slice(0, 5).forEach((point) => {
      points.append(make("li", "", point));
    });
    const tools = make("div", "tools-row");
    (Array.isArray(video.tools) ? video.tools : []).slice(0, 8).forEach((tool) => {
      tools.append(make("span", "tool-chip", tool));
    });
    const footer = make("div", "card-footer");
    footer.append(
      make("span", "", "SOURCE-GROUNDED"),
      (() => {
        const link = make("a", "watch-link", "Watch original ↗");
        link.href = video.video_url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.setAttribute("aria-label", `Watch ${video.title} on YouTube`);
        return link;
      })(),
    );
    content.append(meta, title, make("div", "channel-line", "QUICK TAKE"), tldr, points);
    if (tools.childElementCount) content.append(tools);
    content.append(footer);
    card.append(thumbWrap, content);
    return card;
  };

  const updateMetrics = () => {
    document.getElementById("metric-videos").textContent = String(allItems.length);
    document.getElementById("metric-channels").textContent = String(
      new Set(allItems.map((item) => item.channel_name)).size || 6,
    );
    document.getElementById("metric-updated").textContent = relativeTime(allItems[0]?.published_at);
  };

  const render = () => {
    const needle = search.value.trim().toLowerCase();
    const topic = topicFilter.value;
    const channel = channelFilter.value;
    visibleItems = allItems.filter((item) => {
      const matchesTopic = topic === "All topics" || item.topic === topic;
      const matchesChannel = !channel || item.channel_name === channel;
      const searchable = [
        item.title, item.tldr, item.channel_name, item.topic,
        ...(Array.isArray(item.tools) ? item.tools : []),
        ...(Array.isArray(item.key_points) ? item.key_points : []),
      ].join(" ").toLowerCase();
      return matchesTopic && matchesChannel && (!needle || searchable.includes(needle));
    });

    grid.replaceChildren();
    if (!visibleItems.length) {
      const hasFilters = Boolean(needle || channel || (topic && topic !== "All topics"));
      emptyState(
        hasFilters ? "No matches this time." : "Your digest is warming up.",
        hasFilters
          ? "Try a different search, channel or topic."
          : "The scheduled worker is looking for new public videos and usable captions. Summaries will appear here as soon as the first successful run finishes.",
        hasFilters ? "Clear filters" : "Check again",
        hasFilters ? () => {
          search.value = "";
          topicFilter.value = "All topics";
          channelFilter.value = "";
          render();
        } : fetchDigest,
      );
      resultsCount.textContent = hasFilters ? "No results" : "Waiting for first summaries";
      return;
    }

    visibleItems.slice(0, shown).forEach((item) => grid.append(buildCard(item)));
    resultsCount.textContent = `${visibleItems.length} ${visibleItems.length === 1 ? "video" : "videos"}`;
    loadMore.hidden = visibleItems.length <= shown;
    updateMetrics();
  };

  const populateFilters = (data) => {
    const topics = [...new Set([...(data.topics || []), ...allItems.map((item) => item.topic)])].filter(Boolean).sort();
    const channels = [...new Set([...(data.channels || []), ...allItems.map((item) => item.channel_name)])].filter(Boolean).sort();
    topicFilter.replaceChildren(new Option("All topics", "All topics"));
    channelFilter.replaceChildren(new Option("All channels", ""));
    topics.forEach((value) => topicFilter.add(new Option(value, value)));
    channels.forEach((value) => channelFilter.add(new Option(value, value)));
    document.getElementById("metric-channels").textContent = String(channels.length || 6);
  };

  async function fetchDigest() {
    refreshButton.disabled = true;
    refreshButton.firstElementChild.textContent = "↻";
    grid.setAttribute("aria-busy", "true");
    if (!allItems.length) setStatus("loading", "Checking the digest…");
    try {
      const response = await fetch("/.netlify/functions/digest", {
        headers: { accept: "application/json" },
        cache: "no-store",
      });
      const data = await response.json();
      if (!response.ok) {
        setStatus("error", "Setup needed");
        emptyState("A small setup step remains.", data.error || "Digest service is unavailable.");
        resultsCount.textContent = "Digest unavailable";
        return;
      }
      allItems = Array.isArray(data.items) ? data.items : [];
      populateFilters(data);
      updateMetrics();
      setStatus("ready", data.status === "preview" ? "Sample preview" : allItems.length ? "Digest is live" : "Worker is ready");
      render();
      if (!allItems.length) {
        emptyState(
          "Your digest is warming up.",
          "The scheduled worker checks the configured channels every six hours. Trigger “Fetch and summarize developer videos” in GitHub Actions to seed the first summaries.",
          "Refresh digest",
        );
        resultsCount.textContent = "Waiting for first summaries";
      }
    } catch (error) {
      console.error("Could not load digest.", error?.name || "unknown");
      const errorText = "Could not reach the digest service. Check the site connection and try again.";
      setStatus("error", "Connection issue");
      emptyState("We lost the signal.", errorText);
      resultsCount.textContent = "Digest unavailable";
    } finally {
      refreshButton.disabled = false;
      refreshButton.firstElementChild.textContent = "↻";
      grid.setAttribute("aria-busy", "false");
    }
  }

  [search, topicFilter, channelFilter].forEach((control) => {
    control.addEventListener("input", () => { shown = pageSize; render(); });
    control.addEventListener("change", () => { shown = pageSize; render(); });
  });
  refreshButton.addEventListener("click", fetchDigest);
  loadMore.addEventListener("click", () => { shown += pageSize; render(); });
  fetchDigest();
})();
