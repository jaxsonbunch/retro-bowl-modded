/* RBC27: kickoff coverage releases at ball flight, not at the catch.
 * Leaves pre-kick setup, punts, field goals and post-catch pursuit alone.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27KickoffFlightCoverageFix) return;
  var previous = root.gml_Script_s_get_destination;
  if (typeof previous !== 'function') return;

  function first(handle) {
    if (handle == null || handle === -4 ||
        typeof root.GetWithArray !== 'function') return null;
    try {
      var items = root.GetWithArray(handle);
      return items && items[0] || null;
    } catch (_) { return null; }
  }

  root.gml_Script_s_get_destination = function (player, other) {
    var result = previous.apply(this, arguments);
    // The ten coverage players (position 12) and kicker (position 1)
    // are the defensive object during a native kickoff.
    if (!player || player.gmloffense || player.gmldead ||
        (Number(player.gmlposition) !== 12 && Number(player.gmlposition) !== 1) ||
        (player.gmltackling && player.gmltackling !== -4)) return result;

    var cont = first(root.YYASSET_REF(0x00000069));
    var ball = root.global && first(root.global.gmlmaster_ball);
    // Ball state 3 is the actual instant the foot strikes the ball.
    // State 5 is the caught return: existing pursuit AI handles that.
    if (!cont || !ball || Number(cont.gmlstate) !== 2 ||
        Number(cont.gmldown) !== 99 || Number(cont.gmlkicking) !== 3 ||
        Number(ball.gmlstate) !== 3 || ball.gmlis_dead) return result;

    var bounce = first(root.YYASSET_REF(0x00000070));
    var facing = Number(player.gmlfacing) === -1 ? -1 : 1;
    var targetX = bounce ? Number(bounce.gmlbounce_x) : NaN;
    if (!Number.isFinite(targetX) ||
        (targetX - Number(player.x)) * facing < 20)
      targetX = Number(player.x) + facing * 400;

    // Keep coverage lanes spread across the field in flight, while
    // letting the kicker angle toward the projected landing point.
    var targetY = Number(player.gmlposition) === 1 && bounce ?
      Number(bounce.gmlbounce_y) : Number(player.y);
    if (!Number.isFinite(targetY)) targetY = 300;
    player.gmljdir = root.point_direction(player.x, player.y, targetX, targetY);
    player.gmljforce = Math.max(Number(player.gmljforce) || 0, 1.1);
    return result;
  };
  if (root.RBC27 && root.RBC27.layer) root.RBC27.layer('s_get_destination', 'gameplay/kickoff-flight-coverage', previous);

  // GameMaker can call this function by its cached numeric script index.
  var scripts = root.JSON_game && root.JSON_game.Scripts;
  if (Array.isArray(scripts))
    scripts[1846] = root.gml_Script_s_get_destination;
  root.__rbc27KickoffFlightCoverageFix = true;
  root.RBC27KickoffFlightCoverageFix = {version: '1.0'};
})(typeof window !== 'undefined' ? window : null);
