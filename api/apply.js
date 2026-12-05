// Takes a finished application and has Kai post it in the applications channel
// with Accept / Deny buttons. The full answers are attached as a text file.
const { crypto, TEAMS, env, session, json, bot, isMember, triesUsed } = require("./_lib");
const FORMS = require("./_forms.json");

const recent = new Map(); // `${userId}:${team}` -> time, stops double-clicks sending twice

const clip = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function check(form, raw, user) {
  const answers = {}, bad = [];
  for (const q of form.sections.flatMap((s) => s.qs)) {
    let v = q.type === "discord" ? user.username : String(raw?.[q.id] ?? "").trim();
    if (q.type === "number" && v !== "") {
      const n = Number(v);
      if (!Number.isInteger(n) || n < q.min || n > q.max) { bad.push(q.id); continue; }
      v = String(n);
    }
    if ((q.type === "select" || q.type === "choice") && v !== "" && !q.opts.includes(v)) { bad.push(q.id); continue; }
    if (q.type === "short" && v.length > 100) { bad.push(q.id); continue; }
    if (q.type === "long" && v.length > 1000) { bad.push(q.id); continue; }
    if (!v && !q.optional) { bad.push(q.id); continue; }
    answers[q.id] = v;
  }
  return { answers, bad };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { error: "post_only" });
  const user = session(req);
  if (!user) return json(res, 401, { error: "not_logged_in" });
  const { team, answers: raw } = req.body || {};
  if (!TEAMS.includes(team)) return json(res, 400, { error: "bad_team", message: "Pick the Staff or Community application." });
  if (JSON.stringify(raw || {}).length > 30000) return json(res, 400, { error: "too_long", message: "That's too much text." });

  const form = FORMS[team];
  const { answers, bad } = check(form, raw, user);
  if (bad.length) return json(res, 400, { error: "invalid", fields: bad });

  const key = `${user.id}:${team}`;
  if (Date.now() - (recent.get(key) || 0) < 10 * 60_000) return json(res, 429, { error: "slow_down", message: "You just sent this application. Give the team a little time." });

  try {
    if (!(await isMember(user.id))) return json(res, 403, { error: "not_member" });
    const used = await triesUsed(user.id);
    if (used[team] >= form.tries) return json(res, 403, { error: "no_tries", message: `You've used all ${form.tries} tries for this application.` });

    const ref = "MC-" + crypto.randomBytes(4).toString("hex").slice(0, 5).toUpperCase();
    const roleKey = team === "staff" ? "staff" : (form.roleKeys[answers.role] || "community");
    const qs = form.sections.flatMap((s) => s.qs).filter((q) => q.type !== "discord");
    const name = user.global ? `${user.global} (@${user.username})` : `@${user.username}`;
    const avatar = user.avatar ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png?size=128` : undefined;

    // the embed shows every answer (long ones trimmed); Discord caps a message's embeds at 6,000 characters
    let cut = 420, fields;
    do {
      fields = qs.map((q) => ({ name: clip(q.q, 256), value: clip(answers[q.id] || "—", q.type === "long" ? cut : 1024), inline: ["number", "select", "short"].includes(q.type) }));
      cut -= 60;
    } while (fields.reduce((n, f) => n + f.name.length + f.value.length, 0) > 5400 && cut > 100);

    const embed = {
      color: team === "staff" ? 0xc9b5ff : 0x7ee0b0,
      author: { name: clip(name, 256), ...(avatar ? { icon_url: avatar } : {}) },
      title: `✦ ${form.name} application${team === "community" ? ` · ${answers.role}` : ""}`,
      description: `<@${user.id}> · ID \`${user.id}\``,
      fields,
      footer: { text: `ref ${ref} · applied through the website · full answers in the file` },
      timestamp: new Date().toISOString(),
    };
    const ping = process.env.PING_ROLE_ID;
    const payload = {
      content: ping ? `<@&${ping}> new ${form.name.toLowerCase()} application` : "",
      allowed_mentions: { roles: ping ? [ping] : [] },
      embeds: [embed],
      components: [{ type: 1, components: [
        { type: 2, style: 3, label: "Accept", custom_id: `wa:a:${roleKey}:${user.id}:${ref}` },
        { type: 2, style: 4, label: "Deny", custom_id: `wa:d:${roleKey}:${user.id}:${ref}` },
      ] }],
      attachments: [{ id: 0, filename: `${ref}-${user.username}.txt` }],
    };
    const full = [`${form.name} application · ${ref}`, `${name} · ID ${user.id}`, `Sent ${new Date().toUTCString()}`, "",
      ...form.sections.flatMap((s) => s.qs).map((q) => `${q.q}\n${answers[q.id] || "—"}\n`)].join("\n");

    const fd = new FormData();
    fd.append("payload_json", JSON.stringify(payload));
    fd.append("files[0]", new Blob([full], { type: "text/plain" }), `${ref}-${user.username}.txt`);
    const channel = team === "staff" ? env("STAFF_CHANNEL_ID") : (process.env.COMMUNITY_CHANNEL_ID || env("STAFF_CHANNEL_ID"));
    const r = await bot(`/channels/${channel}/messages`, { method: "POST", body: fd });
    if (!r.ok) {
      console.error("[apply] Discord said", r.status, await r.text());
      return json(res, 502, { error: "discord", message: "Luna couldn't post your application right now. Try again in a minute; your answers are saved." });
    }
    recent.set(key, Date.now());
    json(res, 200, { ref });
  } catch (e) {
    console.error("[apply]", e.message);
    json(res, 500, { error: "server", message: "Something went wrong on our side. Try again in a minute; your answers are saved." });
  }
};
