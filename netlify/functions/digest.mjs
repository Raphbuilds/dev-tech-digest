const allowedTopics = new Set([
  "AI models",
  "AI coding tools",
  "MCP",
  "Frameworks",
  "Developer tools",
  "Other",
]);

function json(statusCode, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status: statusCode,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=60, stale-while-revalidate=300",
      "x-content-type-options": "nosniff",
      ...headers,
    },
  });
}

export default async (request) => {
  if (request.method !== "GET") {
    return json(405, { error: "Method not allowed." }, { Allow: "GET" });
  }

  const projectUrl = process.env.SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY;
  if (!projectUrl || !anonKey) {
    return json(503, {
      error: "The digest database is not configured yet.",
      items: [],
      source: "configuration",
    });
  }

  const input = new URL(request.url);
  const query = new URLSearchParams({
    select: "video_id,title,channel_name,video_url,thumbnail_url,published_at,tldr,key_points,tools,topic,status",
    status: "eq.summarized",
    order: "published_at.desc",
    limit: "100",
  });
  const topic = input.searchParams.get("topic") || "";
  const channel = input.searchParams.get("channel") || "";
  const search = (input.searchParams.get("q") || "").trim().slice(0, 100);
  if (topic && topic !== "All topics" && allowedTopics.has(topic)) {
    query.set("topic", `eq.${topic}`);
  }
  if (channel) query.set("channel_name", `eq.${channel.slice(0, 80)}`);
  if (search) {
    const escaped = search.replace(/[(),.*]/g, " ");
    query.set("or", `(title.ilike.*${escaped}*,tldr.ilike.*${escaped}*,channel_name.ilike.*${escaped}*)`);
  }

  try {
    const response = await fetch(
      `${projectUrl.replace(/\/+$/, "")}/rest/v1/digest_videos?${query}`,
      {
        headers: {
          apikey: anonKey,
          authorization: `Bearer ${anonKey}`,
          accept: "application/json",
        },
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!response.ok) {
      console.error("Digest database request failed.", response.status);
      return json(502, {
        error: "The digest is temporarily unavailable. Please try again shortly.",
        items: [],
        source: "database",
      });
    }

    const items = await response.json();
    const channels = [...new Set(items.map((item) => item.channel_name))].sort();
    const topics = [...new Set(items.map((item) => item.topic))].sort();
    const latest = items[0]?.published_at || null;
    return json(200, {
      items,
      channels,
      topics,
      latest,
      status: items.length ? "ready" : "empty",
    });
  } catch (error) {
    console.error("Digest function failed.", error?.name || "unknown");
    return json(502, {
      error: "Could not reach the digest database. Please retry in a moment.",
      items: [],
      source: "network",
    });
  }
};
