/*
 * Both teams' logos on the exhibition setup screen, drawn by the game's own
 * renderer in the empty corners under the Roster buttons.
 */
(function (root) {
  'use strict';
  const name = 'gml_Object_obj_rm_exhibition_Draw_64', native = root?.[name];
  if (typeof native !== 'function' || !root.JSON_game) return;

  function logo(inst, team, centre) {
    const uid = team != null && team !== -4 ? Number(root.ds_map_find_value(team, 'uid')) : 0;
    // {sprite, width, height}, or null while it is still loading.
    const art = uid > 0 ? root.RBC27TeamCards?.logoForUid(uid) : null;
    if (!art) return;
    const {sprite, width: w, height: h} = art;
    const gw = root.display_get_gui_width(), gh = root.display_get_gui_height();
    const scale = Math.min(gw * .09 / w, gh * .15 / h);
    root.draw_sprite_ext(inst, sprite, 0, gw * centre - w * scale / 2, gh * .765 - h * scale / 2,
      scale, scale, 0, 16777215, 1);
  }

  const wrapped = function (inst, other) {
    const result = native.apply(this, arguments);
    try {
      logo(inst, inst.gmlteam0, .067);
      logo(inst, inst.gmlteam1, .933);
    } catch (error) { console.warn('exhibition logos', error); }
    return result;
  };
  root[name] = wrapped;
  (root.JSON_game.GMObjects || []).forEach(object => {
    if (object?.pName === 'obj_rm_exhibition' && object.DrawGUI === native) object.DrawGUI = wrapped;
  });
})(typeof window !== 'undefined' ? window : null);
