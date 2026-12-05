// Sends the person to Discord's "Authorize" page. We only ask for "identify": username, ID and avatar.
const { crypto, TEAMS, env, sign, cookie, redirect } = require("./_lib");

module.exports = (req, res) => {
  const team = TEAMS.includes(req.query.team) ? req.query.team : "staff";
  const state = crypto.randomBytes(16).toString("hex");
  const url = new URL("https://discord.com/oauth2/authorize");
  url.search = new URLSearchParams({
    client_id: env("DISCORD_CLIENT_ID"),
    redirect_uri: `${env("SITE_URL").replace(/\/$/, "")}/api/callback`,
    response_type: "code",
    scope: "identify",
    state,
    prompt: "none",
  });
  redirect(res, url.toString(), [cookie("mc_state", sign({ state, team }, 600), 600)]);
};
