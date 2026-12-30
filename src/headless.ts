export * from './search/types.js'
export * from './search/facade.js'
export * from './search/server.js'
export { searchReducer, defaultMergeServerResults, type SearchAction } from './search/state.js'
export { mergeSearchOptions, resolveRanges, buildMatchSnippet, isValidRegexQuery, escapeRegex,
  isHighlightCaseSensitive, isHighlightWholeWord, type MatchSnippet } from './search/miniSearchAdapter.js'
export { createSearchApi, type SearchApi } from './api.js'
