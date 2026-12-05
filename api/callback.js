// Discord sends the person back here after they press "Authorize".
const { API, env, sign, unsign, readCookies, cookie, redirect } = require("./_lib");

module.exports = async (req, res) => {
  const saved = unsign(readCookies(req).mc_state);
  const team = saved?.team || "staff";
  const fail = () => redirect(res, `/apply.html?login=failed#${team}`, [cookie("mc_state", "", 0)]);
  if (!saved || !req.query.code || req.query.state !== saved.state) return fail();
  try {
    const tok = await fetch(`${API}/oauth2/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: env("DISCORD_CLIENT_ID"),
        client_secret: env("DISCORD_CLIENT_SECRET"),
        grant_type: "authorization_code",
        code: String(req.query.code),
        redirect_uri: `${env("SITE_URL").replace(/\/$/, "")}/api/callback`,
      }),
    }).then((r) => r.json());
    if (!tok.access_token) return fail();
    const me = await fetch(`${API}/users/@me`, { headers: { Authorization: `Bearer ${tok.access_token}` } }).then((r) => r.json());
    if (!me.id) return fail();
    const user = { id: me.id, username: me.username, global: me.global_name || null, avatar: me.avatar || null };
    redirect(res, `/apply.html#${team}`, [cookie("mc_state", "", 0), cookie("mc_session", sign(user, 7 * 86400), 7 * 86400)]);
  } catch (e) {
    console.error("[callback]", e.message);
    fail();
  }
};
