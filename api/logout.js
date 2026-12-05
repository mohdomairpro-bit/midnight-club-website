const { TEAMS, cookie, redirect } = require("./_lib");

module.exports = (req, res) => {
  const team = TEAMS.includes(req.query.team) ? req.query.team : "staff";
  redirect(res, `/apply.html#${team}`, [cookie("mc_session", "", 0)]);
};
