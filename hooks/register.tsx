import type { EngineInterface, PromptOrigin, Register } from 'claude-code'

type ColorPair = {
	background: { default: string }
	foreground: { default: string }
}

type ThemeColors = {
	ui: {
		chrome: { normal: ColorPair }
		highlight: { text: { active: ColorPair } }
	}
}

let colors: Promise<ThemeColors> | undefined

function themeColors($: EngineInterface) {
	colors ??= $.fs
		.read(`${$.plugin.root}/colors.json`)
		.then(text => JSON.parse(text))

	return colors
}

const isTypedByUser = (origin: PromptOrigin) =>
	origin.kind === 'composer' || origin.kind === 'bridge'

export const register: Register = on => {
	on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
		if (e.surface !== 'terminal' || !isTypedByUser(e.props.origin)) {
			return next(e)
		}

		const { ui } = await themeColors($)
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

		const { ui } = await themeColors($)
		const { Box } = $.ui.resolve(e)

		return (
			<Box backgroundColor={ui.chrome.normal.background.default}>
				{await next(e)}
			</Box>
		)
	})
}
