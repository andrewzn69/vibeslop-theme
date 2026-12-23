import type { On } from 'claude-code'
import { expect, test, type Engine, type Mounted } from 'claude-code/testing'

const COLORS_FILE = '/theme/colors.json'

const role = (color: string) => ({ default: color })

const COLORS = {
	palette: {
		green: { dim: role('#65650f') },
		red: { dim: role('#9b1611') },
		yellow: { dim: role('#a77514') },
	},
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

const { palette } = COLORS
const { markup } = COLORS.syntax
const TEXT = COLORS.ui.chrome.normal.foreground.default
const REPLY_BACKGROUND = COLORS.ui.chrome.normal.background.default
const WITH_COLORS = { options: { colors_file: COLORS_FILE } }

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

async function diffColors(ui: Mounted<'terminal', 'AssistantMessage'>) {
	const bars = await ui.findAll({ type: 'Text', text: '▌' })
	const boxes = await ui.findAll({ type: 'Box' })

	return {
		bars: bars.map(bar => bar.props.color),
		tints: boxes
			.map(box => box.props.backgroundColor)
			.filter(color => color !== undefined && color !== REPLY_BACKGROUND),
	}
}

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

test('backtick and tilde fences draw as code', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```ts\nconst a = 1\n```\n\n~~~\n# not a heading\n~~~')
	const blocks = await ui.findAll({ type: 'Code' })

	expect(blocks.map(block => block.props.source)).toEqual(['const a = 1', '# not a heading'])
	expect(blocks[0]?.props.language).toBe('ts')
	expect(await ui.find({ type: 'Text', text: 'not a heading' })).toBeUndefined()
	await ui.unmount()
})

test('added and removed lines get a bar and a tint', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```diff\n-old line\n kept line\n+new line\n```')

	expect(await diffColors(ui)).toEqual({
		bars: [markup.deleted.default, markup.inserted.default],
		tints: [palette.red.dim.default, palette.green.dim.default],
	})
	await ui.unmount()
})

test('added line right after a removed one shows as changed', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```diff\n-a = 1;\n+a = 2;\n```')

	expect(await diffColors(ui)).toEqual({
		bars: [markup.deleted.default, markup.changed.default],
		tints: [palette.red.dim.default, palette.yellow.dim.default],
	})
	await ui.unmount()
})

test('context lines keep highlighting in fence language', WITH_COLORS, async ($, on) => {
	const ui = await mountReply($, on, '```diff-nix\n {\n-  x = 1;\n }\n```')
	const blocks = await ui.findAll({ type: 'Code' })

	expect(blocks.map(block => [block.props.source, block.props.language])).toEqual([
		['{', 'nix'],
		['}', 'nix'],
	])
	await ui.unmount()
})

test('git headers leave only hunk line', WITH_COLORS, async ($, on) => {
	const ui = await mountReply(
		$,
		on,
		'```diff\ndiff --git a/x b/x\nindex 1a2b..3c4d 100644\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n```',
	)
	const hunk = await ui.find({ type: 'Text', text: '@@ -1 +1 @@' })

	expect(hunk?.props.color).toBe(COLORS.ui.gutter.foreground.default)
	expect(await ui.find({ type: 'Text', text: 'a/x' })).toBeUndefined()
	await ui.unmount()
})
