
import { Fragment, type ReactNode, useMemo } from "react";
import { type TextStyle, Text, View } from "react-native";

const TEXT_COLOR = "#e4e4ea";
const MUTED_COLOR = "#9595a6";
const ACCENT_COLOR = "#c5c4ff";
const HIGHLIGHT_BACKGROUND = "#3b3566";
const DARK_TEXT = "#111215";

type Block =
	| {kind: "heading"; level: number; text: string}
	| {kind: "paragraph"; text: string}
	| {kind: "bullet"; marker: string; depth: number; text: string}
	| {kind: "quote"; text: string}
	| {kind: "rule"};

type InlineNode = string | {style: TextStyle; children: InlineNode[]};

const decodeEntities = (text: string) =>
	text
		.replace(/&nbsp;/g, " ")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;|&apos;/g, "'")
		.replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
		.replace(/&amp;/g, "&");

/** Turns block-level HTML into the markdown line forms the block parser reads. */
function htmlBlocksToMarkdown(text: string): string {
	return text
		.replace(/\r\n?/g, "\n")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<hr\s*\/?>/gi, "\n---\n")
		.replace(/<h([1-6])\b[^>]*>/gi, (_, level: string) => `\n${"#".repeat(Number(level))} `)
		.replace(/<\/h[1-6]>/gi, "\n")
		.replace(/<li\b[^>]*>/gi, "\n- ")
		.replace(/<\/li>/gi, "")
		.replace(/<blockquote\b[^>]*>/gi, "\n> ")
		.replace(/<\/blockquote>/gi, "\n")
		.replace(/<\/?(?:ul|ol|p|div|section|article|table|tbody|thead|tr)\b[^>]*>/gi, "\n")
		.replace(/<\/?(?:td|th)\b[^>]*>/gi, " ");
}

function parseBlocks(source: string): Block[] {
	const blocks: Block[] = [];
	let paragraph: string[] = [];

	const flushParagraph = () => {
		const text = paragraph.join(" ").trim();
		if (text) blocks.push({kind: "paragraph", text});
		paragraph = [];
	};

	for (const rawLine of htmlBlocksToMarkdown(source).split("\n")) {
		const line = rawLine.replace(/\s+$/, "");
		const trimmed = line.trim();

		if (!trimmed) {
			flushParagraph();
			continue;
		}
		if (/^([-*_])(\s*\1){2,}$/.test(trimmed)) {
			flushParagraph();
			blocks.push({kind: "rule"});
			continue;
		}

		const heading = trimmed.match(/^(#{1,6})\s+(.*)$/);
		if (heading) {
			flushParagraph();
			blocks.push({kind: "heading", level: heading[1].length, text: heading[2]});
			continue;
		}

		const bullet = line.match(/^(\s*)([-*•+]|\d+[.)])\s+(.*)$/);
		if (bullet) {
			flushParagraph();
			const depth = Math.min(3, Math.floor(bullet[1].replace(/\t/g, "  ").length / 2));
			const marker = /\d/.test(bullet[2]) ? bullet[2].replace(")", ".") : "•";
			blocks.push({kind: "bullet", marker, depth, text: bullet[3]});
			continue;
		}

		const quote = trimmed.match(/^>\s?(.*)$/);
		if (quote) {
			flushParagraph();
			blocks.push({kind: "quote", text: quote[1]});
			continue;
		}

		paragraph.push(trimmed);
	}
	flushParagraph();
	return blocks;
}

function parseCssColor(value: string | undefined): string | undefined {
	const color = value?.trim();
	return color && /^(#[0-9a-f]{3,8}|rgba?\([^)]*\)|hsla?\([^)]*\)|[a-z]+)$/i.test(color) ?
			color
		:	undefined;
}

function styleFromAttributes(attributes: string): TextStyle {
	const styleAttribute = attributes.match(/style\s*=\s*["']([^"']*)["']/i)?.[1] ?? "";
	const declarations = new Map<string, string>();
	for (const declaration of styleAttribute.split(";")) {
		const [property, ...rest] = declaration.split(":");
		if (property && rest.length) {
			declarations.set(property.trim().toLowerCase(), rest.join(":").trim());
		}
	}

	const background = parseCssColor(
		declarations.get("background-color") ?? declarations.get("background")
	);
	const color = parseCssColor(declarations.get("color"));
	const weight = declarations.get("font-weight");

	// Highlights are usually pastel, so use dark text on them unless a colour is given.
	const textColor = color ?? (background ? DARK_TEXT : undefined);
	const bold = weight === "bold" || Number(weight) >= 600;
	const italic = declarations.get("font-style") === "italic";

	return {
		...(background ? {backgroundColor: background} : {}),
		...(textColor ? {color: textColor} : {}),
		...(bold ? {fontWeight: "700"} : {}),
		...(italic ? {fontStyle: "italic"} : {}),
	};
}

const TAG_STYLES: Record<string, TextStyle> = {
	b: {fontWeight: "700"},
	strong: {fontWeight: "700"},
	i: {fontStyle: "italic"},
	em: {fontStyle: "italic"},
	u: {textDecorationLine: "underline"},
	s: {textDecorationLine: "line-through"},
	del: {textDecorationLine: "line-through"},
	code: {fontFamily: "monospace", backgroundColor: "#26262d", color: ACCENT_COLOR},
	mark: {backgroundColor: HIGHLIGHT_BACKGROUND, color: "#ffffff"},
	a: {color: ACCENT_COLOR, textDecorationLine: "underline"},
};

/** Converts inline markdown into the matching HTML tags so one parser handles both. */
const inlineMarkdownToHtml = (text: string) =>
	text
		.replace(/`([^`]+)`/g, "<code>$1</code>")
		.replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>")
		.replace(/__([^_]+)__/g, "<b>$1</b>")
		.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, "$1<i>$2</i>")
		.replace(/==([^=]+)==/g, "<mark>$1</mark>");

function parseInline(text: string): InlineNode[] {
	const root: InlineNode[] = [];
	const stack: {tag: string; node: {style: TextStyle; children: InlineNode[]}}[] = [];
	const current = () => (stack.length ? stack[stack.length - 1].node.children : root);

	const tagPattern = /<(\/?)([a-z][a-z0-9-]*)\b([^>]*?)(\/?)>/gi;
	const html = inlineMarkdownToHtml(text);
	let lastIndex = 0;

	for (const match of html.matchAll(tagPattern)) {
		const index = match.index ?? 0;
		if (index > lastIndex) current().push(decodeEntities(html.slice(lastIndex, index)));
		lastIndex = index + match[0].length;

		const [, closing, rawTag, attributes, selfClosing] = match;
		const tag = rawTag.toLowerCase();
		if (selfClosing) continue;

		if (closing) {
			const openIndex = stack.map((entry) => entry.tag).lastIndexOf(tag);
			if (openIndex >= 0) stack.length = openIndex;
			continue;
		}

		const node = {
			style: {...TAG_STYLES[tag], ...styleFromAttributes(attributes)},
			children: [] as InlineNode[],
		};
		current().push(node);
		stack.push({tag, node});
	}
	if (lastIndex < html.length) current().push(decodeEntities(html.slice(lastIndex)));
	return root;
}

function renderInline(nodes: InlineNode[]): ReactNode {
	return nodes.map((node, index) =>
		typeof node === "string" ?
			<Fragment key={index}>{node}</Fragment>
		:	<Text
				key={index}
				style={node.style}
			>
				{renderInline(node.children)}
			</Text>
	);
}

const HEADING_STYLES: Record<number, TextStyle> = {
	1: {fontSize: 22, lineHeight: 28, fontWeight: "700", marginTop: 8},
	2: {fontSize: 19, lineHeight: 25, fontWeight: "700", marginTop: 8},
	3: {fontSize: 17, lineHeight: 23, fontWeight: "600", marginTop: 6},
};

interface RichTextProps {
	text: string;
	/** Smaller type for previews such as the lesson summary card. */
	compact?: boolean;
}

export function RichText({text, compact = false}: RichTextProps) {
	const blocks = useMemo(() => parseBlocks(text), [text]);
	const fontSize = compact ? 14 : 15;
	const lineHeight = compact ? 21 : 23;
	const base: TextStyle = {color: TEXT_COLOR, fontSize, lineHeight};

	return (
		<View className="gap-[10px]">
			{blocks.map((block, index) => {
				switch (block.kind) {
					case "heading":
						return (
							<Text
								key={index}
								selectable
								accessibilityRole="header"
								style={{...base, ...(HEADING_STYLES[block.level] ?? HEADING_STYLES[3])}}
							>
								{renderInline(parseInline(block.text))}
							</Text>
						);
					case "bullet":
						return (
							<View
								key={index}
								className="flex-row gap-[8px]"
								style={{paddingLeft: block.depth * 16}}
							>
								<Text style={{...base, color: MUTED_COLOR, minWidth: 14}}>
									{block.marker}
								</Text>
								<Text
									selectable
									style={{...base, flex: 1}}
								>
									{renderInline(parseInline(block.text))}
								</Text>
							</View>
						);
					case "quote":
						return (
							<View
								key={index}
								className="border-l-[3px] border-[#515063] pl-[12px]"
							>
								<Text
									selectable
									style={{...base, color: MUTED_COLOR, fontStyle: "italic"}}
								>
									{renderInline(parseInline(block.text))}
								</Text>
							</View>
						);
					case "rule":
						return (
							<View
								key={index}
								className="my-[4px] h-px bg-[#303136]"
							/>
						);
					default:
						return (
							<Text
								key={index}
								selectable
								style={base}
							>
								{renderInline(parseInline(block.text))}
							</Text>
						);
				}
			})}
		</View>
	);
}
