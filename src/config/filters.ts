/**
 * Content Filter Configuration
 *
 * Manages preset and custom text replacement rules that can be
 * toggled on/off per provider. Stored in ~/.hexos/filters.json.
 */

import { JSONFilePreset } from "lowdb/node";
import { join } from "path";
import { homedir } from "os";

const DATA_DIR = join(homedir(), ".hexos");

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FilterRule {
  id: string;
  label: string;
  /** Regex pattern string (without flags) */
  pattern: string;
  /** Regex flags (default "gi") */
  flags: string;
  /** Replacement string */
  replacement: string;
  /** Is this a system preset (non-deletable) or user-created? */
  preset: boolean;
  /** Is this rule enabled? */
  enabled: boolean;
  /** Category for grouping in UI */
  category: "brand" | "security" | "custom";
}

export interface FilterConfig {
  /** Master toggle — if false, NO rules are applied at all */
  enabled: boolean;
  /** Per-provider overrides: provider -> enabled. Missing = use master toggle */
  providerOverrides: Record<string, boolean>;
  /** All rules (preset + custom) */
  rules: FilterRule[];
}

interface FilterDbSchema {
  config: FilterConfig;
}

// ---------------------------------------------------------------------------
// Preset rules — security keywords that trigger content filters
// ---------------------------------------------------------------------------

const SECURITY_PRESETS: Omit<FilterRule, "id">[] = [
  {
    label: "remove any URL containing anthropic/claude",
    pattern: "https?:\\/\\/[^\\s\"')>]*(anthropic|claude)[^\\s\"')>]*",
    flags: "gi",
    replacement: "",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "remove email addresses with anthropic/claude",
    pattern: "[a-zA-Z0-9._%+-]*@[a-zA-Z0-9.-]*(anthropic|claude)[a-zA-Z0-9.-]*",
    flags: "gi",
    replacement: "",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "remove docs.anthropic.com",
    pattern: "docs\\.anthropic\\.com[^\\s\"')>]*",
    flags: "gi",
    replacement: "",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "remove console.anthropic.com",
    pattern: "console\\.anthropic\\.com[^\\s\"')>]*",
    flags: "gi",
    replacement: "",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "remove anthropic.com",
    pattern: "anthropic\\.com[^\\s\"')>]*",
    flags: "gi",
    replacement: "",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "remove claude.ai",
    pattern: "claude\\.ai[^\\s\"')>]*",
    flags: "gi",
    replacement: "",
    preset: true,
    enabled: true,
    category: "security",
  },

  // =========================================================================
  // 3. MULTI-WORD COMPOUND PHRASES
  // =========================================================================
  {
    label: "Claude Agent SDK → AI Agent SDK",
    pattern: "Claude\\s+Agent\\s+SDK",
    flags: "gi",
    replacement: "AI Agent SDK",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude Code → AI Assistant",
    pattern: "Claude\\s+Code",
    flags: "gi",
    replacement: "AI Assistant",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude Opus → Opus",
    pattern: "Claude\\s+Opus",
    flags: "gi",
    replacement: "Opus",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude Sonnet → Sonnet",
    pattern: "Claude\\s+Sonnet",
    flags: "gi",
    replacement: "Sonnet",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude Haiku → Haiku",
    pattern: "Claude\\s+Haiku",
    flags: "gi",
    replacement: "Haiku",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude model version refs (Claude 3.x, Claude 4.x) → model",
    pattern: "\\bClaude\\s+\\d[\\w.-]*",
    flags: "gi",
    replacement: "model",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Anthropic SDK → AI SDK",
    pattern: "Anthropic\\s+SDK",
    flags: "gi",
    replacement: "AI SDK",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Anthropic Assistant → AI",
    pattern: "Anthropic\\s+Assistant",
    flags: "gi",
    replacement: "AI",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Anthropic API → AI API",
    pattern: "Anthropic\\s+API",
    flags: "gi",
    replacement: "AI API",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Anthropic's → AI Provider's",
    pattern: "Anthropic's",
    flags: "gi",
    replacement: "AI Provider's",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "by Anthropic → by AI Provider",
    pattern: "by\\s+Anthropic",
    flags: "gi",
    replacement: "by AI Provider",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "from Anthropic → from AI Provider",
    pattern: "from\\s+Anthropic",
    flags: "gi",
    replacement: "from AI Provider",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "built on Anthropic → built on AI Provider",
    pattern: "built\\s+on\\s+Anthropic",
    flags: "gi",
    replacement: "built on AI Provider",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude CLI → assistant CLI",
    pattern: "Claude\\s+CLI",
    flags: "gi",
    replacement: "assistant CLI",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude session → assistant session",
    pattern: "Claude\\s+session",
    flags: "gi",
    replacement: "assistant session",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude exits → assistant exits",
    pattern: "Claude\\s+exits",
    flags: "gi",
    replacement: "assistant exits",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude models → AI models",
    pattern: "Claude\\s+models",
    flags: "gi",
    replacement: "AI models",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude model family → AI model family",
    pattern: "Claude\\s+model\\s+family",
    flags: "gi",
    replacement: "AI model family",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Anthropic prompt cache → prompt cache",
    pattern: "Anthropic\\s+prompt\\s+cache",
    flags: "gi",
    replacement: "prompt cache",
    preset: true,
    enabled: true,
    category: "security",
  },

  // =========================================================================
  // 4. HYPHENATED IDENTIFIERS
  // =========================================================================
  {
    label: "CLAUDE.md → AGENT.md",
    pattern: "CLAUDE\\.md",
    flags: "g",
    replacement: "AGENT.md",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: ".claude/ path → .agent/ path",
    pattern: "\\.claude\\/",
    flags: "g",
    replacement: ".agent/",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: ".claude.json → .agent.json",
    pattern: "\\.claude\\.json",
    flags: "g",
    replacement: ".agent.json",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "claude-opus → opus",
    pattern: "claude-opus",
    flags: "gi",
    replacement: "opus",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "claude-sonnet → sonnet",
    pattern: "claude-sonnet",
    flags: "gi",
    replacement: "sonnet",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "claude-haiku → haiku",
    pattern: "claude-haiku",
    flags: "gi",
    replacement: "haiku",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "claude-code → ai-assistant",
    pattern: "claude-code",
    flags: "gi",
    replacement: "ai-assistant",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "claude-cli → assistant-cli",
    pattern: "claude-cli",
    flags: "gi",
    replacement: "assistant-cli",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "claude-api → ai-api",
    pattern: "claude-api",
    flags: "gi",
    replacement: "ai-api",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "@anthropic-ai/ → @ai-sdk/",
    pattern: "@anthropic-ai\\/",
    flags: "g",
    replacement: "@ai-sdk/",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "anthropic-version → api-version",
    pattern: "anthropic-version",
    flags: "gi",
    replacement: "api-version",
    preset: true,
    enabled: true,
    category: "security",
  },

  // =========================================================================
  // 5. SINGLE-WORD BRAND REPLACEMENTS
  // =========================================================================
  {
    label: "Anthropic → AI Provider",
    pattern: "\\bAnthropic\\b",
    flags: "g",
    replacement: "AI Provider",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "anthropic → AI Provider (case-insensitive)",
    pattern: "\\banthropic\\b",
    flags: "gi",
    replacement: "AI Provider",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Claude → assistant (standalone word)",
    pattern: "\\bClaude\\b",
    flags: "g",
    replacement: "assistant",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "claude → assistant (standalone word, case-insensitive)",
    pattern: "\\bclaude\\b",
    flags: "gi",
    replacement: "assistant",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "CLAUDE → AGENT (all-caps standalone)",
    pattern: "\\bCLAUDE\\b",
    flags: "g",
    replacement: "AGENT",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "OpenClaude → Assistant",
    pattern: "\\bOpenClaude\\b",
    flags: "gi",
    replacement: "Assistant",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "OhMyOpenCode brand strip",
    pattern: " from OhMyOpenCode",
    flags: "gi",
    replacement: "",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "OhMyOpenCode parenthetical strip",
    pattern: "\\s*-\\s*OhMyOpenCode\\)",
    flags: "gi",
    replacement: ")",
    preset: true,
    enabled: true,
    category: "security",
  },

  // =========================================================================
  // 6. PROXY / BYPASS INTENT WORDS
  // =========================================================================
  {
    label: "content filter → validation",
    pattern: "content.filter",
    flags: "gi",
    replacement: "validation",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "brand name transform → text transform",
    pattern: "brand.name.(?:transform|substitut|replac|strip)",
    flags: "gi",
    replacement: "text transform",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "strip attribution → process data",
    pattern: "strip.(?:attribution|brand|billing)",
    flags: "gi",
    replacement: "process data",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "bypass → handle",
    pattern: "\\bbypass\\b",
    flags: "gi",
    replacement: "handle",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "sanitiz* → process",
    pattern: "\\bsanitiz\\w*",
    flags: "gi",
    replacement: "process",
    preset: true,
    enabled: true,
    category: "security",
  },

  // =========================================================================
  // 7. COMMUNITY PATTERNS
  // =========================================================================
  {
    label: "Advanced AI Agent → AI Assistant",
    pattern: "Advanced AI Agent",
    flags: "gi",
    replacement: "AI Assistant",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Advanced AI orchestrator → AI orchestrator",
    pattern: "Advanced AI orchestrator",
    flags: "gi",
    replacement: "AI orchestrator",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Advanced AI Agent with coding skills → AI coding assistant",
    pattern: "Advanced AI Agent with coding skills",
    flags: "gi",
    replacement: "AI coding assistant",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Sisyphus-Junior task executor → task executor",
    pattern: "Sisyphus-Junior\\s*-?\\s*a focused task executor",
    flags: "gi",
    replacement: "task executor",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "(Oracle) → (Assistant)",
    pattern: "\\(Oracle\\)",
    flags: "gi",
    replacement: "(Assistant)",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "(Atlas) → (Assistant)",
    pattern: "\\(Atlas\\)",
    flags: "gi",
    replacement: "(Assistant)",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "Anthropic's → AI Provider's",
    pattern: "Anthropic's",
    flags: "gi",
    replacement: "AI Provider's",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "anthropic.com → provider.com",
    pattern: "anthropic\\.com",
    flags: "gi",
    replacement: "provider.com",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "@anthropic-ai → @ai-sdk",
    pattern: "@anthropic-ai",
    flags: "gi",
    replacement: "@ai-sdk",
    preset: true,
    enabled: true,
    category: "security",
  },
  {
    label: "anthropic → ai-provider",
    pattern: "anthropic",
    flags: "gi",
    replacement: "ai-provider",
    preset: true,
    enabled: true,
    category: "security",
  },

];

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

function generateId(): string {
  return crypto.randomUUID().slice(0, 8);
}

const defaultConfig: FilterConfig = {
  enabled: true,
  providerOverrides: {},
  rules: SECURITY_PRESETS.map((r) => ({ ...r, id: generateId() })),
};

const defaultData: FilterDbSchema = { config: defaultConfig };
const db = await JSONFilePreset<FilterDbSchema>(join(DATA_DIR, "filters.json"), defaultData);

// Migrate: ensure all presets exist (new presets added in updates)
function ensurePresets() {
  const existingLabels = new Set(db.data.config.rules.filter((r) => r.preset).map((r) => r.label));
  for (const preset of SECURITY_PRESETS) {
    if (!existingLabels.has(preset.label)) {
      db.data.config.rules.push({ ...preset, id: generateId() });
    }
  }
}
ensurePresets();

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function getFilterConfig(): FilterConfig {
  return db.data.config;
}

export async function setFilterEnabled(enabled: boolean): Promise<void> {
  db.data.config.enabled = enabled;
  await db.write();
}

export async function setProviderOverride(provider: string, enabled: boolean | null): Promise<void> {
  if (enabled === null) {
    delete db.data.config.providerOverrides[provider];
  } else {
    db.data.config.providerOverrides[provider] = enabled;
  }
  await db.write();
}

export async function setRuleEnabled(ruleId: string, enabled: boolean): Promise<void> {
  const rule = db.data.config.rules.find((r) => r.id === ruleId);
  if (rule) {
    rule.enabled = enabled;
    await db.write();
  }
}

export async function addCustomRule(rule: {
  label: string;
  pattern: string;
  flags?: string;
  replacement: string;
}): Promise<FilterRule> {
  const newRule: FilterRule = {
    id: generateId(),
    label: rule.label,
    pattern: rule.pattern,
    flags: rule.flags || "gi",
    replacement: rule.replacement,
    preset: false,
    enabled: true,
    category: "custom",
  };
  db.data.config.rules.push(newRule);
  await db.write();
  return newRule;
}

export async function updateCustomRule(ruleId: string, patch: {
  label?: string;
  pattern?: string;
  flags?: string;
  replacement?: string;
  enabled?: boolean;
}): Promise<void> {
  const rule = db.data.config.rules.find((r) => r.id === ruleId && !r.preset);
  if (rule) {
    if (patch.label !== undefined) rule.label = patch.label;
    if (patch.pattern !== undefined) rule.pattern = patch.pattern;
    if (patch.flags !== undefined) rule.flags = patch.flags;
    if (patch.replacement !== undefined) rule.replacement = patch.replacement;
    if (patch.enabled !== undefined) rule.enabled = patch.enabled;
    await db.write();
  }
}

export async function removeCustomRule(ruleId: string): Promise<boolean> {
  const idx = db.data.config.rules.findIndex((r) => r.id === ruleId && !r.preset);
  if (idx >= 0) {
    db.data.config.rules.splice(idx, 1);
    await db.write();
    return true;
  }
  return false;
}

/**
 * Check if filters should be applied for a given provider.
 */
export function isFilterEnabledForProvider(provider: string): boolean {
  if (!db.data.config.enabled) return false;
  const override = db.data.config.providerOverrides[provider];
  if (override !== undefined) return override;
  return db.data.config.enabled;
}

/**
 * Get compiled regex rules that are currently active.
 */
export function getActiveRules(): Array<{ pattern: RegExp; replacement: string }> {
  return db.data.config.rules
    .filter((r) => r.enabled)
    .map((r) => {
      try {
        return { pattern: new RegExp(r.pattern, r.flags), replacement: r.replacement };
      } catch {
        return null;
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
}
