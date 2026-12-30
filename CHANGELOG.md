# Changelog

All notable changes to `@virtual-search/core` are documented here.

## [Unreleased]

### Migration

- React applications should install `@tanstack/react-virtual@^3` explicitly alongside React and React DOM. These three packages are optional peers. The root entry retains the React adapter.
- Use `@virtual-search/core/headless` for the framework-independent engine and `@virtual-search/core/bff` for the Fetch-compatible server handler.

### Added

- Search strategy factories, incremental updates for appended rows and immutable replacements, and generated TypeScript declarations.
- JSON and NDJSON responses, cancellable streaming, partial results and explicit server states. Existing promise-based callbacks remain supported.
- Opt-in prefetch and preload with a bounded per-client cache, expiry and shared requests.
- Accessible search controls, keyboard focus restoration, live status updates and virtual row positions in the demo.
- Package tests without React and an HTTP integration check using the demo BFF.

- The default search now includes literal substrings inside words while keeping MiniSearch fuzzy and prefix results. A query such as `ra` finds and highlights the fragment in `rapid`, `paragraph`, and `vulnerability`.
- Email search in the demo now includes the sender field. News search includes the source and category fields. All visible searchable fields can be highlighted.
- Search option normalization now lives in core through `mergeSearchOptions`. Rapid consecutive option updates no longer lose state, and regex remains mutually exclusive with exact match.
- Added a search behavior matrix covering default search, regex, exact match, whole word, case sensitivity, Unicode, punctuation, phrases, multiple fields, repeated matches, invalid expressions, and fuzzy typos.
- **Server search overhaul** (`onServerSearch`), still fully transport-agnostic (no `fetch`/HTTP/GraphQL assumed):
  - `onServerSearch` now receives an `AbortSignal` as a second argument: pass it to your request so a superseded in-flight call can actually be cancelled
  - Stale responses are now ignored automatically, even if the signal isn't wired up, fixing a race where a slow earlier response could overwrite a faster later one
  - New `serverSearchMinLength` option (default `1`) to skip calling `onServerSearch` for very short queries
  - New `mergeServerResults` option: customize how server results combine with local `items` (default unchanged: append results not already present by `id`)
  - New `isServerSearching` return value: loading state for the server round-trip only, independent of the local (synchronous) `search.isSearching`
  - The headless controller handles debouncing and cancellation. The React hook exposes its state to the UI.

### Fixed

- `wholeWord` in the default search mode still allowed fuzzy and prefix matches, so a query such as `whit` matched and highlighted `White`. It now requires an identical full token by disabling both mechanisms. The documentation and search-mode test matrix now distinguish literal prefixes (`whit` → `White`) from typo-only matches (`quik` → `quick`).
- Prefix matches used to highlight the complete indexed token. Searching for `w` could paint all of `week` or `wanted`. Highlighting now follows the literal query, so only `w` is painted. Fuzzy matches with no literal occurrence still use the term reported by MiniSearch.
- `wholeWord` now uses Unicode-aware boundaries based on letters and numbers. Accented words such as `café` work correctly.
- `search.matches`/highlights were never recomputed when `items` changed shape after the initial search ran (e.g. `onServerSearch` results merging in, or a custom `mergeServerResults` reordering items): a matching server-fetched item would render in the list but not be highlighted or reachable via `nextMatch`/`prevMatch` until the next keystroke re-ran the query
- Falling below `serverSearchMinLength` (but not clearing the query entirely) left previously merged server results in `items` indefinitely instead of dropping them like an empty query does
- `evictStaleEntries` (a full IndexedDB scan for the height cache) ran on every `items` change instead of only when `cacheStoreName`/`cacheTtlMs` changed: a burst of server-search merges while typing triggered a redundant sweep on every character
- The server-hints → IndexedDB → Pretext height-init pass had no cancellation: if `items` changed again before a previous run's async steps finished, the stale run could still apply outdated heights or send a redundant batch to the Pretext worker
- `useSearchableList` gained `scrollAlign` (`'start' | 'center' | 'end' | 'auto'`, default `'center'`) applied to `nextMatch`/`prevMatch`/`goToMatch`: previously hardcoded
- `onSearchError` option: called when `onServerSearch` rejects, so the host app can surface an error (e.g. a toast) instead of the failure being silently swallowed
- `cacheTtlMs` option: how long a cached height stays valid before `bulkGetHeights`/`evictStaleEntries` treat it as stale (previously a hardcoded 30-day constant, now exported as `DEFAULT_TTL_MS`)
- `containerHeight` is now actually applied to the container element's `style.height`: previously a purely informational/unused prop, which was a footgun (it looked like it should size the container but silently did nothing)
- `SearchBar` gained a `labels` prop (`SearchBarLabels`) to override any built-in English string/aria-label for localization
- Dev-mode warning: `observeItem` now logs a `console.warn` (stripped in production builds) when a rendered item element is missing `data-vs-item-id`, since the failure mode without it (height never persists, navigation misbehaves) was previously silent
- `MatchMinimap`'s track now has an invisible `::before` hit-slop widening the tap target to at least 24px (WCAG/Apple HIG minimum) without changing the visible track width

### Fixed

- Server-search results (`onServerSearch`) merged into `items` were never cleared when the query was cleared via `setQuery('')`: they lingered until the next non-empty query overwrote them, silently inflating the list
- `scrollToMatch`'s corrective re-scroll (queued via `requestAnimationFrame` to settle after unmeasured items reflow) could stack multiple pending corrections when `nextMatch`/`prevMatch` fired in quick succession (e.g. holding Enter); the previous frame is now cancelled before queuing a new one
- The Pretext worker's `preparedCache` grew unboundedly for long-lived sessions with heavy item churn; it's now capped (LRU-ish eviction) at 20,000 entries

## [0.2.0]: 2026-07-01

### Added

- **Search options**: `regex`, `exactMatch`, `caseSensitive`, and `wholeWord` modes via `setSearchOptions`; `SearchBar` gained `.*` / `" "` / `|ab|` / `Aa` toggle buttons (shown when `onOptionsChange` is passed). `wholeWord` disables MiniSearch prefix matching in fuzzy mode and wraps the literal pattern in `\b` boundaries in exact-match mode; it's ignored (and the toggle disabled) in regex mode, where you write `\b` yourself
- **`MatchMinimap`**: overlays the scroll container's own scrollbar track with small yellow ticks (like find-in-page in browsers/VSCode), positioned by each match's real offset: not a generic even spread. Click anywhere on the track (not just exactly on a marker) to jump to the nearest match. Hover/focus a marker to see a tooltip with a short excerpt and the matched term in bold (pass `items` to enable it). Keyboard-navigable via roving tabindex (Arrow keys / Home / End) instead of one Tab stop per match
- `@chenglou/pretext` is now a real, always-installed dependency: the worker previously referenced it through a runtime-only dynamic import that could never resolve in the browser; it's now properly bundled by Vite
- `useSearchableList` gained `persistDebounceMs`, `resizeDebounceMs`, and `overscan` options (previously hardcoded constants) for tuning without forking the library
- `MatchMinimap` gained `markerHeightPx` and `snippetContextChars` props for the same reason
- `MatchMinimap` renders its own draggable scroll-position thumb (`.vs-minimap-thumb`) reflecting the scroll container's real viewport: see Fixed below for why

### Fixed

- `scrollToMatch` could land off-target on the first jump because unmeasured item heights shift the layout once real measurements land; it now re-corrects on the next animation frame
- `useSearchToggle` mutated a ref during render (`onOpenRef.current = onOpen`), which `eslint-plugin-react-hooks`'s `react-hooks/refs` rule flags as unsafe: moved into a `useEffect`
- `SearchBar`'s Enter-key handler used a ternary expression as a statement instead of an if/else
- Regex search mode could match a zero-width pattern (e.g. `9*`, `a?`) against every item instead of only items that actually contain the pattern
- `MatchMinimap`'s fallback positioning (used when `virtualizer.getOffsetForIndex` is unavailable) divided by match *count* instead of total *item count*, clustering markers near the bottom of the track regardless of actual position
- Highlight ranges broke entirely under `caseSensitive` in fuzzy search mode: MiniSearch's matched terms are lowercased internally, so a case-sensitive regex built from them could never match the original-case text, leaving only the generic active-row background with no highlighted term. `caseSensitive` is now only honored for `regex`/`exactMatch` modes (`isHighlightCaseSensitive`), where terms are extracted verbatim from the source text
- `MatchMinimap` markers bucketed at 1px resolution could visually overlap (marker height is ~4px), shadowing each other's hover/click targets in dense result sets: bucket stride now matches the marker's rendered footprint
- `SearchBar`'s `Aa` toggle was always clickable even in plain fuzzy mode, where it's a documented no-op: now disabled unless `regex` or `exactMatch` is active, with a title explaining why
- `MatchMinimap` scrolled away with the list content instead of staying fixed like a real scrollbar overlay: it was rendered as a DOM child *inside* the scrollable `.vs-container`, so its `position: absolute` offsets got carried along by the container's own scrolling: visible only near the top when unscrolled, and off-screen for the rest of the list. It now needs to be a sibling of `.vs-container` inside a non-scrolling wrapper (new `.vs-list-wrapper` class); see the updated `MatchMinimap` usage example in the README
- Once `MatchMinimap` was moved to that non-scrolling sibling position, it started painting over the native scrollbar track/thumb underneath (same screen position, higher paint order) instead of just the matches. Gave the track a translucent tinted background + left border (`z-index: 20`) so it reads as its own distinct lane: subtle enough not to intrude when no search is active, but the native thumb still shows through the gaps between markers
- `resolveRanges` didn't respect word boundaries even when `wholeWord` search correctly excluded a match: e.g. searching whole-word "cat" would still highlight "cat" inside "catalog" in the (correctly excluded) neighboring item's text if it happened to share a field. It now takes an optional `wholeWord` flag
- `MatchMinimap`'s marker `<button>`s had no `tabIndex` management, so a keyboard user tabbing through the page had to tab through one stop per match: potentially hundreds. Replaced with a roving-tabindex pattern (one Tab stop, Arrow-key navigation between markers)
- A dense result set could fill the *entire* minimap track with yellow marker ticks, visually burying the scrollbar thumb underneath with no visible handle left to grab. `MatchMinimap` now renders its own thumb reflecting the real scroll viewport, painted above the markers (`z-index: 30`) in a distinct color, protruding slightly past the track's right edge so it's always graspable: fully draggable via pointer events
- `searchItems` checked `query.trim()` only to decide whether the query was empty, but then searched with the original *untrimmed* query: a stray leading/trailing space changed what actually matched (e.g. `"cat "` could match inside `"concat is"` since there's no word boundary after a literal trailing space). The trimmed query is now used consistently for fuzzy, regex, and exact-match search

### Changed

- `MatchMinimap`'s `items` prop is now `VirtualItem[]` instead of a generic `<T extends VirtualItem>`: it only ever read `.id`/`.text`, so the generic added ceremony to every call site without adding safety
- `MatchMinimap`'s bucket count label changed from "N matches near this position" to "~N matches in this area" (both the `aria-label` and the hover tooltip): bucketing is a pixel-resolution artifact, so at low zoom (long lists / a short track) a single bucket can lump together matches actually scattered across a large chunk of the list. The old wording implied a precise, tightly-clustered location; the new one is explicit that it's a rounded-up count over an area. The marker's own height now also grows (log-scaled, capped at 3x) with cluster size, so a genuinely dense cluster reads as a visibly thicker band instead of the same thin tick as a single match

### DX

- Added a working ESLint flat config (`eslint.config.js` + `typescript-eslint` + `eslint-plugin-react-hooks`): the `lint` script previously referenced a package that wasn't installed or configured
- CI now runs `npm run lint` before typecheck/tests
- Added `lint:fix` and `prepublishOnly` (lint → typecheck → test → build) scripts, and a `sideEffects` field in `package.json` so bundlers know `styles.css` isn't safely tree-shakeable
- `dist-demo/` (a build artifact, rebuilt fresh by the deploy workflow on every push) was tracked in git despite `dist/` being gitignored: untracked and added to `.gitignore`
- Added `useSearchableList.test.tsx`: the hook itself had zero direct tests; only its dependencies were unit-tested individually. Covers the search lifecycle, match navigation/bounds, options re-search, `onServerSearch` item merging, and highlight/active-match getters
- Added test coverage for `SearchBar`'s option toggles (regex/exact/wholeWord/case-sensitive, including the disabled states) and `MatchMinimap`'s keyboard navigation: both previously untested
- Added test coverage for `MatchMinimap`'s scroll-position thumb (render/hide based on real scroll metrics, live update on scroll, drag-to-scroll math, click-through prevention) and its cluster-count wording/sizing: both previously untested
- 161 → 205 tests

## [0.1.0]: 2026-06-30

### Initial release

**Core features**

- `useSearchableList`: main hook combining virtualization, full-text search, and scroll-to-match
- `useSearchToggle`: Ctrl+F / Cmd+F keyboard binding with auto-focus, Escape to close, optional scope
- `SearchBar`: ready-made search input with match counter and prev/next navigation
- `HighlightedText`: renders character-level highlight ranges inside item text
- `resolveRanges`: exported utility for custom item renderers

**Height estimation: 4-layer cascade**

1. Server hints (`item._hints[bucket].p50`): zero extra round-trip
2. IndexedDB: this browser's real measurements from previous sessions (30-day TTL, keyed by viewport bucket + font hash)
3. Pretext Web Worker: off-thread text measurement via `@chenglou/pretext`; falls back to character-count heuristic when the package is not installed
4. EMA fallback: exponential moving average per item type, always available

**Architecture**

- Runtime measurement and scroll anchoring fully delegated to TanStack Virtual (`measureElement`)
- No duplicate `ResizeObserver` on items: TanStack owns measurement lifecycle
- MiniSearch index is built once and updated incrementally (`addAll`): never rebuilt on every `items` change
- O(1) match lookups via `Map` (not `.find()` per render)
- Highlight ranges resolved lazily: only for visible items

**Testing**

- 130 unit tests (Vitest + Testing Library)
- Covers: `HeightStore`, `searchReducer`, `resolveRanges`, `HighlightedText`, `SearchBar`, `useSearchToggle`, `heightCache`, EMA, debounce, viewport bucketing

**Accessibility**

- `SearchBar` uses `role="search"`, `aria-label`, `aria-live` on the match counter
- Navigation buttons have `aria-label` and keyboard hints in `title`

**Known limitations**

- Mixed-content items (images, tables): Pretext measures plain text only; TanStack corrects height on first render
- CSS child margins not included in measured height: use padding or `overflow: hidden`
- `system-ui` font: canvas and DOM measurements diverge on macOS: use a named font
- SSR: hook falls back to `defaultItemHeight` and hydrates on the client
