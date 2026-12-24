/* RBC27: remove the Poki "watch an ad to double credits" offer.
 *
 * The export was built for Poki. At boot the game sets global.poki = true
 * whenever it runs in a browser, which is always true here. After every
 * match obj_postmatch's Create event then leaves the "Poki_Layer" visible.
 * That layer holds one button (instance 100489 in rm_post_match) whose
 * click opens the "Watch an ad?" prompt (poki_btn_click_CoinBoost). "Yes"
 * calls PokiSDK.rewardedBreak, which index.html stubs to resolve(false), so
 * _poki_rewarded_ad never pays out. The button is a dead end.
 *
 * global.poki itself is left alone because other Poki paths (scaling,
 * pause/resume hooks) branch on it. Instead:
 *  1. after obj_postmatch's Create runs, hide Poki_Layer (the native code
 *     does the same when global.poki is false) and destroy the button, so
 *     neither touch, mouse nor gamepad UI navigation can reach it;
 *  2. the prompt and its "Yes" handler become no-ops, in case anything
 *     else ever calls them.
 * The button sits on its own layer, so nothing else on the screen moves.
 */
(function (root) {
  'use strict';
  if (!root || root.__rbc27NoRewardAds) return;
  root.__rbc27NoRewardAds = true;

  var AD_BUTTON = 100489;

  function hideAdButton(self) {
    try {
      var layer = root.layer_get_id('Poki_Layer');
      if (layer !== -1) root.layer_set_visible(layer, false);
    } catch (e) {}
    try {
      // Runtime form: instance_destroy(self, target) destroys target.
      if (root.instance_exists(AD_BUTTON)) root.instance_destroy(self, AD_BUTTON);
    } catch (e) {}
  }

  // Swap a native function both on window and in the runtime's cached
  // tables (event handlers in GMObjects, script_execute ids in Scripts).
  function swap(name, replacement) {
    var original = root[name];
    if (typeof original !== 'function') return false;
    root[name] = replacement;
    var game = root.JSON_game;
    if (game && Array.isArray(game.Scripts))
      for (var i = 0; i < game.Scripts.length; i++)
        if (game.Scripts[i] === original) game.Scripts[i] = replacement;
    if (game && Array.isArray(game.GMObjects))
      game.GMObjects.forEach(function (o) {
        if (!o) return;
        for (var k in o)
          if (Object.prototype.hasOwnProperty.call(o, k) && o[k] === original)
            o[k] = replacement;
      });
    return true;
  }

  var originalCreate = root.gml_Object_obj_postmatch_Create_0;
  if (typeof originalCreate === 'function') {
    swap('gml_Object_obj_postmatch_Create_0', function (inst) {
      var result = originalCreate.apply(this, arguments);
      hideAdButton(inst);
      return result;
    });
  }

  swap('gml_Script_poki_btn_click_CoinBoost', function () {});
  swap('gml_Script_poki_CoinBoost_Yes', function (inst, other) {
    if (typeof root.gml_Script_poki_CoinBoost_No === 'function')
      root.gml_Script_poki_CoinBoost_No(inst, other);
  });
})(typeof window !== 'undefined' ? window : this);
