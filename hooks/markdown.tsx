import type { ElementTable, RenderElement, RenderNode } from 'claude-code'

export type MarkdownColors = {
	text: string
	code: string
	bold: string
	italic: string
	heading: string
	link: string
	list: string
	quote: string
	rule: string
	gutter: string
	diff: Record<'added' | 'removed' | 'changed', string>
}

type TerminalElements = ElementTable<'terminal'>

type DiffLine = {
	kind: 'added' | 'removed' | 'changed' | 'context' | 'hunk'
	text: string
	number?: number
}

const RULE_WIDTH = 40

// order matters, inline reads groups by position
const INLINE = new RegExp(
	[
		/(`[^`\n]+`)/,
		/(\*\*[^*\n]+\*\*)/,
		/(~~[^~\n]+~~)/,
		/(\[[^\]\n]+\]\([^)\s]+\))/,
		/(\*[^*\s][^*\n]*\*|\b_[^_\n]+_\b)/,
	]
		.map(part => part.source)
		.join('|'),
	'g',
)

const LINK = /^\[([^\]]+)\]\(([^)]+)\)$/
const OPENABLE_LINK = /^(https?|file):/
const FENCE = /^\s*(`{3,}|~{3,})(\S*)/
const TABLE_ROW = /^\s*\|/
const HEADING = /^ {0,3}#{1,6}\s+(.*)$/
const RULE = /^\s*([-*_])\s*(\1\s*){2,}$/
const QUOTE = /^\s*>/
const QUOTE_MARK = /^\s*>\s?/
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
const CONTINUATION = /^\s{2,}\S/
const NESTED_BLOCK = /^(\s*([-*+]|\d+[.)])\s| {0,3}#{1,6}\s|\s*(`{3}|~{3}))/
const BLOCK_START = /^(\s*(`{3}|~{3}|\||>|([-*+]|\d+[.)])\s)| {0,3}#{1,6}\s)/
const DIFF_FENCE = /^diff(?:-(\S+))?$/
const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/
const FILE_HEADER = /^(diff --git |index [0-9a-f]|--- (a\/|\/dev\/null)|\+\+\+ (b\/|\/dev\/null))/

function isClosingFence(line: string, marker: string) {
	const fence = line.trim()

	return fence.length >= marker.length && [...fence].every(char => char === marker[0])
}

function diffLines(body: string[]) {
	const lines: DiffLine[] = []
	let removed: DiffLine[] = []
	let added: DiffLine[] = []
	let oldNext = 1
	let newNext = 1

	const flush = () => {
		const edits = Math.min(removed.length, added.length)

		lines.push(
			...added.slice(0, edits).map(line => ({ ...line, kind: 'changed' as const })),
			...removed.slice(edits),
			...added.slice(edits),
		)
		removed = []
		added = []
	}

	for (const line of body) {
		if (FILE_HEADER.test(line)) {
			continue
		}

		const [, oldStart, newStart] = line.match(HUNK_HEADER) ?? []

		if (oldStart !== undefined && newStart !== undefined) {
			flush()
			lines.push({ kind: 'hunk', text: line })
			oldNext = Number(oldStart)
			newNext = Number(newStart)
		} else if (line.startsWith('-')) {
			if (added.length) {
				flush()
			}
			removed.push({ kind: 'removed', text: line.slice(1), number: oldNext++ })
		} else if (line.startsWith('+')) {
			added.push({ kind: 'added', text: line.slice(1), number: newNext++ })
		} else {
			flush()
			lines.push({ kind: 'context', text: line.startsWith(' ') ? line.slice(1) : line, number: newNext++ })
			oldNext++
		}
	}

	flush()

	return lines
}

function linkNode(token: string, elements: TerminalElements, colors: MarkdownColors, key: string) {
	const { Link, Text } = elements
	const [, label = token, href = ''] = token.match(LINK) ?? []

	if (!OPENABLE_LINK.test(href)) {
		return (
			<Text key={key} color={colors.link} underline>
				{label}
			</Text>
		)
	}

	return (
		<Link key={key} href={href}>
			<Text color={colors.link} underline>
				{label}
			</Text>
		</Link>
	)
}

function inline(source: string, elements: TerminalElements, colors: MarkdownColors, keyBase: string) {
	const { Text } = elements
	const nodes: RenderNode[] = []
	let last = 0

	for (const match of source.matchAll(INLINE)) {
		const [token, code, bold, strike, link] = match
		const at = match.index ?? 0

		if (at > last) {
			nodes.push(source.slice(last, at))
		}

		const key = `${keyBase}-${nodes.length}`

		if (code) {
			nodes.push(
				<Text key={key} color={colors.code}>
					{code.slice(1, -1)}
				</Text>,
			)
		} else if (bold) {
			nodes.push(
				<Text key={key} bold color={colors.bold}>
					{bold.slice(2, -2)}
				</Text>,
			)
		} else if (strike) {
			nodes.push(
				<Text key={key} strikethrough>
					{strike.slice(2, -2)}
				</Text>,
			)
		} else if (link) {
			nodes.push(linkNode(link, elements, colors, key))
		} else {
			nodes.push(
				<Text key={key} italic color={colors.italic}>
					{token.slice(1, -1)}
				</Text>,
			)
		}

		last = at + token.length
	}

	if (last < source.length) {
		nodes.push(source.slice(last))
	}

	return nodes
}

// plain prose gets a bar, quotes with lists, headings, code or blank lines render as markdown in a frame
function renderQuote(quoted: string[], elements: TerminalElements, colors: MarkdownColors, keyBase: string) {
	const { Box, Text } = elements
	const isStructured = quoted.length > 1 && quoted.some(line => !line.trim() || NESTED_BLOCK.test(line))

	if (!isStructured) {
		const prose = quoted.map(line => line.trim()).join(' ')

		return (
			<Box flexDirection="row">
				<Text color={colors.quote}>│ </Text>
				<Text color={colors.quote}>{inline(prose, elements, colors, keyBase)}</Text>
			</Box>
		)
	}

	return (
		<Box borderStyle="round" borderColor={colors.quote} paddingX={1} flexDirection="column">
			{renderMarkdown(quoted.join('\n'), elements, { ...colors, text: colors.quote })}
		</Box>
	)
}

function renderDiff(
	body: string[],
	language: string | undefined,
	elements: TerminalElements,
	colors: MarkdownColors,
) {
	const { Box, Code, Text } = elements
	const lines = diffLines(body)
	const width = lines.reduce((widest, { number }) => Math.max(widest, String(number ?? '').length), 0)

	return (
		<Box flexDirection="column">
			{lines.map(({ kind, text, number }, index) =>
				kind === 'hunk' ? (
					<Text key={`d${index}`} color={colors.gutter}>
						{text}
					</Text>
				) : (
					<Box key={`d${index}`} flexDirection="row">
						<Box flexShrink={0}>
							<Text color={colors.gutter}>{`${String(number ?? '').padStart(width)} `}</Text>
						</Box>
						<Box width={2} flexShrink={0}>
							<Text color={kind === 'context' ? colors.gutter : colors.diff[kind]}>
								{kind === 'context' ? ' ' : '▌'}
							</Text>
						</Box>
						<Box flexGrow={1} flexShrink={1}>
							<Code source={text || ' '} language={language} />
						</Box>
					</Box>
				),
			)}
		</Box>
	)
}

export function renderMarkdown(
	source: string,
	elements: TerminalElements,
	colors: MarkdownColors,
): RenderElement {
	const { Box, Code, Markdown, Text } = elements
	const lines = source.trimEnd().split('\n')
	const lineAt = (index: number) => lines[index] ?? ''
	const blocks: RenderElement[] = []
	let i = 0

	const push = (block: RenderElement) => {
		blocks.push(
			<Box key={`b${blocks.length}`} marginTop={blocks.length ? 1 : 0} flexDirection="column">
				{block}
			</Box>,
		)
	}

	while (i < lines.length) {
		const line = lineAt(i)

		if (!line.trim()) {
			i++
			continue
		}

		const [, fenceMarker, language] = line.match(FENCE) ?? []
		if (fenceMarker) {
			const body: string[] = []
			i++
			while (i < lines.length && !isClosingFence(lineAt(i), fenceMarker)) {
				body.push(lineAt(i))
				i++
			}
			i++
			const diff = language?.match(DIFF_FENCE)
			push(
				diff ? (
					renderDiff(body, diff[1], elements, colors)
				) : (
					// Code leaves out empty lines, a space keeps them
					<Code source={body.map(line => line || ' ').join('\n')} language={language || undefined} />
				),
			)
			continue
		}

		if (TABLE_ROW.test(line)) {
			const rows: string[] = []
			while (i < lines.length && TABLE_ROW.test(lineAt(i))) {
				rows.push(lineAt(i))
				i++
			}
			push(<Markdown text={rows.join('\n')} />)
			continue
		}

		const [, heading] = line.match(HEADING) ?? []
		if (heading !== undefined) {
			push(
				<Text bold color={colors.heading}>
					{inline(heading, elements, colors, `h${i}`)}
				</Text>,
			)
			i++
			continue
		}

		if (RULE.test(line)) {
			push(<Text color={colors.rule}>{'─'.repeat(RULE_WIDTH)}</Text>)
			i++
			continue
		}

		if (QUOTE.test(line)) {
			const quoted: string[] = []
			while (i < lines.length && QUOTE.test(lineAt(i))) {
				quoted.push(lineAt(i).replace(QUOTE_MARK, ''))
				i++
			}
			push(renderQuote(quoted, elements, colors, `q${i}`))
			continue
		}

		if (LIST_ITEM.test(line)) {
			const items: RenderElement[] = []
			while (i < lines.length) {
				const [, indent = '', listMarker, first = ''] = lineAt(i).match(LIST_ITEM) ?? []
				if (!listMarker) {
					break
				}

				const depth = Math.floor(indent.length / 2)
				const bullet = /\d/.test(listMarker) ? listMarker : '•'
				let text = first
				i++
				while (i < lines.length && CONTINUATION.test(lineAt(i)) && !LIST_ITEM.test(lineAt(i))) {
					text += ` ${lineAt(i).trim()}`
					i++
				}

				items.push(
					<Box key={`li${i}`} flexDirection="row" paddingLeft={depth * 2}>
						<Box width={bullet.length + 1} flexShrink={0}>
							<Text color={colors.list}>{bullet}</Text>
						</Box>
						<Box flexGrow={1} flexShrink={1}>
							<Text color={colors.text}>{inline(text, elements, colors, `li${i}`)}</Text>
						</Box>
					</Box>,
				)
			}
			push(<Box flexDirection="column">{items}</Box>)
			continue
		}

		// first line is always taken so a line no other block claims can't stall loop
		const paragraph: string[] = []
		while (i < lines.length) {
			const current = lineAt(i)
			if (paragraph.length && (!current.trim() || BLOCK_START.test(current))) {
				break
			}
			paragraph.push(current.trim())
			i++
		}
		push(<Text color={colors.text}>{inline(paragraph.join(' '), elements, colors, `p${i}`)}</Text>)
	}

	return <Box flexDirection="column">{blocks}</Box>
}
