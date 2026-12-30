/* The two devices pick locally. Only team IDs and readiness cross the link. */
(function (root) {
  "use strict";
  const UI = root.RBC27UI;
  let catalog;

  async function rows(file) {
    const response = await fetch("html5game/v2/" + file + "_CO.txt");
    if (!response.ok) throw Error("Teams unavailable");
    const [header, ...lines] = (await response.text()).trim().split(/\r?\n/);
    const fields = header.split("\t");
    return lines.filter((s) => /^\d+\t/.test(s)).map((s) => {
      const values = s.split("\t");
      return Object.fromEntries(fields.map((key, i) => [key, values[i]]));
    });
  }

  async function load() {
    if (catalog) return catalog;
    const [schools, conferences] = await Promise.all([rows("Teams"), rows("Conferences")]);
    const college = { teams: {}, confs: {} };
    for (const c of conferences) college.confs[c.uid] = { name: c.name, tla: c.tla, tier: Number(c.tier) };
    for (const t of schools) {
      if (Number(t.uid) >= 32 && college.confs[t.conference])
        college.teams[t.uid] = { name: t.name, conference: Number(t.conference) };
    }
    const pro = { teams: {}, confs: { 1: { name: "AFC" }, 2: { name: "NFC" } }, conferenceTabs: true };
    const clubs = root.RBC27FranchiseMatch.exhibitionTeams();
    for (const t of clubs) {
      const v = root.RBC27FranchiseMatch.onlineVenue(t.uid, t.uid);
      pro.teams[t.uid] = { name: t.name, conference: v.home.conference === "AFC" ? 1 : 2, color: "#" + t.primary, pro: true };
    }
    if (!clubs.length || !Object.keys(college.teams).length) throw Error("Teams unavailable");
    return catalog = { college, pro, teams: { ...college.teams, ...pro.teams } };
  }

  const MINUTES = [1, 2, 3, 5];

  // A ready vote belongs to the exact pair displayed, even if someone changes
  // away and back to the same team. The peer can only write its own slot.
  function lineup(teams, mine, send, changed, start) {
    const picks = [null, null], revisions = [0, 0], ready = [false, false], votes = [0, 0];
    const other = 1 - mine;
    let started = false, lengthRevision = 0;
    // The host picks the quarter length. Changing it clears both ready votes,
    // so nobody is ever started on a length they did not see.
    const settings = { minutes: 2 };
    const key = () => picks.join("/") + ":" + revisions.join("/") + ":" + settings.minutes + "." + lengthRevision;
    // Ready messages may cross in flight. Confirm only the exact votes
    // seen by both players, even after Ready → Unready → Ready on one team.
    const confirmation = () => key() + ":" + votes.join("/");
    function problem() {
      if (!picks[mine]) return "CHOOSE YOUR TEAM";
      if (!picks[other]) return "WAITING FOR YOUR OPPONENT TO PICK";
      if (picks[0] === picks[1]) return "CHOOSE TWO DIFFERENT TEAMS";
      if (!!teams[picks[0]].pro !== !!teams[picks[1]].pro) return "BOTH PICK NFL OR BOTH PICK COLLEGE";
      return "";
    }
    function pick(side, uid) {
      if (started || !Number.isInteger(uid) || !teams[uid] || picks[side] === uid) return;
      picks[side] = uid;
      revisions[side]++;
      ready.fill(false);
      votes.fill(0);
      if (side === mine) send({ type: "team", uid });
      changed();
    }
    function length(side, minutes) {
      if (started || side !== 0 || !MINUTES.includes(minutes) || settings.minutes === minutes) return;
      settings.minutes = minutes;
      lengthRevision++;
      ready.fill(false);
      votes.fill(0);
      if (side === mine) send({ type: "length", minutes });
      changed();
    }
    function vote(side, value) {
      if (started || problem() || typeof value !== "boolean" || ready[side] === value) return;
      ready[side] = value;
      votes[side]++;
      if (side === mine) send({ type: "ready", value, key: key() });
      changed();
      // Confirm from the guest so an UNREADY in flight cannot start a game.
      if (mine === 1 && ready.every(Boolean)) send({ type: "confirmed", key: confirmation() });
    }
    return {
      picks, ready, problem, settings,
      nextLength() { if (!ready[mine]) length(mine, MINUTES[(MINUTES.indexOf(settings.minutes) + 1) % MINUTES.length]); },
      select(uid) { if (!ready[mine]) pick(mine, uid); },
      toggle() { if (!ready.every(Boolean)) vote(mine, !ready[mine]); },
      receive(msg) {
        if (started || !msg) return;
        if (msg.type === "team") return pick(other, msg.uid);
        if (msg.type === "length") return length(other, msg.minutes);
        if (msg.type === "ready" && msg.key === key()) return vote(other, msg.value);
        if (msg.type !== (mine === 0 ? "confirmed" : "start") || msg.key !== confirmation() ||
            !ready.every(Boolean) || problem()) return;
        started = true;
        if (mine === 0) send({ type: "start", key: confirmation() });
        start(picks.slice(), settings.minutes);
      },
    };
  }

  function open(link, data, stage, button, start, names = []) {
    const mine = link.hosting ? 0 : 1;
    const state = lineup(data.teams, mine, link.send, render, start);
    const { at, gp, esc } = UI;
    function card(side) {
      const x = side ? 247 : 15, uid = state.picks[side], team = data.teams[uid];
      const title = (side ? "HOME - " : "AWAY - ") + UI.esc(names[side] || (side ? "P2" : "P1")) + (side === mine ? " (YOU)" : "");
      const status = state.ready[side] ? "READY" : team ? "NOT READY" : "CHOOSING...";
      const name = team ? team.name.toUpperCase() : "PICK A TEAM";
      const size = Math.min(11, 185 / name.length);
      return '<div class="rbc-ui-frame" style="' + at(x, 48, 218, 124) + '">' +
        '<div class="rbc-ui-ft"><span>' + title + '</span></div></div>' +
        (team ? '<img alt="" data-logo="' + side + '" style="' + at(x + 85, 62, 48, 48) + ';object-fit:contain">' :
          '<div class="rbc-ui-dim" style="' + at(x, 74, 218) + ';font-size:' + gp(26) + '">?</div>') +
        '<div style="' + at(x, 119, 218) + ';font-size:' + gp(size) + '">' + esc(name) + '</div>' +
        '<div class="' + (state.ready[side] ? "rbc-ui-good" : "rbc-ui-gold") + '" style="' +
        at(x, 145, 218) + '">' + status + '</div>';
    }
    function render() {
      const voted = state.ready[mine], problem = state.problem();
      const hint = problem || (state.ready.every(Boolean) ? "BOTH READY" : voted ? "WAITING FOR OPPONENT" : "PRESS READY TO PLAY");
      stage.innerHTML = UI.header("HEAD TO HEAD") +
        card(0) + card(1) + '<div role="status" style="' + at(0, 176, 480) + '">' + hint + '</div>' +
        (mine === 0 ? button("QUARTERS: " + state.settings.minutes + " MIN", 150, 185, 180, "length", voted) :
          '<div class="rbc-ui-gold" style="' + at(0, 198, 480) + ';font-size:' + gp(7) + '">' +
          state.settings.minutes + " MINUTE QUARTERS - HOST PICKS</div>") +
        button("LEAVE", 15, 218, 78, "home") +
        button("NFL", 111, 218, 78, "pro", voted) + button("COLLEGE", 199, 218, 110, "college", voted) +
        button(voted ? "UNREADY" : "READY", 327, 218, 138, "ready", !!problem || state.ready.every(Boolean));
      for (const img of stage.querySelectorAll("[data-logo]")) {
        const uid = state.picks[img.dataset.logo];
        const logo = data.pro.teams[uid] ? root.RBC27FranchiseMatch.logoUrlReady(uid) : root.RBC27Home.collegeLogo(uid);
        logo.then((url) => { if (url && img.isConnected) img.src = url; }).catch(() => {});
      }
    }
    render();
    link.onmessage = state.receive;
    return (action) => {
      if (action === "ready") return state.toggle();
      if (action === "length") return state.nextLength();
      if ((action !== "college" && action !== "pro") || state.ready[mine]) return;
      const group = data[action], current = state.picks[mine];
      // The shared NFL grid opens on a conference, the college grid on divisions.
      const selected = group.teams[current] ? current : null;
      root.RBC27TeamPicker.open({ ...group, title: "PICK YOUR TEAM", selected, zIndex: 2147483020, onPick: state.select });
    };
  }
  root.RBUTeams = { load, lineup, open };
})(window);
