/**
 * Chat tool definitions and executors.
 * Currently supports: web_search
 */

/* ------------------------------------------------------------------ */
/*  Tool Definitions (OpenAI format)                                   */
/* ------------------------------------------------------------------ */

export const WEB_SEARCH_TOOL = {
  type: "function" as const,
  function: {
    name: "web_search",
    description: "Search the web for current information. Use this when the user asks about recent events, facts you're unsure about, or anything that requires up-to-date information.",
    parameters: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "The search query to look up",
        },
      },
      required: ["query"],
    },
  },
};

export const CHAT_TOOLS = [WEB_SEARCH_TOOL];

/* ------------------------------------------------------------------ */
/*  Tool Executors                                                      */
/* ------------------------------------------------------------------ */

interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/**
 * Execute web search using DuckDuckGo HTML (POST method).
 * No API key required — uses form submission to the HTML endpoint.
 */
export async function executeWebSearch(query: string): Promise<string> {
  try {
    const formData = new URLSearchParams();
    formData.set("q", query);
    formData.set("b", "");
    formData.set("kl", "");

    const res = await fetch("https://html.duckduckgo.com/html/", {
      method: "POST",
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
        "Content-Type": "application/x-www-form-urlencoded",
        "Referer": "https://html.duckduckgo.com/",
      },
      body: formData.toString(),
    });

    if (!res.ok) {
      return `Search failed with status ${res.status}`;
    }

    const html = await res.text();
    const results = parseDuckDuckGoHTML(html);

    if (results.length === 0) {
      return `No results found for "${query}"`;
    }

    // Format results for the model
    const formatted = results.slice(0, 5).map((r, i) =>
      `[${i + 1}] ${r.title}\n    ${r.url}\n    ${r.snippet}`
    ).join("\n\n");

    return `Web search results for "${query}":\n\n${formatted}`;
  } catch (err) {
    return `Search error: ${err instanceof Error ? err.message : "Unknown error"}`;
  }
}

/**
 * Parse DuckDuckGo HTML lite results page.
 */
function parseDuckDuckGoHTML(html: string): SearchResult[] {
  const results: SearchResult[] = [];

  // Match result links: <a rel="nofollow" class="result__a" href="...">title</a>
  const linkRegex = /<a[^>]*class="result__a"[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  // Match snippets: <a class="result__snippet" ...>snippet</a>
  const snippetRegex = /<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;

  const links: { url: string; title: string }[] = [];
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(html)) !== null) {
    const rawUrl = match[1];
    const title = stripHtml(match[2]).trim();
    // DuckDuckGo wraps URLs in a redirect — extract the actual URL
    const actualUrl = extractDDGUrl(rawUrl);
    if (title && actualUrl) {
      links.push({ url: actualUrl, title });
    }
  }

  const snippets: string[] = [];
  while ((match = snippetRegex.exec(html)) !== null) {
    snippets.push(stripHtml(match[1]).trim());
  }

  for (let i = 0; i < links.length && i < 8; i++) {
    results.push({
      title: links[i].title,
      url: links[i].url,
      snippet: snippets[i] || "",
    });
  }

  return results;
}

/** Strip HTML tags from a string */
function stripHtml(html: string): string {
  return html.replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&nbsp;/g, " ");
}

/** Extract actual URL from DuckDuckGo redirect URL */
function extractDDGUrl(ddgUrl: string): string {
  // Format: //duckduckgo.com/l/?uddg=<encoded_url>&rut=...
  const uddgMatch = ddgUrl.match(/uddg=([^&]+)/);
  if (uddgMatch) {
    try {
      return decodeURIComponent(uddgMatch[1]);
    } catch {
      return uddgMatch[1];
    }
  }
  // Direct URL (no redirect wrapper)
  if (ddgUrl.startsWith("http")) return ddgUrl;
  if (ddgUrl.startsWith("//")) return `https:${ddgUrl}`;
  return ddgUrl;
}

/* ------------------------------------------------------------------ */
/*  Tool Dispatcher                                                    */
/* ------------------------------------------------------------------ */

export interface ToolCall {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
}

/**
 * Execute a tool call and return the result string.
 */
export async function executeTool(toolCall: ToolCall): Promise<string> {
  const { name, arguments: argsStr } = toolCall.function;

  switch (name) {
    case "web_search": {
      let args: { query: string };
      try {
        args = JSON.parse(argsStr);
      } catch {
        return "Error: Invalid tool arguments";
      }
      return executeWebSearch(args.query);
    }
    default:
      return `Error: Unknown tool "${name}"`;
  }
}
