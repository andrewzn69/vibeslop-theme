import type { On } from 'claude-code'
import { expect, test, type Engine } from 'claude-code/testing'

const COLORS_FILE = '/theme/colors.json'

const role = (color: string) => ({ default: color })

const COLORS = {
	ui: {
		border: { normal: role('#2f3131') },
		chrome: { normal: { background: role('#232628'), foreground: role('#ebdbb2') } },
		highlight: { text: { active: { background: role('#3d2d2b'), foreground: role('#ebdbb2') } } },
	},
	syntax: {
		markup: {
			bold: role('#ebdbb2'),
			heading: role('#fb4934'),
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
