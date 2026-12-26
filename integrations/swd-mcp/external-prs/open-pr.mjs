#!/usr/bin/env node
// Opens ONE listing pull request on another project's repository, from the owner's GitHub account (2026-12-10).
// Run by .github/workflows/external-prs.yml. Targets: targets.json next to this file — only lists where SWD Audit fits.
//
//   node open-pr.mjs <target-id> --dry-run   show the change (no token needed)
//   node open-pr.mjs <target-id>             fork (once) -> branch -> commit the one line -> open the PR
//
// Safety: skips when the list already mentions SWD, when the branch already has an open PR, or when the anchor
// heading is missing (the list changed — fix targets.json by hand). Token: env EXTERNAL_PR_TOKEN, never printed.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const targets = JSON.parse(readFileSync(join(here, "targets.json"), "utf8"));
const [id] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const dry = process.argv.includes("--dry-run");
const t = targets.find((x) => x.id === id);
if (!t) {
  console.error(`unknown target "${id}". Known: ${targets.map((x) => x.id).join(", ")}`);
  process.exit(2);
}

const TOKEN = process.env.EXTERNAL_PR_TOKEN || "";
// The dry run reads with the workflow's own read-only token: anonymous calls from shared runner IPs hit the rate limit.
const AUTH = TOKEN || process.env.READ_TOKEN || "";
const api = async (path, init = {}) => {
  const r = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "swd-listing-pr",
      ...(AUTH ? { authorization: `Bearer ${AUTH}` } : {}),
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
  });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (!r.ok && r.status !== 404) throw new Error(`${init.method || "GET"} ${path}: HTTP ${r.status} ${data?.message || ""}`);
  return { status: r.status, data };
};
const b64 = (s) => Buffer.from(s, "utf8").toString("base64");
const unb64 = (s) => Buffer.from(s, "base64").toString("utf8");

// insertBefore: the entry goes after the last non-blank line above that heading (end of a section).
// insertBeforePrefix: the entry goes right above the first line starting with that text, searched only after the
// line equal to afterLine (alphabetical spot inside a section). entry may hold several lines ("\n").
function withEntry(text) {
  const lines = text.split("\n");
  // appendAfterLastPrefix: inside the section that starts at afterLine (up to the next "## " heading), the entry goes
  // after the last line starting with that text (end of a table "|" or of a list "- [").
  if (t.appendAfterLastPrefix) {
    const from = lines.findIndex((l) => l.includes(t.afterLine));
    if (from < 0) return null;
    let end = lines.findIndex((l, i) => i > from && l.startsWith("## "));
    if (end < 0) end = lines.length;
    let last = -1;
    for (let i = from + 1; i < end; i++) if (lines[i].startsWith(t.appendAfterLastPrefix)) last = i;
    if (last < 0) return null;
    lines.splice(last + 1, 0, ...t.entry.split("\n"));
    return lines.join("\n");
  }
  if (t.insertBeforePrefix) {
    const from = t.afterLine ? lines.findIndex((l) => l.includes(t.afterLine)) : 0;
    if (from < 0) return null;
    const at = lines.findIndex((l, i) => i > from && l.startsWith(t.insertBeforePrefix));
    if (at < 0) return null;
    lines.splice(at, 0, ...t.entry.split("\n"));
    return lines.join("\n");
  }
  const at = lines.findIndex((l) => l.trim() === t.insertBefore);
  if (at < 0) return null;
  let i = at - 1;
  while (i >= 0 && lines[i].trim() === "") i--;
  lines.splice(i + 1, 0, ...t.entry.split("\n"));
  return lines.join("\n");
}

const up = await api(`/repos/${t.repo}`);
if (up.status !== 200) throw new Error(`${t.repo} not found`);
const base = up.data.default_branch;
const file = await api(`/repos/${t.repo}/contents/${t.file}?ref=${base}`);
const current = unb64(file.data.content);
if (current.includes(t.skipIfContains)) {
  console.log(`skip: ${t.repo} already mentions ${t.skipIfContains}`);
  process.exit(0);
}
const next = withEntry(current);
if (next === null) {
  console.log(`::error::anchor "${t.insertBefore || t.insertBeforePrefix || t.appendAfterLastPrefix}" not found in ${t.repo}/${t.file} — the list changed; update targets.json`);
  process.exit(1);
}
console.log(`${t.repo}: adds before "${t.insertBefore || t.insertBeforePrefix || t.appendAfterLastPrefix}":\n${t.entry}`);
if (dry) process.exit(0);
if (!TOKEN) {
  console.log("::error::add the repository secret EXTERNAL_PR_TOKEN first");
  process.exit(1);
}

const me = (await api("/user")).data.login;
// some lists only merge PRs from accounts that starred them (the list's own rule); done before the open-PR check so
// re-running a target whose PR is already open still adds the star
if (t.star) {
  await api(`/user/starred/${t.repo}`, { method: "PUT" });
  console.log(`starred ${t.repo}`);
}
const open = await api(`/repos/${t.repo}/pulls?state=open&head=${me}:${t.branch}`);
if (open.data?.length) {
  console.log(`skip: PR already open: ${open.data[0].html_url}`);
  process.exit(0);
}


// fork (returns the existing fork when there is one), then wait until it answers
const fork = (await api(`/repos/${t.repo}/forks`, { method: "POST", body: JSON.stringify({ default_branch_only: true }) })).data;
const forkName = fork.full_name;
for (let i = 0; i < 20; i++) {
  if ((await api(`/repos/${forkName}`)).status === 200) break;
  await new Promise((r) => setTimeout(r, 3000));
}
await api(`/repos/${forkName}/merge-upstream`, { method: "POST", body: JSON.stringify({ branch: base }) }).catch(() => {});
const head = (await api(`/repos/${forkName}/git/ref/heads/${base}`)).data.object.sha;
const ref = await api(`/repos/${forkName}/git/ref/heads/${t.branch}`);
if (ref.status === 404) {
  await api(`/repos/${forkName}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${t.branch}`, sha: head }) });
}
const onBranch = (await api(`/repos/${forkName}/contents/${t.file}?ref=${t.branch}`)).data;
await api(`/repos/${forkName}/contents/${t.file}`, {
  method: "PUT",
  body: JSON.stringify({ message: t.title, content: b64(next), sha: onBranch.sha, branch: t.branch }),
});
const pr = await api(`/repos/${t.repo}/pulls`, {
  method: "POST",
  body: JSON.stringify({ title: t.title, head: `${me}:${t.branch}`, base, body: t.body, maintainer_can_modify: true }),
});
console.log(`PR opened: ${pr.data.html_url}`);
