// Who's logged in (the form page asks this when it opens).
const { session, json } = require("./_lib");

module.exports = (req, res) => {
  const s = session(req);
  if (!s) return json(res, 401, { error: "not_logged_in" });
  json(res, 200, { id: s.id, username: s.username, global: s.global, avatar: s.avatar });
};
