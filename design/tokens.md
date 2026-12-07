# DSH 主题 token（从安装版提取）

来源：`@deepseek-ai/dsh-client-ui-theme@0.2.2-rc.3` → `src/styles/design-platform.css`

- 浅色块：`body { … }` 第 176–327 行
- 深色块：`body[data-ds-dark-theme] { … }` 第 328–478 行
- alias 变量 **146** 个，另有底层 `--dsw-static-*` 色板 **82** 个
- 下表「解析后」把 `var(--dsw-static-*)` 展开成实际色值；`color-mix()` 保留原样

| token | 深色 | 浅色 |
|---|---|---|
| `--dsw-alias-bg-base` | `rgb(21, 21, 23)` | `rgb(255, 255, 255)` |
| `--dsw-alias-bg-document-preview` | `rgb(21, 21, 23)` | `rgb(235, 238, 242)` |
| `--dsw-alias-bg-document-selection` | `color-mix(in srgb, var(--dsw-static-blue-500) 40%, transparent)` | `color-mix(in srgb, var(--dsw-static-blue-500) 40%, transparent)` |
| `--dsw-alias-bg-layer-1` | `rgb(35, 35, 36)` | `rgb(255, 255, 255)` |
| `--dsw-alias-bg-layer-2` | `rgb(44, 44, 46)` | `rgb(255, 255, 255)` |
| `--dsw-alias-bg-layer-3` | `rgb(53, 54, 56)` | `rgb(255, 255, 255)` |
| `--dsw-alias-bg-mask-1` | `rgba(0, 0, 0, 0.5)` | `rgba(0, 0, 0, 0.24)` |
| `--dsw-alias-bg-mask-2` | `rgba(0, 0, 0, 0.2)` | `rgba(0, 0, 0, 0.12)` |
| `--dsw-alias-bg-mask-3` | `rgba(0, 0, 0, 0.48)` | `rgba(0, 0, 0, 0.48)` |
| `--dsw-alias-bg-mask-drop` | `rgba(39, 39, 48, 0.7)` | `rgba(255, 255, 255, 0.7)` |
| `--dsw-alias-bg-mask-photo` | `rgba(0, 0, 0, 0.88)` | `rgba(0, 0, 0, 0.88)` |
| `--dsw-alias-bg-module-platform` | `rgb(53, 54, 56)` | `rgb(249, 250, 251)` |
| `--dsw-alias-bg-multi-select` | `rgb(33, 33, 35)` | `rgb(249, 250, 251)` |
| `--dsw-alias-bg-overlay` | `rgb(97, 102, 107)` | `rgb(233, 236, 242)` |
| `--dsw-alias-bg-skeleton` | `rgba(255, 255, 255, 0.08)` | `rgba(0, 0, 0, 0.04)` |
| `--dsw-alias-border-inverted` | `rgba(255, 255, 255, 0.06)` | `rgba(0, 0, 0, 0)` |
| `--dsw-alias-border-inverted2` | `rgba(255, 255, 255, 0.08)` | `rgba(0, 0, 0, 0)` |
| `--dsw-alias-border-l1` | `rgba(255, 255, 255, 0.06)` | `rgba(0, 0, 0, 0.04)` |
| `--dsw-alias-border-l2` | `rgba(255, 255, 255, 0.12)` | `rgba(0, 0, 0, 0.1)` |
| `--dsw-alias-border-l2-darkmode-thin` | `rgba(255, 255, 255, 0.06)` | `rgba(0, 0, 0, 0.1)` |
| `--dsw-alias-border-l3` | `rgba(255, 255, 255, 0.16)` | `rgba(0, 0, 0, 0.12)` |
| `--dsw-alias-border-l4` | `rgba(255, 255, 255, 0.2)` | `rgba(0, 0, 0, 0.16)` |
| `--dsw-alias-border-selected` | `rgb(173, 178, 184)` | `rgb(173, 178, 184)` |
| `--dsw-alias-brand-primary` | `rgb(249, 250, 251)` | `rgb(15, 17, 21)` |
| `--dsw-alias-brand-primary-invert` | `rgb(249, 250, 251)` | `rgb(15, 17, 21)` |
| `--dsw-alias-brand-primary-new-colorprimary-new-color` | `rgb(86, 134, 254)` | `rgb(65, 118, 230)` |
| `--dsw-alias-brand-text` | `rgb(249, 250, 251)` | `rgb(15, 17, 21)` |
| `--dsw-alias-button-contrast-fill` | `rgb(249, 250, 251)` | `rgb(97, 102, 107)` |
| `--dsw-alias-button-elevated-fill` | `rgb(67, 69, 74)` | `rgb(255, 255, 255)` |
| `--dsw-alias-button-floating-fill` | `rgb(44, 44, 46)` | `rgb(255, 255, 255)` |
| `--dsw-alias-button-floating-hover` | `rgb(53, 54, 56)` | `rgb(241, 243, 245)` |
| `--dsw-alias-button-ghost-active-border` | `rgb(129, 133, 140)` | `rgb(151, 157, 166)` |
| `--dsw-alias-button-ghost-active-fill` | `rgb(67, 69, 74)` | `rgb(235, 238, 242)` |
| `--dsw-alias-button-ghost-active-hover` | `rgb(97, 102, 107)` | `rgb(233, 236, 242)` |
| `--dsw-alias-button-info-fill` | `rgb(122, 170, 255)` | `rgb(65, 118, 230)` |
| `--dsw-alias-button-info-hover` | `rgb(65, 118, 230)` | `rgb(122, 170, 255)` |
| `--dsw-alias-button-primary-dimmed` | `rgb(67, 69, 74)` | `rgb(235, 238, 242)` |
| `--dsw-alias-button-primary-fill` | `var(--dsw-alias-brand-primary)` | `var(--dsw-alias-brand-primary)` |
| `--dsw-alias-button-primary-hover` | `rgb(235, 238, 242)` | `rgb(67, 69, 74)` |
| `--dsw-alias-button-tool-bar-fill` | `rgba(84, 85, 87, 0.5)` | `rgba(84, 85, 87, 0.5)` |
| `--dsw-alias-button-tool-bar-fill-invisible` | `rgba(31, 31, 31, 0.36)` | `rgba(31, 31, 31, 0.36)` |
| `--dsw-alias-button-tool-bar-hover` | `rgba(84, 85, 87, 0.6)` | `rgba(84, 85, 87, 0.6)` |
| `--dsw-alias-card-fill` | `rgb(33, 33, 35)` | `rgb(250, 250, 250)` |
| `--dsw-alias-card-fill-hover` | `rgb(41, 41, 41)` | `rgb(245, 245, 245)` |
| `--dsw-alias-card-tile-fill` | `color-mix(in srgb, var(--dsw-static-neutral-00) 5%, transparent)` | `color-mix(in srgb, var(--dsw-static-neutral-00) 50%, transparent)` |
| `--dsw-alias-chart-messages` | `rgb(77, 147, 248)` | `rgb(77, 147, 248)` |
| `--dsw-alias-chart-system` | `rgb(173, 178, 184)` | `rgb(173, 178, 184)` |
| `--dsw-alias-chart-tools` | `rgb(167, 139, 250)` | `rgb(167, 139, 250)` |
| `--dsw-alias-code-diff-added` | `rgb(34 197 94 / 12%)` | `rgb(34 197 94 / 8%)` |
| `--dsw-alias-code-diff-deleted` | `rgb(242 90 90 / 12%)` | `rgb(236 19 19 / 8%)` |
| `--dsw-alias-file-diff-added-bg` | `rgb(31, 49, 36)` | `rgb(230, 244, 231)` |
| `--dsw-alias-file-diff-added-gutter` | `rgb(19, 32, 22)` | `rgb(237, 247, 237)` |
| `--dsw-alias-file-diff-added-marker` | `rgb(65, 201, 119)` | `rgb(1, 162, 65)` |
| `--dsw-alias-file-diff-deleted-bg` | `rgb(60, 31, 27)` | `rgb(252, 230, 226)` |
| `--dsw-alias-file-diff-deleted-gutter` | `rgb(40, 19, 14)` | `rgb(253, 236, 233)` |
| `--dsw-alias-file-diff-deleted-marker` | `rgb(250, 66, 62)` | `rgb(186, 39, 35)` |
| `--dsw-alias-hovercard-bg` | `rgb(44, 44, 46)` | `rgb(44, 44, 46)` |
| `--dsw-alias-hovercard-label-primary` | `rgb(255, 255, 255)` | `rgb(255, 255, 255)` |
| `--dsw-alias-hovercard-label-secondary` | `rgb(207, 211, 214)` | `rgb(207, 211, 214)` |
| `--dsw-alias-hovercard-label-tertiary` | `rgb(173, 178, 184)` | `rgb(173, 178, 184)` |
| `--dsw-alias-hovercard-state-done` | `rgb(167, 139, 250)` | `rgb(167, 139, 250)` |
| `--dsw-alias-hovercard-state-error` | `rgb(242, 90, 90)` | `rgb(242, 90, 90)` |
| `--dsw-alias-illustration-background` | `rgb(44, 44, 46)` | `rgb(245, 247, 250)` |
| `--dsw-alias-illustration-backing` | `rgb(67, 69, 74)` | `rgb(202, 210, 219)` |
| `--dsw-alias-illustration-detail` | `rgb(129, 133, 140)` | `rgb(202, 210, 219)` |
| `--dsw-alias-illustration-inset` | `var(--dsw-alias-illustration-backing)` | `var(--dsw-alias-illustration-surface)` |
| `--dsw-alias-illustration-shadow` | `var(--dsw-alias-illustration-backing)` | `var(--dsw-alias-illustration-surface)` |
| `--dsw-alias-illustration-surface` | `rgb(97, 102, 107)` | `rgb(237, 240, 244)` |
| `--dsw-alias-interactive-bg-active` | `rgba(255, 255, 255, 0.14)` | `rgba(38, 49, 72, 0.1)` |
| `--dsw-alias-interactive-bg-hover` | `rgba(255, 255, 255, 0.08)` | `rgba(38, 49, 72, 0.06)` |
| `--dsw-alias-interactive-bg-hover-accent` | `rgba(255, 255, 255, 0.24)` | `rgba(38, 49, 72, 0.14)` |
| `--dsw-alias-interactive-bg-hover-danger` | `rgba(242, 90, 90, 0.15)` | `rgba(236, 19, 19, 0.05)` |
| `--dsw-alias-interactive-bg-hover-solid` | `rgb(53, 54, 56)` | `rgb(241, 243, 245)` |
| `--dsw-alias-json-tree-hover` | `rgb(232 234 237 / 5%)` | `rgb(60 64 67 / 4%)` |
| `--dsw-alias-json-tree-icon` | `#9aa0a6` | `#5f6368` |
| `--dsw-alias-json-tree-keyword` | `#99c8ff` | `#1c00cf` |
| `--dsw-alias-json-tree-number` | `#99c8ff` | `#1c00cf` |
| `--dsw-alias-json-tree-property` | `#5db0d7` | `#881391` |
| `--dsw-alias-json-tree-punctuation` | `#e8eaed` | `#202124` |
| `--dsw-alias-json-tree-string` | `#f28b82` | `#c41a16` |
| `--dsw-alias-label-caption` | `rgb(129, 133, 140)` | `rgb(173, 178, 184)` |
| `--dsw-alias-label-deep-diving` | `color-mix(in srgb, var(--dsw-static-deepseek-450) 55%, var(--dsw-static-neutral-bluish-400))` | `color-mix(in srgb, var(--dsw-static-deepseek-500) 70%, var(--dsw-static-blue-950))` |
| `--dsw-alias-label-deep-diving-shimmer` | `color-mix(in srgb, var(--dsw-static-blue-300) 65%, var(--dsw-static-deepseek-400))` | `color-mix(in srgb, var(--dsw-static-deepseek-500) 30%, var(--dsw-static-blue-950))` |
| `--dsw-alias-label-dimmed` | `rgb(67, 69, 74)` | `rgb(225, 229, 238)` |
| `--dsw-alias-label-document-preview` | `rgb(207, 211, 214)` | `rgb(97, 102, 107)` |
| `--dsw-alias-label-on-color` | `rgb(255, 255, 255)` | `rgb(255, 255, 255)` |
| `--dsw-alias-label-primary` | `rgb(249, 250, 251)` | `rgb(15, 17, 21)` |
| `--dsw-alias-label-primary-bluish` | `rgb(249, 250, 251)` | `rgb(14, 48, 116)` |
| `--dsw-alias-label-primary-dimmed` | `rgb(235, 238, 242)` | `rgb(21, 21, 23)` |
| `--dsw-alias-label-primary-foreground` | `rgb(15, 17, 21)` | `rgb(255, 255, 255)` |
| `--dsw-alias-label-primary-inverted` | `rgb(53, 54, 56)` | `rgb(255, 255, 255)` |
| `--dsw-alias-label-secondary` | `rgb(207, 211, 214)` | `rgb(97, 102, 107)` |
| `--dsw-alias-label-shimmer` | `color-mix(in srgb, var(--dsw-static-neutral-00) 45%, transparent)` | `color-mix(in srgb, var(--dsw-static-neutral-1000) 30%, transparent)` |
| `--dsw-alias-label-tertiary` | `rgb(173, 178, 184)` | `rgb(129, 133, 140)` |
| `--dsw-alias-link` | `rgb(122, 170, 255)` | `rgb(65, 118, 230)` |
| `--dsw-alias-markdown-citation` | `rgb(53, 54, 56)` | `rgb(235, 238, 242)` |
| `--dsw-alias-markdown-code-block` | `rgb(27, 27, 28)` | `rgb(249, 250, 251)` |
| `--dsw-alias-markdown-code-block-banner` | `rgb(44, 44, 46)` | `rgb(249, 250, 251)` |
| `--dsw-alias-markdown-code-segment-selected` | `rgb(53, 54, 56)` | `rgb(255, 255, 255)` |
| `--dsw-alias-markdown-code-segment-unselected` | `rgb(27, 27, 28)` | `rgb(241, 243, 245)` |
| `--dsw-alias-markdown-inline-code` | `rgb(41, 41, 41)` | `rgb(250, 250, 250)` |
| `--dsw-alias-markdown-placeholder` | `rgb(44, 44, 46)` | `rgb(249, 250, 251)` |
| `--dsw-alias-markdown-tag` | `rgb(44, 44, 46)` | `rgb(241, 243, 245)` |
| `--dsw-alias-menu-group-header-fill` | `rgba(48, 49, 54, 0.94)` | `rgba(248, 249, 250, 0.94)` |
| `--dsw-alias-menu-icon` | `var(--dsw-alias-label-primary-dimmed)` | `rgb(53, 54, 56)` |
| `--dsw-alias-scrollbar-bg-l1` | `rgb(60, 60, 61)` | `rgb(229, 229, 229)` |
| `--dsw-alias-scrollbar-bg-l2` | `rgb(84, 85, 87)` | `rgb(229, 229, 229)` |
| `--dsw-alias-scrollbar-hover-l1` | `rgb(84, 85, 87)` | `rgb(212, 212, 212)` |
| `--dsw-alias-scrollbar-hover-l2` | `rgb(101, 103, 107)` | `rgb(212, 212, 212)` |
| `--dsw-alias-state-business-primary` | `rgb(122, 170, 255)` | `rgb(65, 118, 230)` |
| `--dsw-alias-state-business-tertiary` | `rgb(52, 65, 91)` | `rgb(228, 237, 253)` |
| `--dsw-alias-state-done-primary` | `rgb(167, 139, 250)` | `rgb(124, 58, 237)` |
| `--dsw-alias-state-error-primary` | `rgb(242, 90, 90)` | `rgb(236, 19, 19)` |
| `--dsw-alias-state-error-secondary` | `rgb(242, 90, 90)` | `rgb(242, 90, 90)` |
| `--dsw-alias-state-idle-primary` | `rgb(84, 85, 87)` | `rgb(212, 212, 212)` |
| `--dsw-alias-state-success-primary` | `rgb(34, 197, 94)` | `rgb(34, 197, 94)` |
| `--dsw-alias-state-success-secondary` | `rgb(78, 209, 126)` | `rgb(78, 209, 126)` |
| `--dsw-alias-state-success-tertiary` | `rgb(35, 60, 44)` | `rgb(230, 250, 237)` |
| `--dsw-alias-state-warn-label` | `rgb(221, 134, 41)` | `rgb(221, 134, 41)` |
| `--dsw-alias-state-warn-primary` | `rgb(245, 158, 11)` | `rgb(245, 158, 11)` |
| `--dsw-alias-state-warn-secondary` | `rgb(247, 173, 49)` | `rgb(247, 173, 49)` |
| `--dsw-alias-state-warn-tertiary` | `rgb(39, 36, 31)` | `rgb(254, 245, 231)` |
| `--dsw-alias-switch-thumb` | `rgb(173, 178, 184)` | `rgb(255, 255, 255)` |
| `--dsw-alias-toast-action` | `rgb(122, 170, 255)` | `rgb(122, 170, 255)` |
| `--dsw-alias-toast-bg` | `rgb(67, 69, 74)` | `rgb(53, 54, 56)` |
| `--dsw-alias-toast-label` | `rgb(255, 255, 255)` | `rgb(255, 255, 255)` |
| `--dsw-alias-tooltip-bg` | `rgb(67, 69, 74)` | `rgb(44, 44, 46)` |
| `--dsw-alias-tooltip-key-bg` | `color-mix(in srgb, var(--dsw-alias-tooltip-bg), white 18%)` | `color-mix(in srgb, var(--dsw-alias-tooltip-bg), white 18%)` |
| `--dsw-alias-tooltip-label` | `rgb(255, 255, 255)` | `rgb(255, 255, 255)` |
| `--dsw-alias-trajectory-accent` | `rgb(59, 130, 246)` | `rgb(59, 130, 246)` |
| `--dsw-alias-turn-trigger-bg` | `var(--dsw-alias-interactive-bg-hover)` | `var(--dsw-alias-markdown-code-block)` |
| `--dsw-alias-turn-trigger-bg-hover` | `var(--dsw-alias-interactive-bg-active)` | `var(--dsw-alias-interactive-bg-hover)` |
| `--dsw-menu-surface-fill` | `rgba(48, 49, 54, 0.64)` | `rgba(252, 253, 254, 0.7)` |
| `--dsw-specific-bubble` | `rgb(44, 44, 46)` | `rgb(237, 243, 254)` |
| `--dsw-specific-bubble-highlight` | `rgb(67, 69, 74)` | `rgb(211, 226, 255)` |
| `--dsw-specific-file-upload-track` | `rgba(0, 0, 0, 0.08)` | `rgba(0, 0, 0, 0.08)` |
| `--dsw-specific-guide-hero` | `rgb(60, 60, 61)` | `rgb(229, 229, 229)` |
| `--dsw-specific-input-major` | `rgb(44, 44, 46)` | `rgb(255, 255, 255)` |
| `--dsw-specific-login-input` | `rgb(27, 27, 28)` | `rgb(249, 250, 251)` |
| `--dsw-specific-menu` | `var(--dsw-menu-surface-fill)` | `var(--dsw-menu-surface-fill)` |
| `--dsw-specific-selector` | `rgb(53, 54, 56)` | `rgb(249, 250, 251)` |
| `--dsw-specific-sidebar-fill` | `rgb(27, 27, 28)` | `rgb(249, 250, 251)` |
| `--dsw-specific-sidebar-nav-item-active` | `rgb(67, 69, 74)` | `rgb(235, 238, 242)` |
| `--dsw-specific-sidebar-nav-item-active-accent` | `rgb(53, 54, 56)` | `rgb(228, 237, 253)` |
| `--dsw-specific-sidebar-right-flash` | `rgb(255, 255, 255)` | `var(--dsw-alias-brand-primary-new-colorprimary-new-color)` |
| `--dsw-specific-tip` | `rgb(53, 54, 56)` | `rgb(249, 250, 251)` |

## 底层色板（static，不随主题变）

| 变量 | 值 |
|---|---|
| `--dsw-static-amber-100` | `rgb(254, 245, 231)` |
| `--dsw-static-amber-400` | `rgb(247, 173, 49)` |
| `--dsw-static-amber-500` | `rgb(245, 158, 11)` |
| `--dsw-static-amber-600` | `rgb(221, 134, 41)` |
| `--dsw-static-amber-900` | `rgb(39, 36, 31)` |
| `--dsw-static-blue-100` | `rgb(219, 234, 254)` |
| `--dsw-static-blue-300` | `rgb(147, 197, 253)` |
| `--dsw-static-blue-400` | `rgb(96, 165, 250)` |
| `--dsw-static-blue-450` | `rgb(77, 147, 248)` |
| `--dsw-static-blue-50` | `rgb(239, 246, 255)` |
| `--dsw-static-blue-500` | `rgb(59, 130, 246)` |
| `--dsw-static-blue-50p` | `rgb(234, 243, 255)` |
| `--dsw-static-blue-600` | `rgb(37, 99, 235)` |
| `--dsw-static-blue-75` | `rgb(229, 240, 255)` |
| `--dsw-static-blue-800` | `rgb(30, 64, 175)` |
| `--dsw-static-blue-900` | `rgb(14, 48, 116)` |
| `--dsw-static-blue-950` | `rgb(23, 37, 84)` |
| `--dsw-static-deepseek-100` | `rgb(228, 237, 253)` |
| `--dsw-static-deepseek-200` | `rgb(211, 226, 255)` |
| `--dsw-static-deepseek-300` | `rgb(183, 200, 254)` |
| `--dsw-static-deepseek-400` | `rgb(122, 170, 255)` |
| `--dsw-static-deepseek-450` | `rgb(86, 134, 254)` |
| `--dsw-static-deepseek-50` | `rgb(237, 243, 254)` |
| `--dsw-static-deepseek-500` | `rgb(65, 118, 230)` |
| `--dsw-static-deepseek-600` | `rgb(72, 104, 178)` |
| `--dsw-static-deepseek-700-delete` | `rgb(47, 76, 143)` |
| `--dsw-static-deepseek-800` | `rgb(52, 65, 91)` |
| `--dsw-static-deepseek-900` | `rgb(40, 49, 66)` |
| `--dsw-static-green-100` | `rgb(230, 250, 237)` |
| `--dsw-static-green-400` | `rgb(78, 209, 126)` |
| `--dsw-static-green-500` | `rgb(34, 197, 94)` |
| `--dsw-static-green-500-a08` | `rgb(34 197 94 / 8%)` |
| `--dsw-static-green-500-a12` | `rgb(34 197 94 / 12%)` |
| `--dsw-static-green-900` | `rgb(35, 60, 44)` |
| `--dsw-static-neutral-00` | `rgb(255, 255, 255)` |
| `--dsw-static-neutral-100` | `rgb(245, 245, 245)` |
| `--dsw-static-neutral-1000` | `rgb(0, 0, 0)` |
| `--dsw-static-neutral-150` | `rgb(237, 237, 237)` |
| `--dsw-static-neutral-200` | `rgb(229, 229, 229)` |
| `--dsw-static-neutral-250` | `rgb(220, 220, 220)` |
| `--dsw-static-neutral-300` | `rgb(212, 212, 212)` |
| `--dsw-static-neutral-400` | `rgb(162, 164, 166)` |
| `--dsw-static-neutral-50` | `rgb(250, 250, 250)` |
| `--dsw-static-neutral-500` | `rgb(127, 130, 135)` |
| `--dsw-static-neutral-550` | `rgb(101, 103, 107)` |
| `--dsw-static-neutral-600` | `rgb(84, 85, 87)` |
| `--dsw-static-neutral-700` | `rgb(60, 60, 61)` |
| `--dsw-static-neutral-800` | `rgb(41, 41, 41)` |
| `--dsw-static-neutral-850` | `rgb(33, 33, 35)` |
| `--dsw-static-neutral-900` | `rgb(15, 15, 15)` |
| `--dsw-static-neutral-bluish-00` | `rgb(255, 255, 255)` |
| `--dsw-static-neutral-bluish-100` | `rgb(235, 238, 242)` |
| `--dsw-static-neutral-bluish-1000` | `rgb(15, 17, 21)` |
| `--dsw-static-neutral-bluish-150` | `rgb(233, 236, 242)` |
| `--dsw-static-neutral-bluish-200` | `rgb(225, 229, 238)` |
| `--dsw-static-neutral-bluish-300` | `rgb(207, 211, 214)` |
| `--dsw-static-neutral-bluish-310` | `rgb(202, 210, 219)` |
| `--dsw-static-neutral-bluish-400` | `rgb(173, 178, 184)` |
| `--dsw-static-neutral-bluish-50` | `rgb(249, 250, 251)` |
| `--dsw-static-neutral-bluish-500` | `rgb(151, 157, 166)` |
| `--dsw-static-neutral-bluish-55` | `rgb(245, 247, 250)` |
| `--dsw-static-neutral-bluish-60` | `rgb(249, 250, 251)` |
| `--dsw-static-neutral-bluish-600` | `rgb(129, 133, 140)` |
| `--dsw-static-neutral-bluish-700` | `rgb(97, 102, 107)` |
| `--dsw-static-neutral-bluish-75` | `rgb(241, 243, 245)` |
| `--dsw-static-neutral-bluish-750` | `rgb(67, 69, 74)` |
| `--dsw-static-neutral-bluish-800` | `rgb(53, 54, 56)` |
| `--dsw-static-neutral-bluish-850` | `rgb(44, 44, 46)` |
| `--dsw-static-neutral-bluish-875` | `rgb(35, 35, 36)` |
| `--dsw-static-neutral-bluish-90` | `rgb(237, 240, 244)` |
| `--dsw-static-neutral-bluish-900` | `rgb(27, 27, 28)` |
| `--dsw-static-neutral-bluish-950` | `rgb(21, 21, 23)` |
| `--dsw-static-red-100` | `rgb(254, 226, 226)` |
| `--dsw-static-red-400` | `rgb(242, 90, 90)` |
| `--dsw-static-red-400-a12` | `rgb(242 90 90 / 12%)` |
| `--dsw-static-red-50` | `rgb(254, 242, 242)` |
| `--dsw-static-red-500` | `rgb(239, 68, 68)` |
| `--dsw-static-red-600` | `rgb(236, 19, 19)` |
| `--dsw-static-red-600-a08` | `rgb(236 19 19 / 8%)` |
| `--dsw-static-red-900` | `rgb(87, 12, 12)` |
| `--dsw-static-violet-400` | `rgb(167, 139, 250)` |
| `--dsw-static-violet-600` | `rgb(124, 58, 237)` |
