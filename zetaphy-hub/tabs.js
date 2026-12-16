// The hub's tabs and the modes of a tab: one list for the hub (hub.js) and for the pages that describe the hub, such as
// the social post page (social.js), so a tab added here shows up everywhere without another list to keep in step.
// Their words (label, title, hover text) are in i18n.js TAB_TEXT; a mode's in TEXT (<set.text><Mode>, …Tip).
export const ICONS = {
  social: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  drop: '<path d="M3 11a9 9 0 0 1 18 0z"/><path d="M3 11l9 8 9-8M12 11v8"/>',
  ai: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M16 12h2"/><path d="M3 9h15a3 3 0 0 0-3-3H6"/>',
  swap: '<path d="M7 7h12l-3-3"/><path d="M17 17H5l3 3"/>',
  stake: '<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M9 12l2 2 4-4"/>',
  nft: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="M21 16l-5-5-9 9"/>',
  explorer: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  mine: '<path d="M3 9c4-5 13-6 18-2"/><path d="M12 6l-5 15"/>',
  guide: '<path d="M4 4h11l5 5v11H4z"/><path d="M8 13h8M8 17h5"/>',
  earn: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1.1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v1.5M12 16v1.5"/>',
  analytics: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  defi: '<circle cx="8" cy="8" r="5"/><circle cx="16" cy="16" r="5"/>',
  leaderboard: '<path d="M8 21V11H3v10zM14.5 21V4h-5v17zM21 21v-7h-5v7z"/>',
  dev: '<path d="M8 8l-5 4 5 4M16 8l5 4-5 4M13.5 5l-3 14"/>',
  agents: '<rect x="5" y="8" width="14" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01M9.5 16.5h5"/>',
  saphan: '<path d="M2 18h20"/><path d="M4 18v-3a8 8 0 0 1 16 0v3"/><path d="M8 18v-6M12 18v-7M16 18v-6"/>',
  gov: '<path d="M3 21h18M5 21V10M19 21V10M9 21v-7M15 21v-7M12 3l9 6H3z"/>',
  immune: '<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="M12 8v8M8 12h8"/>',
  aichain: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
  offline: '<path d="M3 8.5a14 14 0 0 1 18 0M6.5 12a9 9 0 0 1 11 0M10 15.5a4 4 0 0 1 4 0"/><circle cx="12" cy="19" r="1"/><path d="M3 3l18 18"/>',
  audit: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  quantum: '<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)"/>',
  neuro: '<path d="M9 3a3 3 0 0 0-3 3v1a3 3 0 0 0-2 5 3 3 0 0 0 2 5v1a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3z"/><path d="M15 3a3 3 0 0 1 3 3v1a3 3 0 0 1 2 5 3 3 0 0 1-2 5v1a3 3 0 0 1-6 0"/>',
};
// Their words (label, title, hover text) are in i18n.js TAB_TEXT.
export const TABS = [
  { id: 'home' },
  { id: 'wallet', src: 'wallet/' },
  { id: 'swap', src: 'swap/' },
  { id: 'stake', fresh: true },
  // feature: the network.js feature the tab needs; where mainnet has none yet, the tab shows "not on mainnet yet"
  { id: 'earn', page: true, fresh: true, feature: 'faucet' },
  { id: 'mine', page: true, fresh: true, feature: 'mining' },
  // no feature: ZTPHY to BNB Chain / Base (a mode) is on mainnet; the IBC mode needs the 'bridge' contracts (SAPHAN_MODES)
  { id: 'saphan', page: true, fresh: true },
  // also: the tab opens when any of these is on (on mainnet the airdrop card can come before the agent contracts)
  { id: 'agents', page: true, fresh: true, feature: 'agents', also: ['airdrop'] },
  // no feature: offline transfers (a mode) are on mainnet; the cheques mode needs the 'offline' contracts (OFFLINE_MODES)
  { id: 'offline', page: true, fresh: true },
  { id: 'audit', page: true, fresh: true, feature: 'audit' },
  { id: 'quantum', page: true, fresh: true, feature: 'quantumWallet' },
  { id: 'nft', src: 'nft/', feature: 'nft' },
  // airdrop any coin on any EVM chain (airdrop-service.html: the service's contracts are found on each chain by code)
  { id: 'drop', src: 'airdrop-service.html' },
  { id: 'explorer', src: 'explorer/', group: 'data' },
  { id: 'neuro', src: 'neuro/web/' },
  { id: 'ai', page: true, fresh: true, feature: 'aiMap' },
  { id: 'analytics', page: true, group: 'data', fresh: true },
  { id: 'defi', page: true, group: 'data', fresh: true },
  { id: 'leaderboard', page: true, group: 'data', fresh: true },
  { id: 'gov', page: true, group: 'data', fresh: true },
  { id: 'immune', page: true, group: 'data', fresh: true, feature: 'immune' },
  { id: 'aichain', page: true, group: 'data', fresh: true, feature: 'aiMap' },
  { id: 'dev', page: true, group: 'build', fresh: true },
  // a post (text and picture) about any of the tabs above, written from their own words and the chain's numbers
  { id: 'social', src: 'social.html', group: 'build' },
];

// A tab with modes holds one frame (or its own page) per mode, chosen with icons in a bar above it; remembered here.
// The Swap tab: the pools (AMM / DLMM, swap/), ZTPHY for any coin through LI.FI (swap-any.html) and person to
// person on ZETAPHY (p2p.html). The Offline tab: offline transfers on mainnet (offline-transfers.html, an ML-DSA-44
// vault key) and the cheques / swap orders / offline cash page (offline.js, its contracts only where `feature` is on).
export const ZTPHY_COIN = ['img', 'zetaphy-32.svg']; // the coin's own logo (this site)
export const SWAP_MODES = [
  { mode: 'pool', src: 'swap/', key: 'swap', app: 'swap', coins: [ZTPHY_COIN, ['#26a17b', '$']] },
  { mode: 'any', src: 'swap-any.html', key: 'swap-any', app: 'swap-any', coins: [ZTPHY_COIN, ['#f0b90b', 'B'], ['#627eea', 'E']] },
  { mode: 'p2p', src: 'p2p.html', key: 'swap-p2p', app: 'p2p', coins: [ZTPHY_COIN, ['#3fc8ff', '⇄'], ['#e85d9b', 'T']] },
];
export const OFFLINE_MODES = [
  { mode: 'transfers', src: 'offline-transfers.html', key: 'offline-transfers', app: 'offline-transfers', coins: [ZTPHY_COIN, ['#7c6cff', '⇢']] },
  // page: drawn by the tab's own page (offline.js), no frame; gated on its contracts like a tab
  { mode: 'cheques', page: true, feature: 'offline', coins: [['#f0b90b', '✓'], ['#e85d9b', '⇄']] },
];
// The Saphan tab: ZTPHY between ZETAPHY and BNB Chain / Base on mainnet (saphan-bridge.html, Hyperlane: vault and
// synthetic) and coins over IBC (the tab's own page, pages.js; its contracts only where `feature` is on).
export const SAPHAN_MODES = [
  { mode: 'ztphy', src: 'saphan-bridge.html', key: 'saphan-bridge', app: 'saphan-bridge', coins: [ZTPHY_COIN, ['#f0b90b', 'B'], ['#0052ff', 'B']] },
  { mode: 'ibc', page: true, feature: 'bridge', coins: [['#2775ca', '$'], ['#6f7390', '⚛']] },
];
export const MODE_SETS = { swap: { list: SWAP_MODES, text: 'swapMode' }, offline: { list: OFFLINE_MODES, text: 'offlineMode' }, saphan: { list: SAPHAN_MODES, text: 'saphanMode' } };
