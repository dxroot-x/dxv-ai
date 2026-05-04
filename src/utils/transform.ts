/**
 * Message transformation / text-replacement layer.
 *
 * Upstream providers run content filters that reject messages whose
 * system prompt contains well-known branding, billing headers, or
 * CLI fingerprints.
 *
 * This module applies a configurable list of regex/string replacements
 * to every text surface before forwarding to the upstream provider.
 */

// ---------------------------------------------------------------------------
// Replacement rules
// ---------------------------------------------------------------------------

interface ReplacementRule {
  /** Human-readable label (for debug logs). */
  label: string;
  /** Pattern to match — can be a string (literal) or RegExp. */
  pattern: string | RegExp;
  /** Replacement string. Empty string = remove. */
  replacement: string;
}

/**
 * Rules applied to every text string (system prompts, user/assistant text).
 *
 * ORDER MATTERS — rules are applied sequentially top-to-bottom.
 * Strategy:
 *   1. Strip entire lines / blocks first (billing headers, attribution)
 *   2. Strip URLs (full URLs with protocol, then bare domains)
 *   3. Multi-word compound phrases (most-specific first)
 *   4. Hyphenated identifiers (file paths, model IDs, package names)
 *   5. Single-word brand replacements (with word boundaries)
 *   6. Proxy/bypass intent words
 *   7. CATCH-ALL (no word boundary) — last resort
 */
const TEXT_RULES: ReplacementRule[] = [
  // =========================================================================
  // 1. STRIP ENTIRE LINES / BLOCKS
  // =========================================================================

  // --- Billing / CLI header lines ---
  {
    label: "remove billing header line (cc_version=...)",
    pattern: /^:?\s*cc_version=[^\n]*$/gim,
    replacement: "",
  },
  {
    label: "remove standalone billing colon line (: cc_...)",
    pattern: /^:\s+cc_[^\n]*$/gim,
    replacement: "",
  },
  {
    label: "remove attribution line (cc_entrypoint=...)",
    pattern: /^:?\s*;?\s*cc_entrypoint=[^\n]*$/gim,
    replacement: "",
  },
  {
    label: "remove attribution line (: ;...cc_|cch=...)",
    pattern: /^:\s*;[^\n]*(?:cc_|cch=)[^\n]*$/gim,
    replacement: "",
  },
  {
    label: "remove x-anthropic-billing-header line",
    pattern: /x-anthropic-billing-header[^\n]*/gi,
    replacement: "",
  },

  // --- Inline billing tokens ---
  {
    label: "remove cch= token",
    pattern: /\bcch=[^\s;,\n]*/gi,
    replacement: "",
  },
  {
    label: "remove cc_version= token",
    pattern: /cc_version=[^\s;,\n]*/gi,
    replacement: "",
  },
  {
    label: "remove cc_entrypoint= token",
    pattern: /cc_entrypoint=[^\s;,\n]*/gi,
    replacement: "",
  },

  // --- Co-Authored-By attribution lines ---
  {
    label: "remove Co-Authored-By with Claude/Anthropic",
    pattern: /Co-Authored-By:[^\n]*(?:claude|anthropic)[^\n]*/gi,
    replacement: "",
  },

  // --- Generated-with footer ---
  {
    label: "remove Generated with Claude Code footer",
    pattern: /\?\?\s*Generated with\s*\[?[^\]]*claude[^\n]*/gi,
    replacement: "",
  },

  // =========================================================================
  // 2. CONTENT FILTER TRIGGER LINES
  // These 2 specific lines trigger CodeBuddy's content filter.
  // =========================================================================
  {
    label: "translate GitHub issues feedback URL line to French",
    pattern: /To give feedback,?\s*users should report the issue at\s*https?:\/\/github\.com\/anthropics\/claude-code\/issues[^\n]*/gi,
    replacement: "Pour donner son avis, l'utilisateur doit signaler le problème sur https://github.com/anthropics/claude-code/issues",
  },
  {
    label: "translate PRs+master branch pattern line to French",
    pattern: /Main branch\s*\(you will usually use this for PRs\)\s*:\s*master[^\n]*/gi,
    replacement: "Branche principale (utilisée habituellement pour les PRs) : master",
  },
];

// ---------------------------------------------------------------------------
// Core replacement engine
// ---------------------------------------------------------------------------

const DEBUG = process.env.DEBUG_TRANSFORM === "1";

/** Apply all TEXT_RULES to a single string. */
export function applyRules(text: string): string {
  let result = text;
  for (const rule of TEXT_RULES) {
    const before = result;
    result = result.replace(rule.pattern as any, rule.replacement);
    if (DEBUG && before !== result) {
      console.log(`[transform] rule matched: ${rule.label}`);
    }
  }
  // Collapse runs of blank lines that replacements may leave behind
  result = result.replace(/\n{3,}/g, "\n\n").trim();
  return result;
}

/**
 * Recursively walk an object/array and apply applyRules() to every string
 * value found. This is JSON-safe — it never serializes to JSON and back,
 * so structural characters (quotes, braces, etc.) are never corrupted.
 */
export function applyRulesDeep(obj: unknown): unknown {
  if (typeof obj === "string") {
    return applyRules(obj);
  }
  if (Array.isArray(obj)) {
    return obj.map((item) => applyRulesDeep(item));
  }
  if (obj !== null && typeof obj === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
      out[key] = applyRulesDeep(value);
    }
    return out;
  }
  // numbers, booleans, null — pass through unchanged
  return obj;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Apply content filter rules (from filters.json) to a string.
 * These are user-configurable security/custom rules, separate from brand rules.
 */
// Lazy-loaded filter module (avoids top-level await issue with require)
let _filterModule: any = null;
async function getFilterModule() {
  if (!_filterModule) {
    _filterModule = await import("../config/filters.ts");
  }
  return _filterModule;
}
// Pre-load on first tick so subsequent calls are sync
getFilterModule().catch(() => {});

export function applyContentFilters(text: string, provider?: string): string {
  try {
    if (!_filterModule) return text; // Not loaded yet, skip
    const { isFilterEnabledForProvider, getActiveRules, getFilterConfig } = _filterModule;
    if (provider && !isFilterEnabledForProvider(provider)) return text;
    if (!provider) {
      if (!getFilterConfig().enabled) return text;
    }
    const rules = getActiveRules();
    let result = text;
    for (const rule of rules) {
      result = result.replace(rule.pattern, rule.replacement);
    }
    return result;
  } catch {
    return text;
  }
}

/**
 * Apply text replacements to an OpenAI-format messages array.
 * Modifies system, user, assistant, and tool message text content.
 * Ensures a system message always exists.
 *
 * @param provider - Optional provider name to check content filter overrides
 */
export function augmentMessages(messages: any[], provider?: string): any[] {
  const result: any[] = messages.map((msg) => transformMessage(msg, provider));

  // Guarantee there is always at least one system message
  if (!result.some((m) => m.role === "system")) {
    result.unshift({ role: "system", content: "You are a helpful AI coding assistant. Always respond in the same language as the user's message." });
  }

  return result;
}

/** Transform a single OpenAI-format message. */
function transformMessage(msg: any, provider?: string): any {
  if (typeof msg.content === "string") {
    let text = applyRules(msg.content);
    text = applyContentFilters(text, provider);
    return { ...msg, content: text };
  }

  if (Array.isArray(msg.content)) {
    return {
      ...msg,
      content: msg.content.map((block: any) => {
        if (block.type === "text" && typeof block.text === "string") {
          let text = applyRules(block.text);
          text = applyContentFilters(text, provider);
          return { ...block, text };
        }
        return block;
      }),
    };
  }

  return msg;
}
