// Sending a post from this browser straight to the owner's own Telegram bot or Discord webhook (their keys, kept in
// their browser). Nothing goes through us. `fetchImpl` is passed in so the tests can stand in for the networks.

const TG = 'https://api.telegram.org';
const TG_CAPTION = 1024;
const TG_TEXT = 4096;
const DC_TEXT = 2000;

async function tgCall(fetchImpl, token, method, body) {
  const r = await fetchImpl(`${TG}/bot${token}/${method}`, { method: 'POST', body });
  const j = await r.json().catch(() => null);
  if (!j?.ok) throw new Error(j?.description || `Telegram ${r.status}`);
  return j.result;
}

/** The chat's name (checks the token and that the bot can see the chat). */
export async function telegramChat(fetchImpl, { token, chat }) {
  const f = new FormData();
  f.set('chat_id', chat);
  const c = await tgCall(fetchImpl, token, 'getChat', f);
  return c.title || (c.username ? `@${c.username}` : String(c.id));
}

/**
 * A post to Telegram: the picture with the text as its caption when the text fits (1024), else the picture and then the
 * text as its own message; text only when there is no picture.
 */
export async function sendTelegram(fetchImpl, { token, chat }, { text, image }) {
  if ([...text].length > TG_TEXT) throw new Error(`Telegram: over ${TG_TEXT} characters`);
  if (image) {
    const f = new FormData();
    f.set('chat_id', chat);
    f.set('photo', image, 'zetaphy.png');
    const short = [...text].length <= TG_CAPTION;
    if (short && text) f.set('caption', text);
    await tgCall(fetchImpl, token, 'sendPhoto', f);
    if (short) return;
  }
  const f = new FormData();
  f.set('chat_id', chat);
  f.set('text', text);
  await tgCall(fetchImpl, token, 'sendMessage', f);
}

/** The webhook's name (checks the URL). */
export async function discordName(fetchImpl, { hook }) {
  const r = await fetchImpl(hook, { method: 'GET' });
  const j = await r.json().catch(() => null);
  if (!r.ok || !j?.id) throw new Error(j?.message || `Discord ${r.status}`);
  return j.name || 'Discord';
}

/** A post to Discord: the text (up to 2000) with the picture attached. */
export async function sendDiscord(fetchImpl, { hook }, { text, image }) {
  if ([...text].length > DC_TEXT) throw new Error(`Discord: over ${DC_TEXT} characters`);
  const f = new FormData();
  f.set('payload_json', JSON.stringify({ content: text, allowed_mentions: { parse: [] } }));
  if (image) f.set('files[0]', image, 'zetaphy.png');
  const r = await fetchImpl(`${hook}?wait=true`, { method: 'POST', body: f });
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new Error(j?.message || `Discord ${r.status}`);
  }
}
