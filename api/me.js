// Who's logged in, and how many tries they've used (the form page asks this when it opens).
const { session, json, triesUsed } = require("./_lib");

module.exports = async (req, res) => {
  const s = session(req);
  if (!s) return json(res, 401, { error: "not_logged_in" });
  let used = null;
  try { used = await triesUsed(s.id); } catch (e) { console.error("[me]", e.message); }
  json(res, 200, { id: s.id, username: s.username, global: s.global, avatar: s.avatar, used });
};
