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
  { id: 'build', tabs: ['dev'], tags: ['BuildOnZETAPHY', 'Developers'] },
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
    open: '✅ Live on ZETAPHY mainnet', soon: '⏳ Coming to mainnet', try: '👉 {link}',
    groupSub: '{n} capabilities on ZETAPHY', allHead: 'Everything you can do on ZETAPHY', allSub: '{n} capabilities in {g} systems',
    liveHead: 'ZETAPHY mainnet, live now', liveSub: 'A post-quantum chain (ML-DSA-44), chain id 3659',
    height: '⛓️ Block {h}', vals: '🖥️ {v} validators', val1: '🖥️ 1 validator', secs: '⏱️ {s} s per block', openCount: '🧩 {k} systems open on mainnet',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} open', honestShort: 'ℹ️ Today: 1 validator, no external audit yet.', honest: 'ℹ️ Honest status: ZETAPHY runs with one validator today and its contracts are not externally audited.',
  },
  th: {
    open: '✅ ใช้งานได้แล้วบน ZETAPHY mainnet', soon: '⏳ กำลังจะมาบน mainnet', try: '👉 {link}',
    groupSub: '{n} ความสามารถบน ZETAPHY', allHead: 'ทุกอย่างที่ทำได้บน ZETAPHY', allSub: '{n} ความสามารถ ใน {g} ระบบ',
    liveHead: 'ZETAPHY mainnet สด ตอนนี้', liveSub: 'เชนต้านควอนตัม (ML-DSA-44) chain id 3659',
    height: '⛓️ บล็อก {h}', vals: '🖥️ validator {v} ตัว', val1: '🖥️ validator 1 ตัว', secs: '⏱️ {s} วินาทีต่อบล็อก', openCount: '🧩 เปิดใช้บน mainnet แล้ว {k} ระบบ',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} เปิดแล้ว', honestShort: 'ℹ️ ตอนนี้: validator 1 ตัว ยังไม่ผ่าน audit ภายนอก', honest: 'ℹ️ บอกตามจริง: ตอนนี้ ZETAPHY มี validator ตัวเดียว และสัญญายังไม่ผ่านการ audit จากภายนอก',
  },
  zh: {
    open: '✅ 已在 ZETAPHY 主网上线', soon: '⏳ 即将上线主网', try: '👉 {link}',
    groupSub: 'ZETAPHY 上的 {n} 项功能', allHead: '在 ZETAPHY 上能做的一切', allSub: '{g} 个系统中的 {n} 项功能',
    liveHead: 'ZETAPHY 主网实况', liveSub: '抗量子链（ML-DSA-44），链 ID 3659',
    height: '⛓️ 区块 {h}', vals: '🖥️ {v} 个验证者', val1: '🖥️ 1 个验证者', secs: '⏱️ 每块 {s} 秒', openCount: '🧩 主网已开放 {k} 个系统',
    saphanOpen: '🌉 Saphan：ZTPHY ↔ {routes} 已开放', honestShort: 'ℹ️ 目前：1 个验证者，尚无外部审计。', honest: 'ℹ️ 如实说明：ZETAPHY 目前只有一个验证者，合约尚未经过外部审计。',
  },
  es: {
    open: '✅ Ya en la mainnet de ZETAPHY', soon: '⏳ Pronto en la mainnet', try: '👉 {link}',
    groupSub: '{n} funciones en ZETAPHY', allHead: 'Todo lo que puedes hacer en ZETAPHY', allSub: '{n} funciones en {g} sistemas',
    liveHead: 'Mainnet de ZETAPHY, en vivo', liveSub: 'Una cadena poscuántica (ML-DSA-44), chain id 3659',
    height: '⛓️ Bloque {h}', vals: '🖥️ {v} validadores', val1: '🖥️ 1 validador', secs: '⏱️ {s} s por bloque', openCount: '🧩 {k} sistemas abiertos en mainnet',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} abierto', honestShort: 'ℹ️ Hoy: 1 validador, sin auditoría externa aún.', honest: 'ℹ️ Con franqueza: hoy ZETAPHY funciona con un solo validador y sus contratos no tienen auditoría externa.',
  },
  ko: {
    open: '✅ ZETAPHY 메인넷에서 사용 가능', soon: '⏳ 메인넷 출시 예정', try: '👉 {link}',
    groupSub: 'ZETAPHY의 기능 {n}가지', allHead: 'ZETAPHY에서 할 수 있는 모든 것', allSub: '{g}개 시스템, 기능 {n}가지',
    liveHead: 'ZETAPHY 메인넷 실시간', liveSub: '양자 내성 체인(ML-DSA-44), 체인 ID 3659',
    height: '⛓️ 블록 {h}', vals: '🖥️ 검증인 {v}명', val1: '🖥️ 검증인 1명', secs: '⏱️ 블록당 {s}초', openCount: '🧩 메인넷에 열린 시스템 {k}개',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} 열림', honestShort: 'ℹ️ 현재: 검증인 1명, 외부 감사 전.', honest: 'ℹ️ 솔직히: 현재 ZETAPHY는 검증인이 하나이며 컨트랙트는 외부 감사를 받지 않았습니다.',
  },
  ja: {
    open: '✅ ZETAPHY メインネットで利用可能', soon: '⏳ メインネットに近日登場', try: '👉 {link}',
    groupSub: 'ZETAPHY の {n} の機能', allHead: 'ZETAPHY でできること全部', allSub: '{g} のシステムに {n} の機能',
    liveHead: 'ZETAPHY メインネット、稼働中', liveSub: '耐量子チェーン（ML-DSA-44）、チェーン ID 3659',
    height: '⛓️ ブロック {h}', vals: '🖥️ バリデーター {v}', val1: '🖥️ バリデーター 1', secs: '⏱️ 1ブロック {s} 秒', openCount: '🧩 メインネットで {k} のシステムが稼働',
    saphanOpen: '🌉 Saphan：ZTPHY ↔ {routes} 開通', honestShort: 'ℹ️ 現在：バリデーター1、外部監査はまだ。', honest: 'ℹ️ 正直に：ZETAPHY は現在バリデーター1つで運用され、コントラクトは外部監査を受けていません。',
  },
  ru: {
    open: '✅ Уже в mainnet ZETAPHY', soon: '⏳ Скоро в mainnet', try: '👉 {link}',
    groupSub: '{n} возможностей ZETAPHY', allHead: 'Всё, что можно делать в ZETAPHY', allSub: '{n} возможностей в {g} системах',
    liveHead: 'Mainnet ZETAPHY в эфире', liveSub: 'Постквантовая сеть (ML-DSA-44), chain id 3659',
    height: '⛓️ Блок {h}', vals: '🖥️ Валидаторов: {v}', val1: '🖥️ 1 валидатор', secs: '⏱️ {s} с на блок', openCount: '🧩 Открыто в mainnet: {k} систем',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} открыт', honestShort: 'ℹ️ Сейчас: 1 валидатор, внешнего аудита пока нет.', honest: 'ℹ️ Честно: сейчас у ZETAPHY один валидатор, а контракты не прошли внешний аудит.',
  },
  vi: {
    open: '✅ Đã chạy trên mainnet ZETAPHY', soon: '⏳ Sắp có trên mainnet', try: '👉 {link}',
    groupSub: '{n} tính năng trên ZETAPHY', allHead: 'Mọi thứ bạn làm được trên ZETAPHY', allSub: '{n} tính năng trong {g} hệ thống',
    liveHead: 'Mainnet ZETAPHY đang chạy', liveSub: 'Chuỗi kháng lượng tử (ML-DSA-44), chain id 3659',
    height: '⛓️ Khối {h}', vals: '🖥️ {v} validator', val1: '🖥️ 1 validator', secs: '⏱️ {s} giây mỗi khối', openCount: '🧩 {k} hệ thống mở trên mainnet',
    saphanOpen: '🌉 Saphan: ZTPHY ↔ {routes} đã mở', honestShort: 'ℹ️ Hiện tại: 1 validator, chưa kiểm toán độc lập.', honest: 'ℹ️ Nói thật: hiện ZETAPHY chạy với một validator và hợp đồng chưa được kiểm toán độc lập.',
  },
};

/** The page's own words. */
export const UI = {
  en: {
    title: 'Social posts', lede: 'Make a post about any part of ZETAPHY. The list of capabilities and their status come from the app itself and the chain, so new systems and new numbers appear here by themselves.',
    step1: 'What to post', step2: 'Edit', step3: 'Share',
    kItem: 'One capability', kGroup: 'One system', kAll: 'All systems', kLive: 'Chain live',
    group: 'System', item: 'Capability', postLang: 'Post language', platform: 'For', general: 'General',
    tags: 'Hashtags', live: 'Live numbers', honest: 'Honest status line', soonOpt: 'Include what is not on mainnet yet',
    headline: 'Headline', text: 'Post text', regen: 'Write again from the latest data', aspect: 'Picture', theme: 'Colour',
    copy: 'Copy text', copied: 'Copied.', download: 'Download picture', share: 'Share…', chars: '{n} / {max} characters', charsFree: '{n} characters', over: 'Too long for {p}: shorten the text.',
    loading: 'Reading the chain…', noLive: 'The chain did not answer: the post has no live numbers.', soonTag: 'not on mainnet yet',
    note: 'Nothing is posted for you: copy the text and the picture, or open a network\'s share box. Free, nothing sent to us.',
  },
  th: {
    title: 'โพสโซเชียล', lede: 'สร้างโพสเกี่ยวกับส่วนไหนของ ZETAPHY ก็ได้ รายการความสามารถและสถานะดึงมาจากแอปและเชนโดยตรง ระบบใหม่และตัวเลขใหม่จึงขึ้นที่นี่เอง',
    step1: 'จะโพสอะไร', step2: 'แก้ไข', step3: 'แชร์',
    kItem: 'ความสามารถเดียว', kGroup: 'ทั้งระบบ', kAll: 'ทุกระบบ', kLive: 'เชนสด',
    group: 'ระบบ', item: 'ความสามารถ', postLang: 'ภาษาโพส', platform: 'สำหรับ', general: 'ทั่วไป',
    tags: 'แฮชแท็ก', live: 'ตัวเลขสด', honest: 'บรรทัดบอกสถานะตามจริง', soonOpt: 'รวมสิ่งที่ยังไม่มีบน mainnet',
    headline: 'หัวข้อ', text: 'ข้อความโพส', regen: 'เขียนใหม่จากข้อมูลล่าสุด', aspect: 'รูป', theme: 'สี',
    copy: 'คัดลอกข้อความ', copied: 'คัดลอกแล้ว', download: 'ดาวน์โหลดรูป', share: 'แชร์…', chars: '{n} / {max} ตัวอักษร', charsFree: '{n} ตัวอักษร', over: 'ยาวเกินสำหรับ {p} ให้ตัดข้อความให้สั้นลง',
    loading: 'กำลังอ่านข้อมูลจากเชน…', noLive: 'เชนไม่ตอบ โพสนี้จึงไม่มีตัวเลขสด', soonTag: 'ยังไม่มีบน mainnet',
    note: 'ระบบไม่โพสแทนคุณ คัดลอกข้อความและรูปไปโพสเอง หรือเปิดหน้าต่างแชร์ของแต่ละเครือข่าย ฟรี ไม่มีอะไรส่งมาที่เรา',
  },
  zh: {
    title: '社交帖子', lede: '为 ZETAPHY 的任何部分制作帖子。功能列表及其状态直接来自应用和链，新系统和新数字会自动出现在这里。',
    step1: '发什么', step2: '编辑', step3: '分享',
    kItem: '单项功能', kGroup: '一个系统', kAll: '全部系统', kLive: '链上实况',
    group: '系统', item: '功能', postLang: '帖子语言', platform: '用于', general: '通用',
    tags: '话题标签', live: '实时数据', honest: '如实状态说明', soonOpt: '包含尚未上线主网的功能',
    headline: '标题', text: '帖子文字', regen: '用最新数据重写', aspect: '图片', theme: '颜色',
    copy: '复制文字', copied: '已复制。', download: '下载图片', share: '分享…', chars: '{n} / {max} 字符', charsFree: '{n} 字符', over: '对 {p} 来说太长：请缩短文字。',
    loading: '正在读取链上数据…', noLive: '链没有响应：此帖子没有实时数据。', soonTag: '尚未上线主网',
    note: '不会替你发帖：复制文字和图片，或打开各平台的分享框。免费，不向我们发送任何内容。',
  },
  es: {
    title: 'Publicaciones', lede: 'Crea una publicación sobre cualquier parte de ZETAPHY. La lista de funciones y su estado salen de la propia app y de la cadena, así que los sistemas y cifras nuevos aparecen aquí solos.',
    step1: 'Qué publicar', step2: 'Editar', step3: 'Compartir',
    kItem: 'Una función', kGroup: 'Un sistema', kAll: 'Todos los sistemas', kLive: 'Cadena en vivo',
    group: 'Sistema', item: 'Función', postLang: 'Idioma', platform: 'Para', general: 'General',
    tags: 'Hashtags', live: 'Cifras en vivo', honest: 'Línea de estado honesta', soonOpt: 'Incluir lo que aún no está en mainnet',
    headline: 'Titular', text: 'Texto', regen: 'Reescribir con los datos más recientes', aspect: 'Imagen', theme: 'Color',
    copy: 'Copiar texto', copied: 'Copiado.', download: 'Descargar imagen', share: 'Compartir…', chars: '{n} / {max} caracteres', charsFree: '{n} caracteres', over: 'Demasiado largo para {p}: acorta el texto.',
    loading: 'Leyendo la cadena…', noLive: 'La cadena no respondió: la publicación no tiene cifras en vivo.', soonTag: 'aún no en mainnet',
    note: 'No publicamos por ti: copia el texto y la imagen, o abre el cuadro de compartir de cada red. Gratis, no nos llega nada.',
  },
  ko: {
    title: '소셜 게시물', lede: 'ZETAPHY의 어떤 부분이든 게시물을 만드세요. 기능 목록과 상태는 앱과 체인에서 직접 가져오므로 새 시스템과 새 수치가 자동으로 나타납니다.',
    step1: '무엇을 올릴까', step2: '편집', step3: '공유',
    kItem: '기능 하나', kGroup: '시스템 하나', kAll: '모든 시스템', kLive: '체인 실시간',
    group: '시스템', item: '기능', postLang: '게시 언어', platform: '대상', general: '일반',
    tags: '해시태그', live: '실시간 수치', honest: '솔직한 상태 문구', soonOpt: '메인넷에 아직 없는 것도 포함',
    headline: '제목', text: '본문', regen: '최신 데이터로 다시 쓰기', aspect: '이미지', theme: '색상',
    copy: '텍스트 복사', copied: '복사했습니다.', download: '이미지 다운로드', share: '공유…', chars: '{n} / {max}자', charsFree: '{n}자', over: '{p}에는 너무 깁니다: 줄여 주세요.',
    loading: '체인을 읽는 중…', noLive: '체인이 응답하지 않아 실시간 수치가 없습니다.', soonTag: '메인넷 미출시',
    note: '대신 게시하지 않습니다. 텍스트와 이미지를 복사하거나 각 네트워크의 공유 창을 여세요. 무료이며 저희에게 아무것도 전송되지 않습니다.',
  },
  ja: {
    title: 'ソーシャル投稿', lede: 'ZETAPHY のどの部分についても投稿を作れます。機能の一覧と状態はアプリとチェーンから直接取るので、新しいシステムや数値は自動でここに出ます。',
    step1: '何を投稿', step2: '編集', step3: '共有',
    kItem: '機能ひとつ', kGroup: 'システムひとつ', kAll: '全システム', kLive: 'チェーンの今',
    group: 'システム', item: '機能', postLang: '投稿の言語', platform: '投稿先', general: '一般',
    tags: 'ハッシュタグ', live: 'ライブ数値', honest: '正直な状況の一文', soonOpt: 'メインネット未登場のものも含める',
    headline: '見出し', text: '本文', regen: '最新データで書き直す', aspect: '画像', theme: '色',
    copy: '本文をコピー', copied: 'コピーしました。', download: '画像をダウンロード', share: '共有…', chars: '{n} / {max} 文字', charsFree: '{n} 文字', over: '{p} には長すぎます：短くしてください。',
    loading: 'チェーンを読み込み中…', noLive: 'チェーンが応答しないため、ライブ数値はありません。', soonTag: 'メインネット未登場',
    note: '代わりに投稿はしません。本文と画像をコピーするか、各ネットワークの共有画面を開いてください。無料で、こちらには何も送られません。',
  },
  ru: {
    title: 'Посты в соцсети', lede: 'Сделайте пост о любой части ZETAPHY. Список возможностей и их статус берутся из самого приложения и сети, поэтому новые системы и цифры появляются здесь сами.',
    step1: 'О чём пост', step2: 'Правка', step3: 'Поделиться',
    kItem: 'Одна возможность', kGroup: 'Одна система', kAll: 'Все системы', kLive: 'Сеть сейчас',
    group: 'Система', item: 'Возможность', postLang: 'Язык поста', platform: 'Для', general: 'Общий',
    tags: 'Хэштеги', live: 'Живые цифры', honest: 'Честная строка о статусе', soonOpt: 'Включать то, чего ещё нет в mainnet',
    headline: 'Заголовок', text: 'Текст поста', regen: 'Написать заново по свежим данным', aspect: 'Картинка', theme: 'Цвет',
    copy: 'Копировать текст', copied: 'Скопировано.', download: 'Скачать картинку', share: 'Поделиться…', chars: '{n} / {max} символов', charsFree: '{n} символов', over: 'Слишком длинно для {p}: сократите текст.',
    loading: 'Читаем сеть…', noLive: 'Сеть не ответила: в посте нет живых цифр.', soonTag: 'ещё не в mainnet',
    note: 'Мы ничего не публикуем за вас: скопируйте текст и картинку или откройте окно «поделиться» нужной сети. Бесплатно, нам ничего не отправляется.',
  },
  vi: {
    title: 'Bài đăng mạng xã hội', lede: 'Tạo bài đăng về bất kỳ phần nào của ZETAPHY. Danh sách tính năng và trạng thái lấy trực tiếp từ ứng dụng và chuỗi, nên hệ thống và số liệu mới tự xuất hiện ở đây.',
    step1: 'Đăng gì', step2: 'Chỉnh sửa', step3: 'Chia sẻ',
    kItem: 'Một tính năng', kGroup: 'Một hệ thống', kAll: 'Mọi hệ thống', kLive: 'Chuỗi trực tiếp',
    group: 'Hệ thống', item: 'Tính năng', postLang: 'Ngôn ngữ bài', platform: 'Cho', general: 'Chung',
    tags: 'Hashtag', live: 'Số liệu trực tiếp', honest: 'Dòng trạng thái trung thực', soonOpt: 'Gồm cả thứ chưa có trên mainnet',
    headline: 'Tiêu đề', text: 'Nội dung', regen: 'Viết lại từ dữ liệu mới nhất', aspect: 'Ảnh', theme: 'Màu',
    copy: 'Sao chép nội dung', copied: 'Đã sao chép.', download: 'Tải ảnh', share: 'Chia sẻ…', chars: '{n} / {max} ký tự', charsFree: '{n} ký tự', over: 'Quá dài cho {p}: hãy rút gọn.',
    loading: 'Đang đọc chuỗi…', noLive: 'Chuỗi không phản hồi: bài không có số liệu trực tiếp.', soonTag: 'chưa có trên mainnet',
    note: 'Chúng tôi không đăng thay bạn: sao chép nội dung và ảnh, hoặc mở hộp chia sẻ của từng mạng. Miễn phí, không gửi gì cho chúng tôi.',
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
];
