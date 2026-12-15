// The social studio's saved things, all in this browser only (localStorage): the posts ("My posts"), the automations
// and the channels (a Telegram bot, a Discord webhook). No server: nothing here is ever sent to us.
// Pure functions with the storage passed in, so the tests run them in Node.

export const KEYS = { posts: 'zetaphy-hub:social:posts', autos: 'zetaphy-hub:social:autos', chans: 'zetaphy-hub:social:channels' };
/** Posts kept (the oldest beyond this go); a photo makes a post big, so localStorage would fill up first. */
export const MAX_POSTS = 60;
export const EVERY_MINUTES = [60, 180, 360, 720, 1440];
export const EVENT_KINDS = ['proposal', 'saphan', 'update', 'milestone'];
/** Channels that post by themselves (an API call from this browser) and the ones that open the network's share page. */
export const API_CHANNELS = ['telegram', 'discord'];
export const SHARE_CHANNELS = ['x', 'facebook', 'line', 'threads'];

const parse = (s, fallback) => { try { const v = JSON.parse(s ?? ''); return v ?? fallback; } catch { return fallback; } };
export function load(storage, key, fallback) {
  try { return parse(storage.getItem(key), fallback); } catch { return fallback; }
}
/** false when the browser refused (full, private mode) */
export function save(storage, key, value) {
  try { storage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

export const newId = (now = Date.now()) => `${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** A post's state, as My posts filters it. */
export function stateOf(p) {
  if (p.review) return 'review';
  if (p.schedule?.status === 'scheduled') return 'scheduled';
  const res = p.results ?? [];
  if (res.some((r) => r.ready && !r.opened)) return 'ready';
  if (res.length) return res.some((r) => r.ok) ? 'done' : 'failed';
  return 'draft';
}

/** Newest first, at most MAX_POSTS; a post with the same id is replaced. */
export function upsert(posts, post) {
  const rest = posts.filter((p) => p.id !== post.id);
  return [post, ...rest].sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0)).slice(0, MAX_POSTS);
}

const HHMM = /^([01]?\d|2[0-3]):([0-5]\d)$/;
export const parseTimes = (s) => [...new Set(String(s ?? '').split(/[,\s]+/).filter((x) => HHMM.test(x)).map((x) => x.padStart(5, '0')))].sort();

/**
 * When an automation runs next after `from` (ms). every: from + minutes; daily: the next listed time of day in this
 * browser's time zone; event: never by the clock (it runs when an event comes).
 */
export function nextRun(trigger, from) {
  if (trigger?.type === 'every') return from + Math.max(60, Number(trigger.minutes) || 360) * 60_000;
  if (trigger?.type === 'daily') {
    const times = parseTimes((trigger.times ?? []).join(','));
    if (!times.length) return 0;
    for (let day = 0; day < 2; day += 1) {
      for (const t of times) {
        const [h, m] = t.split(':').map(Number);
        const d = new Date(from);
        d.setDate(d.getDate() + day);
        d.setHours(h, m, 0, 0);
        if (d.getTime() > from) return d.getTime();
      }
    }
  }
  return 0;
}

/** The scheduled posts whose time has come. */
export const duePosts = (posts, now) => posts.filter((p) => p.schedule?.status === 'scheduled' && p.schedule.at <= now);
/** The clock automations whose time has come. */
export const dueAutos = (autos, now) => autos.filter((a) => a.active && a.trigger?.type !== 'event' && a.nextAt > 0 && a.nextAt <= now);

/**
 * The events an event automation has not acted on yet. The first time it sees the list it only remembers it (an
 * automation started now does not post about everything that happened before).
 */
export function newEvents(auto, events) {
  const kinds = auto.trigger?.kinds ?? [];
  const mine = events.filter((e) => kinds.includes(e.kind));
  if (!Array.isArray(auto.seen)) return { fresh: [], seen: mine.map((e) => e.id) };
  const fresh = mine.filter((e) => !auto.seen.includes(e.id));
  return { fresh, seen: [...auto.seen, ...fresh.map((e) => e.id)].slice(-200) };
}

const TG_TOKEN = /^\d{5,}:[\w-]{30,}$/;
const DC_HOOK = /^https:\/\/(?:ptb\.|canary\.)?(?:discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/;
export const validTelegram = (token, chat) => TG_TOKEN.test(String(token ?? '').trim()) && /^(@[A-Za-z]\w{3,}|-?\d{5,})$/.test(String(chat ?? '').trim());
export const validDiscord = (hook) => DC_HOOK.test(String(hook ?? '').trim());
