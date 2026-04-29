import type { WebSearchSource } from "@/lib/types/prompt";
// import { isHTML } from "./html-sanitizer";

export interface ChatSourceMetadata {
  title: string;
  url?: string;
  page?: number;
  relevance?: number;
}

type RawSource = Partial<ChatSourceMetadata> &
  Partial<{
    file: string;
    file_name: string;
    name: string;
    label: string;
    page_number: number;
    pageIndex: number;
    similarity: number;
    score: number;
    confidence: number;
    source: string;
  }> &
  WebSearchSource;

// Sources section regex available: /(?:^|\n+)#{1,6}\s*Sources?\s*:?\s*[-\s\n][\s\S]*$/gi
// H2 regex available: /(^|\n)##\s+/
const _SENTENCE_REGEX = /[^.!?]+[.!?]?/g;
const LABELED_LINE_REGEX = /^([\p{L}\p{N}][^:]{0,120}?):\s*(.+)$/u;

const collapseWhitespace = (value: string): string =>
  value.replace(/\s+/g, " ").trim();

// Preserve nested list structure - detect and maintain indentation
const preserveNestedLists = (content: string): string => {
  const lines = content.split("\n");
  const result: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Skip empty lines but preserve them for spacing
    if (!trimmed) {
      result.push("");
      continue;
    }

    // Check if it's already a properly formatted list item (with or without indentation)
    const isListItem = /^\s*[-*+]\s+/.test(line) || /^\s*\d+[\.)]\s+/.test(line);
    const isHeading = /^\s*#{1,6}\s+/.test(line);
    const isBlockquote = /^\s*>/.test(line);

    // Preserve existing list structure
    if (isListItem || isHeading || isBlockquote) {
      result.push(line);
      continue;
    }

    // Convert labeled lines to bullets, preserving context
    const labeledMatch = trimmed.match(LABELED_LINE_REGEX);
    if (labeledMatch) {
      const [, label, rest] = labeledMatch;
      // Check if previous line was a list item to determine indentation
      const prevLine = result[result.length - 1] || "";
      const isSubItem = /^\s{2,}/.test(prevLine) || prevLine.includes("  -");
      const indent = isSubItem ? "  " : "";
      result.push(`${indent}- **${collapseWhitespace(label)}:** ${collapseWhitespace(rest)}`);
      continue;
    }

    // Preserve as-is if it doesn't match patterns
    result.push(line);
  }

  return result.join("\n");
};

const _formatBulletLine = (line: string, _indentLevel: number = 0): string => {
  const trimmed = line.trim();
  if (!trimmed) return "";

  // Detect existing indentation (2 spaces or tab = 1 level)
  const existingIndent = line.match(/^(\s*)/)?.[1] || "";
  const indentSpaces = existingIndent.length >= 2 ? existingIndent.length : _indentLevel * 2;
  const indent = " ".repeat(indentSpaces);

  const labeledMatch = trimmed.match(LABELED_LINE_REGEX);
  if (labeledMatch) {
    const [, label, rest] = labeledMatch;
    const formatted = `**${collapseWhitespace(label)}:** ${collapseWhitespace(rest)}`;
    return _indentLevel > 0 || indentSpaces > 0
      ? `${indent}- ${formatted}`
      : `- ${formatted}`;
  }

  const numericMatch = trimmed.match(/^(\d+)[\).]\s*(.+)$/);
  if (numericMatch) {
    const [, index, rest] = numericMatch;
    const formatted = collapseWhitespace(rest);
    return _indentLevel > 0 || indentSpaces > 0
      ? `${indent}${index}. ${formatted}`
      : `${index}. ${formatted}`;
  }

  // Remove existing bullet markers and re-add with proper indentation
  const cleanLine = trimmed.replace(/^[-*+]\s+/, "");
  const formatted = collapseWhitespace(cleanLine);

  if (_indentLevel > 0 || indentSpaces > 0) {
    return `${indent}- ${formatted}`;
  }

  return `- ${formatted}`;
};

// addBreathingSpace function available if needed:
// Ensures blank line after headings and blockquotes where missing
// Uses regex replacements for H2/H3 headings, Sources section, and blockquotes

// createOverviewBlock function commented out - was unused

const buildSourceLabel = (source: ChatSourceMetadata): string => {
  const label = collapseWhitespace(source.title);

  // Simple bullet point with source name only (no page numbers or scores)
  if (source.url) {
    return `- [${label || source.url}](${source.url})`;
  }

  return `- **${label || "Source"}**`;
};

export const generateSourcesSection = (
  sources: ChatSourceMetadata[],
): string => {
  if (!Array.isArray(sources) || sources.length === 0) {
    return "";
  }

  // Deduplicate sources by title (case-insensitive)
  const uniqueSources = new Map<string, ChatSourceMetadata>();
  sources.forEach(source => {
    const key = source.title.toLowerCase();
    if (!uniqueSources.has(key)) {
      uniqueSources.set(key, source);
    }
  });

  const items = Array.from(uniqueSources.values())
    .map(buildSourceLabel)
    .filter((line) => typeof line === "string" && line.length > 0);

  if (items.length === 0) {
    return "";
  }

  // Use clean, simple format without markdown ## heading to avoid UI issues
  // Just a bold "Sources:" followed by the list (each item on its own line)
  return `\n**Sources:**\n\n${items.join("\n")}`;
};

export const normalizeChatSources = (
  rawSources: unknown,
): ChatSourceMetadata[] => {
  if (!Array.isArray(rawSources)) {
    return [];
  }

  const result: ChatSourceMetadata[] = [];
  const seen = new Set<string>();

  for (const raw of rawSources) {
    if (!raw || typeof raw !== "object") continue;

    const source = raw as RawSource;

    const titleCandidate =
      source.title ??
      source.file_name ??
      source.file ??
      source.name ??
      source.label ??
      source.source ??
      "";

    const title = collapseWhitespace(String(titleCandidate || ""));
    const url = typeof source.url === "string" ? source.url : undefined;
    const pageValue =
      typeof source.page === "number"
        ? source.page
        : typeof source.page_number === "number"
          ? source.page_number
          : typeof source.pageIndex === "number"
            ? source.pageIndex
            : undefined;
    const relevanceValue =
      typeof source.relevance === "number"
        ? source.relevance
        : typeof source.similarity === "number"
          ? source.similarity
          : typeof source.score === "number"
            ? source.score
            : typeof source.confidence === "number"
              ? source.confidence
              : undefined;

    if (!title && !url) continue;

    const normalized: ChatSourceMetadata = {
      title: title || (url ?? "Source"),
      url,
      page:
        typeof pageValue === "number" && Number.isFinite(pageValue)
          ? Math.max(1, Math.round(pageValue))
          : undefined,
      relevance:
        typeof relevanceValue === "number" && Number.isFinite(relevanceValue)
          ? relevanceValue
          : undefined,
    };

    const key = `${normalized.title}|${normalized.url ?? ""}|${normalized.page ?? ""
      }`;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }

  return result;
};

export const ensureStructuredMarkdown = (
  rawContent: string,
  sources: ChatSourceMetadata[],
): string => {
  const trimmed = rawContent?.trim() ?? "";

  // BULLETPROOF: Find ANY "sources" marker and CUT everything after it
  let contentWithoutSources = trimmed;

  console.log('🔍 Last 300 chars of raw content:', trimmed.substring(Math.max(0, trimmed.length - 300)));

  // Try multiple patterns to find where sources section starts
  const sourcesPatterns = [
    /\*\*Sources?:\*\*/i,           // **Sources:**
    /\n#{1,6}\s+Sources?/i,         // ## Sources
    /<h[1-6][^>]*>Sources?/i,       // <h2>Sources
    /\nSources?:\s*\n/i,            // Plain Sources:
    /\n\s*\*\*Sources?:\*\*/i,      // With leading whitespace
  ];

  let cutIndex = -1;

  for (const pattern of sourcesPatterns) {
    const match = contentWithoutSources.search(pattern);
    if (match !== -1 && (cutIndex === -1 || match < cutIndex)) {
      cutIndex = match;
    }
  }

  if (cutIndex !== -1) {
    console.log(`🔪 Cutting sources at index ${cutIndex}`);
    contentWithoutSources = contentWithoutSources.substring(0, cutIndex).trim();
    console.log('✂️ Content after cut, last 100 chars:', contentWithoutSources.substring(Math.max(0, contentWithoutSources.length - 100)));
  } else {
    console.log('✅ No sources section found');
  }

  // EXTRA SAFETY: Remove any remaining "**Sources:**" patterns that might have slipped through
  contentWithoutSources = contentWithoutSources.replace(/\*\*Sources?:\*\*.*$/gi, '');
  contentWithoutSources = contentWithoutSources.replace(/\n+Sources?:.*$/gi, '');
  contentWithoutSources = contentWithoutSources.trim();

  // Clean up stray blockquote markers at the beginning
  let cleanContent = contentWithoutSources.replace(/^>\s*\n+/, "");

  // Preserve the AI's original formatting - just clean up nested lists
  cleanContent = preserveNestedLists(cleanContent);

  // Add ONLY system-provided sources (clean format)
  const sourcesSection = generateSourcesSection(sources);
  if (sourcesSection) {
    cleanContent = cleanContent
      ? `${cleanContent}\n\n${sourcesSection}`
      : sourcesSection;
  }

  const finalContent = cleanContent.trim();
  console.log('🎯 FINAL content being returned, last 200 chars:', finalContent.substring(Math.max(0, finalContent.length - 200)));

  return finalContent;
};

export const ASSISTANT_MARKDOWN_CLASS =
  "prose prose-sm max-w-none text-[15px] leading-[1.7] break-words dark:prose-invert " +
  // Headings - minimal styling like ChatGPT
  "prose-headings:font-semibold prose-headings:text-gray-900 dark:prose-headings:text-gray-100 " +
  "prose-h2:text-lg prose-h2:mt-6 prose-h2:mb-3 " +
  "prose-h3:text-base prose-h3:mt-4 prose-h3:mb-2 " +
  // Paragraphs - clean spacing
  "prose-p:my-4 prose-p:text-gray-800 dark:prose-p:text-gray-200 " +
  // Lists - clean and simple
  "prose-ul:list-disc prose-ul:my-3 prose-ul:pl-6 " +
  "prose-ol:list-decimal prose-ol:my-3 prose-ol:pl-6 " +
  "prose-li:my-1.5 prose-li:text-gray-800 dark:prose-li:text-gray-200 " +
  // Nested lists
  "[&_ul_ul]:my-1 [&_ul_ul]:mt-1 " +
  "[&_ol_ol]:my-1 [&_ol_ol]:mt-1 " +
  // Bold text
  "prose-strong:font-semibold prose-strong:text-gray-900 dark:prose-strong:text-gray-100 " +
  // Links - subtle like ChatGPT
  "prose-a:text-blue-600 prose-a:no-underline hover:prose-a:underline dark:prose-a:text-blue-400 " +
  // Blockquotes - minimal styling
  "prose-blockquote:border-l-2 prose-blockquote:border-gray-300 dark:prose-blockquote:border-gray-600 " +
  "prose-blockquote:pl-4 prose-blockquote:my-4 prose-blockquote:text-gray-700 dark:prose-blockquote:text-gray-300 " +
  "prose-blockquote:not-italic " +
  // Code - clean styling
  "prose-code:text-[13px] prose-code:bg-gray-100 dark:prose-code:bg-gray-800 " +
  "prose-code:text-gray-800 dark:prose-code:text-gray-200 " +
  "prose-code:px-1.5 prose-code:py-0.5 prose-code:rounded prose-code:font-mono prose-code:before:content-none prose-code:after:content-none " +
  // Code blocks
  "prose-pre:bg-gray-900 dark:prose-pre:bg-black prose-pre:text-gray-100 prose-pre:rounded-lg prose-pre:my-4";

// HTML content styling (matches markdown styling for consistency)
export const ASSISTANT_HTML_CLASS =
  "text-[15px] leading-[1.7] break-words " +
  // Headings - clean like ChatGPT
  "[&_h1]:text-xl [&_h1]:font-semibold [&_h1]:mt-6 [&_h1]:mb-3 [&_h1]:text-gray-900 dark:[&_h1]:text-gray-100 " +
  "[&_h2]:text-lg [&_h2]:font-semibold [&_h2]:mt-6 [&_h2]:mb-3 [&_h2]:text-gray-900 dark:[&_h2]:text-gray-100 " +
  "[&_h3]:text-base [&_h3]:font-semibold [&_h3]:mt-4 [&_h3]:mb-2 [&_h3]:text-gray-900 dark:[&_h3]:text-gray-100 " +
  // Paragraphs
  "[&_p]:my-4 [&_p]:text-gray-800 dark:[&_p]:text-gray-200 " +
  // Lists - clean and simple
  "[&_ul]:list-disc [&_ul]:my-3 [&_ul]:pl-6 " +
  "[&_ol]:list-decimal [&_ol]:my-3 [&_ol]:pl-6 " +
  "[&_li]:my-1.5 [&_li]:text-gray-800 dark:[&_li]:text-gray-200 " +
  // Nested lists
  "[&_ul_ul]:my-1 [&_ul_ul]:mt-1 " +
  "[&_ol_ol]:my-1 [&_ol_ol]:mt-1 " +
  // Strong/Bold
  "[&_strong]:font-semibold [&_strong]:text-gray-900 dark:[&_strong]:text-gray-100 " +
  "[&_b]:font-semibold [&_b]:text-gray-900 dark:[&_b]:text-gray-100 " +
  // Links - subtle like ChatGPT
  "[&_a]:text-blue-600 [&_a]:no-underline hover:[&_a]:underline dark:[&_a]:text-blue-400 " +
  // Blockquote - minimal styling
  "[&_blockquote]:border-l-2 [&_blockquote]:border-gray-300 dark:[&_blockquote]:border-gray-600 " +
  "[&_blockquote]:pl-4 [&_blockquote]:my-4 [&_blockquote]:text-gray-700 dark:[&_blockquote]:text-gray-300 " +
  // Code
  "[&_code]:text-[13px] [&_code]:bg-gray-100 dark:[&_code]:bg-gray-800 " +
  "[&_code]:text-gray-800 dark:[&_code]:text-gray-200 " +
  "[&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:font-mono " +
  "[&_pre]:bg-gray-900 dark:[&_pre]:bg-black [&_pre]:text-gray-100 [&_pre]:p-4 [&_pre]:rounded-lg [&_pre]:overflow-x-auto [&_pre]:my-4 ";

