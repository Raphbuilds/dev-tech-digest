const esc = (s = "") => String(s).replace(/[&<>\"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));
const card = v => {
  const id = /^[\w-]{11}$/.test(v.video_id || "") ? v.video_id : "";
  if (!id) return "";
  const url = `https://www.youtube.com/watch?v=${id}`;
  const img = /^https:\/\//.test(v.thumbnail_url || "") ? v.thumbnail_url : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  const date = new Date(v.published_at);
  const label = Number.isNaN(date.getTime()) ? "Recently" : new Intl.DateTimeFormat("en", {month:"short",day:"numeric"}).format(date);
  const points = (Array.isArray(v.key_points) ? v.key_points : []).slice(0,5).map(p=>`<li>${esc(p)}</li>`).join("");
  const tools = (Array.isArray(v.tools) ? v.tools : []).slice(0,8);
  return `<article class="video-card"><div class="thumb-wrap"><img class="thumb-backdrop" src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer"><a class="thumbnail-link" href="${url}" target="_blank" rel="noopener noreferrer" aria-label="Watch ${esc(v.title)} on YouTube"><img class="video-thumb" src="${esc(img)}" alt="Thumbnail for ${esc(v.title)}" loading="lazy" referrerpolicy="no-referrer"><span class="watch-time">▶ WATCH</span></a></div><div class="card-content"><div class="card-meta"><span>${esc(v.channel_name)} · ${label}</span><span class="topic-badge" data-topic="${esc(v.topic || "Other")}">${esc(v.topic || "Other")}</span></div><h3 class="video-title">${esc(v.title)}</h3><div class="channel-line">QUICK TAKE</div><p class="tldr">${esc(v.tldr)}</p><ul class="points">${points}</ul>${tools.length?`<div class="tools-row">${tools.map(t=>`<span class="tool-chip">${esc(t)}</span>`).join("")}</div>`:""}<div class="card-footer"><span>SOURCE-GROUNDED</span><a class="watch-link" href="${url}" target="_blank" rel="noopener noreferrer">Watch original ↗</a></div></div></article>`;
};
export default async (request, context) => {
  const response = await context.next();
  const type = response.headers.get("content-type") || "";
  if (!response.ok || !type.includes("text/html")) return response;
  try {
    const result = await fetch(new URL("/.netlify/functions/digest", request.url), {headers:{accept:"application/json"}});
    if (!result.ok) return response;
    const data = await result.json();
    const items = Array.isArray(data.items) ? data.items : [];
    let html = await response.text();
    html = html.replace('id="metric-videos">0', `id="metric-videos">${items.length}`);
    const latest = items[0] ? new Intl.DateTimeFormat("en", {month:"short",day:"numeric"}).format(new Date(items[0].published_at)) : "Waiting";
    html = html.replace('id="metric-updated">Checking', `id="metric-updated">${latest}`);
    html = html.replace("Connecting to digest…", items.length ? "Digest is live" : "Worker is ready");
    html = html.replace("Loading digest", `${items.length} ${items.length === 1 ? "video" : "videos"}`);
    const start = html.indexOf('<div class="digest-grid" id="digest-grid"');
    const marker = '</div><button class="load-more"';
    const end = html.indexOf(marker, start);
    if (start >= 0 && end >= 0) {
      const rendered = items.slice(0,5).map(card).join("");
      const empty = '<section class="empty-state"><h3>Your digest is warming up.</h3><p>The scheduled worker is looking for new public videos and usable captions. Summaries will appear here after a successful run.</p></section>';
      html = html.slice(0,start) + `<div class="digest-grid" id="digest-grid" aria-live="polite" aria-busy="false">${rendered || empty}</div>` + html.slice(end + 6);
      if (items.length > 5) html = html.replace('id="load-more" type="button" hidden', 'id="load-more" type="button"');
    }
    const headers = new Headers(response.headers);
    headers.set("cache-control", "public, max-age=60, stale-while-revalidate=300");
    return new Response(html, {status:response.status,headers});
  } catch (error) {
    console.error("Digest prerender failed", error?.name || "unknown");
    return response;
  }
};
