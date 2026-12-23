import type { EngineInterface, PromptOrigin, Register } from 'claude-code'

import { renderMarkdown, type MarkdownColors } from './markdown'

type Role = { default: string }

type ColorPair = {
	background: Role
	foreground: Role
}

type ThemeColors = {
	palette: Record<'green' | 'red' | 'yellow', { dim: Role }>
	ui: {
		border: { normal: Role }
		chrome: { normal: ColorPair }
		gutter: { foreground: Role }
		highlight: { text: { active: ColorPair } }
	}
	syntax: {
		markup: Record<
			| 'bold'
			| 'changed'
			| 'deleted'
			| 'heading'
			| 'inserted'
			| 'italic'
			| 'link'
			| 'list'
			| 'quote'
			| 'raw',
			Role
		>
	}
}

let colors: Promise<ThemeColors> | undefined

function themeColors($: EngineInterface, file: string) {
	colors ??= $.fs
		.read(file)
		.then(text => JSON.parse(text))

	return colors
}

function markdownColors({ palette, ui, syntax }: ThemeColors): MarkdownColors {
	const { markup } = syntax

	return {
		text: ui.chrome.normal.foreground.default,
		code: markup.raw.default,
		bold: markup.bold.default,
		italic: markup.italic.default,
		heading: markup.heading.default,
		link: markup.link.default,
		list: markup.list.default,
		quote: markup.quote.default,
		rule: ui.border.normal.default,
		hunk: ui.gutter.foreground.default,
		diff: {
			added: { bar: markup.inserted.default, background: palette.green.dim.default },
			removed: { bar: markup.deleted.default, background: palette.red.dim.default },
			changed: { bar: markup.changed.default, background: palette.yellow.dim.default },
		},
	}
}

const isTypedByUser = (origin: PromptOrigin) =>
	origin.kind === 'composer' || origin.kind === 'bridge'

export const register: Register = (on, { colors_file: colorsFile }) => {
	if (typeof colorsFile !== 'string') {
		throw new Error('colors_file option must be a path')
	}

	on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
		if (e.surface !== 'terminal' || !isTypedByUser(e.props.origin)) {
			return next(e)
		}

		const { ui } = await themeColors($, colorsFile)
		const { Box, Text } = $.ui.resolve(e)

		return (
			<Box
				backgroundColor={ui.highlight.text.active.background.default}
				paddingX={2}
				paddingY={1}
				marginTop={1}
			>
				<Text color={ui.highlight.text.active.foreground.default}>{e.props.text}</Text>
			</Box>
		)
	})

	on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
		if (e.surface !== 'terminal') {
			return next(e)
		}

		const theme = await themeColors($, colorsFile)
		const elements = $.ui.resolve(e)
		const { Box } = elements
		const body = e.props.isSummary
			? await next(e)
			: renderMarkdown(e.props.text, elements, markdownColors(theme))

		return (
			<Box
				backgroundColor={theme.ui.chrome.normal.background.default}
				paddingX={2}
				paddingY={1}
				marginTop={1}
			>
				{body}
			</Box>
		)
	})
}
