# vibeslop-theme

## Install

```shell
/plugin install vibeslop-theme --marketplace andrewzn69/vibeslop-theme
```

```jsonc
// settings.json
{
  "extraKnownMarketplaces": {
    "vibeslop-theme": {
      "source": { "source": "github", "repo": "andrewzn69/vibeslop-theme" }
    }
  },
  "enabledPlugins": {
    "vibeslop-theme@vibeslop-theme": true
  }
}
```

## Colors

```jsonc
// colors.json, path goes in colors_file option
{
  "ui": {
    "border": { "normal": { "default": "#2f3131" } },
    "chrome": {
      "normal": {
        "background": { "default": "#232628" },
        "foreground": { "default": "#ebdbb2" }
      }
    },
    "highlight": {
      "text": {
        "active": {
          "background": { "default": "#3d2d2b" },
          "foreground": { "default": "#ebdbb2" }
        }
      }
    }
  },
  "syntax": {
    "markup": {
      "bold": { "default": "#ebdbb2" },
      "heading": { "default": "#fb4934" },
      "italic": { "default": "#ebdbb2" },
      "link": { "default": "#b36656" },
      "list": { "default": "#fe8019" },
      "quote": { "default": "#8c8570" },
      "raw": { "default": "#8ec07c" }
    }
  }
}
```

## Development

```shell
claude plugin validate .
claude plugin test .
```
