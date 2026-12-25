import type { On } from 'claude-code'
import { expect, test, type Engine, type Mounted } from 'claude-code/testing'

const COLORS_FILE = '/theme/colors.json'

const role = (color: string) => ({ default: color })

const COLORS = {
	ui: {
		border: { normal: role('#2f3131') },
		chrome: { normal: { background: role('#232628'), foreground: role('#ebdbb2') } },
		gutter: { foreground: role('#767161') },
		highlight: { text: { active: { background: role('#3d2d2b'), foreground: role('#ebdbb2') } } },
	},
	syntax: {
		markup: {
			bold: role('#ebdbb2'),
			changed: role('#d79921'),
			deleted: role('#fb4934'),
			heading: role('#fb4934'),
			inserted: role('#98971a'),
			italic: role('#ebdbb2'),
			link: role('#b36656'),
			list: role('#fe8019'),
			quote: role('#8c8570'),
			raw: role('#8ec07c'),
		},
	},
}

const { markup } = COLORS.syntax
const TEXT = COLORS.ui.chrome.normal.foreground.default
const BACKGROUND = COLORS.ui.chrome.normal.background.default
const GUTTER = COLORS.ui.gutter.foreground.default
const WITH_COLORS = { options: { colors_file: COLORS_FILE } }

type Reply = Mounted<'terminal', 'AssistantMessage'>

async function mountReply($: Engine, on: On, text: string) {
	on('fs.read', async (_, e, next) =>
		e.path === COLORS_FILE ? { value: JSON.stringify(COLORS) } : next(e),
	)

	return $.ui.mount({
		plugin: 'vibeslop-theme',
		surface: 'terminal',
		component: 'AssistantMessage',
		props: { text, isFirstOfReply: true },
	})
}

async function barColors(ui: Reply) {
	const bars = await ui.findAll({ type: 'Text', text: '▌' })

	return bars.map(bar => bar.props.color)
}

async function codeLines(ui: Reply) {
	const blocks = await ui.findAll({ type: 'Code' })

	return blocks.map(block => block.props.source)
}

async function lineNumbers(ui: Reply) {
	const gutters = await ui.findAll({ type: 'Text', text: /^ *\d+ $/ })

	return gutters.map(gutter => gutter.text.trim())
}

test('message box stretches its content', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```yaml\na: 1\n```')
	const boxes = await ui.findAll({ type: 'Box' })
	const message = boxes.find(box => box.props.backgroundColor === BACKGROUND)

	expect(message?.props.flexDirection).toBe('column')
	await ui.unmount()
})

test('heading draws bold in heading color', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '# Title\n\nbody')
	const heading = await ui.find({ type: 'Text', text: 'Title' })

	expect(heading?.props).toMatchObject({ bold: true, color: markup.heading.default })
	await ui.unmount()
})

test('indented hash line stays a paragraph', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '    # not a heading')
	const line = await ui.find({ type: 'Text', text: '# not a heading' })

	expect(line?.props.color).toBe(TEXT)
	await ui.unmount()
})

test('list items get bullets in list color', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '- one\n- two\n\n1. first')
	const bullets = await ui.findAll({ type: 'Text', text: /^(•|1\.)$/ })

	expect(bullets.map(bullet => [bullet.text, bullet.props.color])).toEqual([
		['•', markup.list.default],
		['•', markup.list.default],
		['1.', markup.list.default],
	])
	await ui.unmount()
})

test('prose quote gets a bar', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '> quoted words')
	const bar = await ui.find({ type: 'Text', text: '│' })
	const words = await ui.find({ type: 'Text', text: 'quoted words' })

	expect(bar?.props.color).toBe(markup.quote.default)
	expect(words?.props.color).toBe(markup.quote.default)
	await ui.unmount()
})

test('quote with a list gets a frame', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '> intro\n> - item')
	const boxes = await ui.findAll({ type: 'Box' })
	const frame = boxes.find(box => box.props.borderStyle === 'round')

	expect(frame?.props.borderColor).toBe(markup.quote.default)
	await ui.unmount()
})

test('backtick and tilde fences draw as code without numbers', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```ts\nconst a = 1\n```\n\n~~~\n# not a heading\n~~~')
	const blocks = await ui.findAll({ type: 'Code' })

	expect(blocks.map(block => block.props.source)).toEqual(['const a = 1', '# not a heading'])
	expect(blocks.map(block => block.props.startLine)).toEqual([undefined, undefined])
	expect(blocks[0]?.props.language).toBe('ts')
	expect(await ui.find({ type: 'Text', text: 'not a heading' })).toBeUndefined()
	await ui.unmount()
})

test('empty lines in a code block get a space', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```yaml\na: 1\n\nb: 2\n```')

	expect(await codeLines(ui)).toEqual(['a: 1\n \nb: 2'])
	await ui.unmount()
})

test('added and removed lines get a bar', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```diff\n-old line\n kept line\n+new line\n```')

	expect(await barColors(ui)).toEqual([markup.deleted.default, markup.inserted.default])
	await ui.unmount()
})

test('edited line shows only its new text as changed', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```diff\n-a = 1;\n+a = 2;\n```')

	expect(await barColors(ui)).toEqual([markup.changed.default])
	expect(await codeLines(ui)).toEqual(['a = 2;'])
	await ui.unmount()
})

test('added lines past removed ones show as added', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```diff\n-a = 1;\n+a = 2;\n+b = 3;\n```')

	expect(await barColors(ui)).toEqual([markup.changed.default, markup.inserted.default])
	await ui.unmount()
})

test('removed lines past added ones show as removed', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```diff\n-a = 1;\n-b = 2;\n+a = 3;\n```')

	expect(await barColors(ui)).toEqual([markup.changed.default, markup.deleted.default])
	expect(await codeLines(ui)).toEqual(['a = 3;', 'b = 2;'])
	await ui.unmount()
})

test('every diff line is code in fence language', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```diff-nix\n {\n-  x = 1;\n+  x = 2;\n }\n```')
	const blocks = await ui.findAll({ type: 'Code' })

	expect(blocks.map(block => [block.props.source, block.props.language])).toEqual([
		['{', 'nix'],
		['  x = 2;', 'nix'],
		['}', 'nix'],
	])
	await ui.unmount()
})

test('removed line gets its old number', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```diff\n kept\n-old\n kept\n+new\n```')

	expect(await lineNumbers(ui)).toEqual(['1', '2', '2', '3'])
	await ui.unmount()
})

test('hunk line sets first numbers and git headers stay hidden', WITH_COLORS, async ($, on) => {
	const ui = await mountReply(
		$,
		on,
		'```diff\ndiff --git a/x b/x\nindex 1a2b..3c4d 100644\n--- a/x\n+++ b/x\n@@ -10,2 +12,2 @@\n kept\n-a\n kept\n```',
	)
	const hunk = await ui.find({ type: 'Text', text: '@@ -10,2 +12,2 @@' })

	expect(hunk?.props.color).toBe(GUTTER)
	expect(await lineNumbers(ui)).toEqual(['12', '11', '13'])
	expect(await ui.find({ type: 'Text', text: 'a/x' })).toBeUndefined()
	await ui.unmount()
})
