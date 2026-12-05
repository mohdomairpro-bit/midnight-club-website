// Shared helpers for the Midnight Club applications site (Vercel serverless functions).
// Files starting with "_" are not turned into web addresses by Vercel.
const crypto = require("crypto");

const API = "https://discord.com/api/v10";
const TEAMS = ["staff", "community"];

function env(key) {
  const v = process.env[key];
  if (!v) throw new Error(`The site is missing the ${key} setting in Vercel.`);
  return v;
}

// ---- signed cookies (nobody can fake a login without SESSION_SECRET) ----
function sign(obj, ttlSec) {
  const body = Buffer.from(JSON.stringify({ ...obj, exp: Math.floor(Date.now() / 1000) + ttlSec })).toString("base64url");
  const mac = crypto.createHmac("sha256", env("SESSION_SECRET")).update(body).digest("base64url");
  return `${body}.${mac}`;
}
function unsign(token) {
  if (!token || !token.includes(".")) return null;
  const [body, mac] = token.split(".");
  const good = crypto.createHmac("sha256", env("SESSION_SECRET")).update(body).digest("base64url");
  if (!mac || mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  try {
    const o = JSON.parse(Buffer.from(body, "base64url").toString());
    return o.exp > Date.now() / 1000 ? o : null;
  } catch { return null; }
}
function readCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || "").split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i)] = decodeURIComponent(part.slice(i + 1));
  }
  return out;
}
function cookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
function session(req) { return unsign(readCookies(req).mc_session); }

function redirect(res, to, cookies = []) {
  if (cookies.length) res.setHeader("Set-Cookie", cookies);
  res.statusCode = 302;
  res.setHeader("Location", to);
  res.setHeader("Cache-Control", "no-store");
  res.end();
}
function json(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(obj));
}

// ---- Discord, as Kai (bot token) ----
async function bot(path, init = {}, retry = true) {
  const r = await fetch(API + path, { ...init, headers: { Authorization: `Bot ${env("DISCORD_BOT_TOKEN")}`, ...(init.headers || {}) } });
  if (r.status === 429 && retry) {
    const j = await r.json().catch(() => ({}));
    await new Promise((ok) => setTimeout(ok, Math.min(5000, (j.retry_after || 1) * 1000)));
    return bot(path, init, false);
  }
  return r;
}
async function isMember(userId) {
  const r = await bot(`/guilds/${env("GUILD_ID")}/members/${userId}`);
  return r.status === 200;
}

// How many applications this person has already sent, counted from the bot's own posts
// in the applications channel(s). Looks back through the last 1,000 messages of each channel.
async function triesUsed(userId) {
  const staffCh = env("STAFF_CHANNEL_ID"), commCh = process.env.COMMUNITY_CHANNEL_ID || staffCh;
  const used = { staff: 0, community: 0 };
  for (const ch of [...new Set([staffCh, commCh])]) {
    let before = "";
    for (let page = 0; page < 10; page++) {
      const r = await bot(`/channels/${ch}/messages?limit=100${before ? `&before=${before}` : ""}`);
      if (!r.ok) throw new Error(`can't read channel ${ch} (${r.status}): give the bot View Channel + Read Message History there`);
      const list = await r.json();
      for (const m of list) {
        if (m.author?.id !== env("DISCORD_CLIENT_ID")) continue;
        const e = m.embeds?.[0];
        if (!e?.description?.includes(`\`${userId}\``)) continue;
        if (/Staff Team application/.test(e.title || "")) used.staff++;
        else if (/Community Team application/.test(e.title || "")) used.community++;
      }
      if (list.length < 100) break;
      before = list[list.length - 1].id;
    }
  }
  return used;
}

module.exports = { crypto, API, TEAMS, env, sign, unsign, readCookies, cookie, session, redirect, json, bot, isMember, triesUsed };
