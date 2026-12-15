/**
 * A tiny, safe markdown parser for assistant chat replies.
 *
 * The model writes light markdown (bold product names, bullet
 * lists, the odd heading); rendering it raw showed literal `**`
 * in the chat. This parser turns that subset into a plain AST
 * which GrocerChat renders as React elements — raw HTML in a
 * reply therefore stays inert text, never markup. Supported:
 * paragraphs with line breaks, headings, bullet/numbered lists,
 * **bold**, *italic*, `code`, and https links. Anything else is
 * literal text.
 */

export type InlineNode =
  | { type: "text"; text: string }
  | { type: "strong" | "emphasis"; children: InlineNode[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: InlineNode[] };

export type BlockNode =
  | { type: "paragraph"; lines: InlineNode[][] }
  | { type: "heading"; level: number; content: InlineNode[] }
  | { type: "list"; ordered: boolean; items: InlineNode[][] };

const HEADING_PATTERN = /^(#{1,6})\s+(.*)$/;
const BULLET_PATTERN = /^\s*[-*•]\s+(.*)$/;
const NUMBERED_PATTERN = /^\s*\d+[.)]\s+(.*)$/;

/** Parses a markdown reply into renderable blocks. */
export function parseChatMarkdown(source: string): BlockNode[] {
  const blocks: BlockNode[] = [];
  let paragraph: InlineNode[][] = [];
  let list: { ordered: boolean; items: InlineNode[][] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: "paragraph", lines: paragraph });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list !== null) {
      blocks.push({ type: "list", ordered: list.ordered, items: list.items });
      list = null;
    }
  };

  for (const rawLine of source.split("\n")) {
    const line = rawLine.trimEnd();
    if (line.trim() === "") {
      flushParagraph();
      flushList();
      continue;
    }

    const heading = HEADING_PATTERN.exec(line);
    if (heading !== null) {
      flushParagraph();
      flushList();
      blocks.push({
        type: "heading",
        level: heading[1].length,
        content: parseInline(heading[2].trim()),
      });
      continue;
    }

    const bullet = BULLET_PATTERN.exec(line);
    const numbered = bullet === null ? NUMBERED_PATTERN.exec(line) : null;
    if (bullet !== null || numbered !== null) {
      flushParagraph();
      const ordered = numbered !== null;
      const itemText = (bullet ?? numbered)![1].trim();
      if (list === null || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push(parseInline(itemText));
      continue;
    }

    flushList();
    paragraph.push(parseInline(line.trim()));
  }
  flushParagraph();
  flushList();
  return blocks;
}

/**
 * Parses inline markdown in one line. Underscore emphasis only
 * counts at word boundaries so names like `member_last4` stay
 * literal; unmatched markers stay literal too.
 */
export function parseInline(source: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  let text = "";
  let index = 0;

  const flushText = () => {
    if (text !== "") {
      nodes.push({ type: "text", text });
      text = "";
    }
  };

  while (index < source.length) {
    const rest = source.slice(index);
    const char = source[index];

    // Inline code: content is literal, no nested parsing.
    if (char === "`") {
      const end = source.indexOf("`", index + 1);
      if (end > index + 1) {
        flushText();
        nodes.push({ type: "code", text: source.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }

    // Bold: **text** or __text__.
    if (rest.startsWith("**") || rest.startsWith("__")) {
      const marker = rest.slice(0, 2);
      const end = source.indexOf(marker, index + 2);
      if (end > index + 2) {
        flushText();
        nodes.push({
          type: "strong",
          children: parseInline(source.slice(index + 2, end)),
        });
        index = end + 2;
        continue;
      }
    }

    // Italic: *text*, or _text_ at a word boundary.
    if (
      char === "*" ||
      (char === "_" && (index === 0 || /\s/.test(source[index - 1])))
    ) {
      const end = findEmphasisEnd(source, index, char);
      if (end > index + 1) {
        flushText();
        nodes.push({
          type: "emphasis",
          children: parseInline(source.slice(index + 1, end)),
        });
        index = end + 1;
        continue;
      }
    }

    // Links: only https, everything else stays literal text.
    if (char === "[") {
      const link = /^\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/.exec(rest);
      if (link !== null) {
        flushText();
        nodes.push({
          type: "link",
          href: link[2],
          children: parseInline(link[1]),
        });
        index += link[0].length;
        continue;
      }
    }

    text += char;
    index += 1;
  }
  flushText();
  return nodes;
}

/** Finds a closing emphasis marker, honouring the boundary rule. */
function findEmphasisEnd(source: string, start: number, marker: string): number {
  let end = source.indexOf(marker, start + 1);
  while (end !== -1) {
    // A closing underscore must end the word, not sit inside one.
    if (
      marker === "*" ||
      end + 1 >= source.length ||
      /[\s.,;:!?)]/.test(source[end + 1])
    ) {
      return end;
    }
    end = source.indexOf(marker, end + 1);
  }
  return -1;
}
