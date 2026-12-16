// The social post page (social.html): its own words (UI) and the words a post is written with (POST), 8 languages.
// The names and descriptions of the capabilities themselves are not here: they are the hub's own (i18n.js TAB_TEXT
// and the mode texts in TEXT), so a post always says what the app says.

/** The systems a capability belongs to, in the order the page lists them; `tags` are the hashtags a post adds. */
export const GROUPS = [
  { id: 'security', tabs: ['wallet', 'quantum'], tags: ['PostQuantum', 'MLDSA'] },
  { id: 'trade', tabs: ['swap'], tags: ['DeFi', 'DEX'] },
  { id: 'crosschain', tabs: ['saphan'], tags: ['CrossChain', 'Hyperlane'] },
  { id: 'offline', tabs: ['offline'], tags: ['OfflinePayments'] },
  { id: 'ai', tabs: ['neuro', 'ai', 'aichain', 'immune', 'audit', 'agents'], tags: ['AI', 'Web3Security'] },
  { id: 'gov', tabs: ['stake', 'gov'], tags: ['Staking', 'DAO'] },
  { id: 'earn', tabs: ['earn', 'mine'], tags: ['ZTPHY'] },
  { id: 'nft', tabs: ['nft'], tags: ['NFT'] },
  { id: 'data', tabs: ['home', 'explorer', 'analytics', 'defi', 'leaderboard'], tags: ['Blockchain'] },
  { id: 'build', tabs: ['dev', 'drop'], tags: ['BuildOnZETAPHY', 'Developers'] },
  // a tab no group names lands here, so a new tab is still offered (and a test asks for it to be placed)
  { id: 'other', tabs: [], tags: [] },
];
export const BASE_TAGS = ['ZETAPHY', 'ZTPHY'];

export const GROUP_NAME = {
  en: { security: 'Wallet & quantum safety', trade: 'Trading', crosschain: 'Cross-chain', offline: 'Offline payments', ai: 'AI & Neuro', gov: 'Staking & governance', earn: 'Earn ZTPHY', nft: 'NFT', data: 'Data & explorer', build: 'Developers', other: 'More' },
  th: { security: 'กระเป๋าและความปลอดภัยควอนตัม', trade: 'ซื้อขายแลกเปลี่ยน', crosschain: 'ข้ามเชน', offline: 'จ่ายเงินออฟไลน์', ai: 'AI และ Neuro', gov: 'Stake และการกำกับดูแล', earn: 'รับ ZTPHY', nft: 'NFT', data: 'ข้อมูลและ Explorer', build: 'นักพัฒนา', other: 'อื่นๆ' },
  zh: { security: '钱包与抗量子安全', trade: '交易', crosschain: '跨链', offline: '离线支付', ai: 'AI 与 Neuro', gov: '质押与治理', earn: '获取 ZTPHY', nft: 'NFT', data: '数据与浏览器', build: '开发者', other: '更多' },
  es: { security: 'Billetera y seguridad cuántica', trade: 'Intercambio', crosschain: 'Entre cadenas', offline: 'Pagos sin conexión', ai: 'IA y Neuro', gov: 'Staking y gobernanza', earn: 'Consigue ZTPHY', nft: 'NFT', data: 'Datos y explorador', build: 'Desarrolladores', other: 'Más' },
  ko: { security: '지갑과 양자 보안', trade: '거래', crosschain: '크로스체인', offline: '오프라인 결제', ai: 'AI와 Neuro', gov: '스테이킹과 거버넌스', earn: 'ZTPHY 받기', nft: 'NFT', data: '데이터와 익스플로러', build: '개발자', other: '더 보기' },
  ja: { security: 'ウォレットと耐量子セキュリティ', trade: '取引', crosschain: 'クロスチェーン', offline: 'オフライン決済', ai: 'AI と Neuro', gov: 'ステーキングとガバナンス', earn: 'ZTPHY を得る', nft: 'NFT', data: 'データとエクスプローラー', build: '開発者', other: 'その他' },
  ru: { security: 'Кошелёк и квантовая защита', trade: 'Обмен', crosschain: 'Между сетями', offline: 'Офлайн-платежи', ai: 'ИИ и Neuro', gov: 'Стейкинг и управление', earn: 'Получить ZTPHY', nft: 'NFT', data: 'Данные и обозреватель', build: 'Разработчикам', other: 'Ещё' },
  vi: { security: 'Ví & an toàn lượng tử', trade: 'Giao dịch', crosschain: 'Liên chuỗi', offline: 'Thanh toán ngoại tuyến', ai: 'AI & Neuro', gov: 'Staking & quản trị', earn: 'Nhận ZTPHY', nft: 'NFT', data: 'Dữ liệu & explorer', build: 'Nhà phát triển', other: 'Khác' },
};

/**
 * Capabilities with no tab of their own. `nav`: the words are the hub's own nav link (TEXT[nav…], tip…); else here.
 * `soon`: not on mainnet yet (the post says so).
 */
export const EXTRAS = [
  { id: 'validators', group: 'gov', icon: 'stake', href: 'validators.html', nav: ['navGuide', 'tipGuide'] },
  { id: 'got', group: 'earn', icon: 'wallet', href: 'got-ztphy.html', nav: ['navGot', 'tipGot'] },
  { id: 'forecasts', group: 'ai', icon: 'neuro', href: 'forecasts.html', nav: ['navForecasts', 'tipForecasts'], soon: true },
  { id: 'oracle', group: 'crosschain', icon: 'neuro', href: '?tab=immune' },
];
export const EXTRA_TEXT = {
  en: { oracle: ['Neuro Oracle on BNB Chain & Base', "Contracts on BNB Chain and Base can read Neuro's threat flags\nThe flags travel over Hyperlane and are checked by our validators' ISM"] },
  th: { oracle: ['Neuro Oracle บน BNB Chain และ Base', 'สัญญาบน BNB Chain และ Base อ่านธงความเสี่ยงของ Neuro ได้\nธงเดินทางผ่าน Hyperlane และตรวจโดย ISM ของ validator ของเรา'] },
  zh: { oracle: ['BNB Chain 与 Base 上的 Neuro Oracle', 'BNB Chain 和 Base 上的合约可读取 Neuro 的风险标记\n标记经 Hyperlane 传递，由我们验证者的 ISM 校验'] },
  es: { oracle: ['Neuro Oracle en BNB Chain y Base', 'Los contratos en BNB Chain y Base pueden leer las alertas de Neuro\nLas alertas viajan por Hyperlane y las verifica el ISM de nuestros validadores'] },
  ko: { oracle: ['BNB Chain·Base의 Neuro Oracle', 'BNB Chain과 Base의 컨트랙트가 Neuro의 위험 표시를 읽을 수 있습니다\n표시는 Hyperlane으로 전달되고 우리 검증인의 ISM이 확인합니다'] },
  ja: { oracle: ['BNB Chain と Base の Neuro Oracle', 'BNB Chain と Base のコントラクトが Neuro の危険フラグを読めます\nフラグは Hyperlane で届き、私たちのバリデーターの ISM が検証します'] },
  ru: { oracle: ['Neuro Oracle в BNB Chain и Base', 'Контракты в BNB Chain и Base могут читать метки угроз Neuro\nМетки идут через Hyperlane и проверяются ISM наших валидаторов'] },
  vi: { oracle: ['Neuro Oracle trên BNB Chain & Base', 'Hợp đồng trên BNB Chain và Base đọc được cờ rủi ro của Neuro\nCờ đi qua Hyperlane và được ISM của validator chúng tôi kiểm tra'] },
};

/** The words of a post. {n} {g} {h} {v} {s} {k} {link} are filled in. */
export const POST = {
  en: {
    open: '✅ Live on ZETAPHY mainnet', soon: '⏳ Coming to mainnet', try: '👉 {link}', news: '📰 ZETAPHY update',
    groupSub: '{n} capabilities on ZETAPHY', allHead: 'Everything you can do on ZETAPHY', allSub: '{n} capabilities in {g} systems',
    liveHead: 'ZETAPHY mainnet, live now', liveSub: 'A post-quantum chain (ML-DSA-44), chain id 3659',
    height: '⛓️ Block {h}', vals: '🖥️ {v} validators', val1: '🖥️ 1 validator', secs: '⏱️ {s} s per block', openCount: '🧩 {k} systems open on mainnet',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} open', honestShort: 'ℹ️ Today: 1 validator, no external audit yet.', honest: 'ℹ️ Honest status: ZETAPHY runs with one validator today and its contracts are not externally audited.',
  },
  th: {
    open: '✅ ใช้งานได้แล้วบน ZETAPHY mainnet', soon: '⏳ กำลังจะมาบน mainnet', try: '👉 {link}', news: '📰 อัปเดตจาก ZETAPHY',
    groupSub: '{n} ความสามารถบน ZETAPHY', allHead: 'ทุกอย่างที่ทำได้บน ZETAPHY', allSub: '{n} ความสามารถ ใน {g} ระบบ',
    liveHead: 'ZETAPHY mainnet สด ตอนนี้', liveSub: 'เชนต้านควอนตัม (ML-DSA-44) chain id 3659',
    height: '⛓️ บล็อก {h}', vals: '🖥️ validator {v} ตัว', val1: '🖥️ validator 1 ตัว', secs: '⏱️ {s} วินาทีต่อบล็อก', openCount: '🧩 เปิดใช้บน mainnet แล้ว {k} ระบบ',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} เปิดแล้ว', honestShort: 'ℹ️ ตอนนี้: validator 1 ตัว ยังไม่ผ่าน audit ภายนอก', honest: 'ℹ️ บอกตามจริง: ตอนนี้ ZETAPHY มี validator ตัวเดียว และสัญญายังไม่ผ่านการ audit จากภายนอก',
  },
  zh: {
    open: '✅ 已在 ZETAPHY 主网上线', soon: '⏳ 即将上线主网', try: '👉 {link}', news: '📰 ZETAPHY 动态',
    groupSub: 'ZETAPHY 上的 {n} 项功能', allHead: '在 ZETAPHY 上能做的一切', allSub: '{g} 个系统中的 {n} 项功能',
    liveHead: 'ZETAPHY 主网实况', liveSub: '抗量子链（ML-DSA-44），链 ID 3659',
    height: '⛓️ 区块 {h}', vals: '🖥️ {v} 个验证者', val1: '🖥️ 1 个验证者', secs: '⏱️ 每块 {s} 秒', openCount: '🧩 主网已开放 {k} 个系统',
    saphanOpen: '🌉 Saphan：ZTPHY ↔ {routes} 已开放', honestShort: 'ℹ️ 目前：1 个验证者，尚无外部审计。', honest: 'ℹ️ 如实说明：ZETAPHY 目前只有一个验证者，合约尚未经过外部审计。',
  },
  es: {
    open: '✅ Ya en la mainnet de ZETAPHY', soon: '⏳ Pronto en la mainnet', try: '👉 {link}', news: '📰 Novedad de ZETAPHY',
    groupSub: '{n} funciones en ZETAPHY', allHead: 'Todo lo que puedes hacer en ZETAPHY', allSub: '{n} funciones en {g} sistemas',
    liveHead: 'Mainnet de ZETAPHY, en vivo', liveSub: 'Una cadena poscuántica (ML-DSA-44), chain id 3659',
    height: '⛓️ Bloque {h}', vals: '🖥️ {v} validadores', val1: '🖥️ 1 validador', secs: '⏱️ {s} s por bloque', openCount: '🧩 {k} sistemas abiertos en mainnet',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} abierto', honestShort: 'ℹ️ Hoy: 1 validador, sin auditoría externa aún.', honest: 'ℹ️ Con franqueza: hoy ZETAPHY funciona con un solo validador y sus contratos no tienen auditoría externa.',
  },
  ko: {
    open: '✅ ZETAPHY 메인넷에서 사용 가능', soon: '⏳ 메인넷 출시 예정', try: '👉 {link}', news: '📰 ZETAPHY 소식',
    groupSub: 'ZETAPHY의 기능 {n}가지', allHead: 'ZETAPHY에서 할 수 있는 모든 것', allSub: '{g}개 시스템, 기능 {n}가지',
    liveHead: 'ZETAPHY 메인넷 실시간', liveSub: '양자 내성 체인(ML-DSA-44), 체인 ID 3659',
    height: '⛓️ 블록 {h}', vals: '🖥️ 검증인 {v}명', val1: '🖥️ 검증인 1명', secs: '⏱️ 블록당 {s}초', openCount: '🧩 메인넷에 열린 시스템 {k}개',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} 열림', honestShort: 'ℹ️ 현재: 검증인 1명, 외부 감사 전.', honest: 'ℹ️ 솔직히: 현재 ZETAPHY는 검증인이 하나이며 컨트랙트는 외부 감사를 받지 않았습니다.',
  },
  ja: {
    open: '✅ ZETAPHY メインネットで利用可能', soon: '⏳ メインネットに近日登場', try: '👉 {link}', news: '📰 ZETAPHY の最新情報',
    groupSub: 'ZETAPHY の {n} の機能', allHead: 'ZETAPHY でできること全部', allSub: '{g} のシステムに {n} の機能',
    liveHead: 'ZETAPHY メインネット、稼働中', liveSub: '耐量子チェーン（ML-DSA-44）、チェーン ID 3659',
    height: '⛓️ ブロック {h}', vals: '🖥️ バリデーター {v}', val1: '🖥️ バリデーター 1', secs: '⏱️ 1ブロック {s} 秒', openCount: '🧩 メインネットで {k} のシステムが稼働',
    saphanOpen: '🌉 Saphan：ZTPHY ↔ {routes} 開通', honestShort: 'ℹ️ 現在：バリデーター1、外部監査はまだ。', honest: 'ℹ️ 正直に：ZETAPHY は現在バリデーター1つで運用され、コントラクトは外部監査を受けていません。',
  },
  ru: {
    open: '✅ Уже в mainnet ZETAPHY', soon: '⏳ Скоро в mainnet', try: '👉 {link}', news: '📰 Новости ZETAPHY',
    groupSub: '{n} возможностей ZETAPHY', allHead: 'Всё, что можно делать в ZETAPHY', allSub: '{n} возможностей в {g} системах',
    liveHead: 'Mainnet ZETAPHY в эфире', liveSub: 'Постквантовая сеть (ML-DSA-44), chain id 3659',
    height: '⛓️ Блок {h}', vals: '🖥️ Валидаторов: {v}', val1: '🖥️ 1 валидатор', secs: '⏱️ {s} с на блок', openCount: '🧩 Открыто в mainnet: {k} систем',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} открыт', honestShort: 'ℹ️ Сейчас: 1 валидатор, внешнего аудита пока нет.', honest: 'ℹ️ Честно: сейчас у ZETAPHY один валидатор, а контракты не прошли внешний аудит.',
  },
  vi: {
    open: '✅ Đã chạy trên mainnet ZETAPHY', soon: '⏳ Sắp có trên mainnet', try: '👉 {link}', news: '📰 Cập nhật ZETAPHY',
    groupSub: '{n} tính năng trên ZETAPHY', allHead: 'Mọi thứ bạn làm được trên ZETAPHY', allSub: '{n} tính năng trong {g} hệ thống',
    liveHead: 'Mainnet ZETAPHY đang chạy', liveSub: 'Chuỗi kháng lượng tử (ML-DSA-44), chain id 3659',
    height: '⛓️ Khối {h}', vals: '🖥️ {v} validator', val1: '🖥️ 1 validator', secs: '⏱️ {s} giây mỗi khối', openCount: '🧩 {k} hệ thống mở trên mainnet',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} đã mở', honestShort: 'ℹ️ Hiện tại: 1 validator, chưa kiểm toán độc lập.', honest: 'ℹ️ Nói thật: hiện ZETAPHY chạy với một validator và hợp đồng chưa được kiểm toán độc lập.',
  },
};

/** The networks: `max` is the platform's text limit (X counts by its own rules: socialcore.xLength). */
export const PLATFORMS = [
  { id: 'general', max: null },
  { id: 'x', name: 'X', max: 280 },
  { id: 'telegram', name: 'Telegram', max: 4096 },
  { id: 'facebook', name: 'Facebook', max: null },
  { id: 'line', name: 'LINE', max: 5000 },
  { id: 'threads', name: 'Threads', max: 500 },
  { id: 'discord', name: 'Discord', max: 2000 },
];
