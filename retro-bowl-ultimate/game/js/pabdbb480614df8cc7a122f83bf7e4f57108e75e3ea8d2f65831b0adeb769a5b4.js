/* Release runner resource lifetimes and mobile rendering overhead.
 * Local and online games keep the same native playback, async events
 * and draw commands.
 */
(function (root) {
  'use strict';
  var R = root && root.RBC27, OWNER = 'platform/runner-resources';
  if (!R || !R.hook || root.__rbc27RunnerResources) return;
  root.__rbc27RunnerResources = true;

  if (root.RBC27PerfMode?.android || root.RBC27PerfMode?.appleMobile) {
    // The uniform helper splices an arguments object ~500 times per
    // frame for player colors. Submit the same fresh RGB vector directly.
    if (typeof root.shader_set_uniform_f === 'function' &&
        String(root.shader_set_uniform_f).includes('_m91(_z91, _A91)')) {
      R.hook('window.shader_set_uniform_f', OWNER, function (native) {
        return function (id, r, g, b) {
          if (arguments.length === 4 && typeof root._m91 === 'function')
            return root._m91(id, [r, g, b]);
          return native.apply(this, arguments);
        };
      });
    }

    // Each shadow update sets five properties, each of which linearly
    // searches every room layer for the same sprite. The manager exists
    // only after GameMaker_Init. Reuse the lookup strictly inside this
    // synchronous sequence and leave native sprite/sequence setters intact.
    if (typeof root.gml_Script_s_update_my_shadow === 'function' &&
        String(root.gml_Script_s_update_my_shadow).includes('layer_sprite_y(')) {
      var installed = false, updating = false, cachedRoom, cachedId, cachedSprite;
      R.hook('s_update_my_shadow', OWNER, function (native) {
        return function () {
          if (!installed && typeof root._3u?._6u === 'function') {
            installed = R.hook('_3u._6u', OWNER, function (lookup) {
              return function (room, id) {
                if (!updating) return lookup.apply(this, arguments);
                if (cachedSprite && cachedId === id && cachedRoom === room) return cachedSprite;
                cachedRoom = room;
                cachedId = id;
                cachedSprite = lookup.apply(this, arguments);
                return cachedSprite;
              };
            });
          }
          updating = true;
          try { return native.apply(this, arguments); }
          finally {
            updating = false;
            cachedRoom = cachedId = cachedSprite = null;
          }
        };
      });
    }
  }

  // _Gf queues an event for dispatch, then _mW2 indexes it by the object
  // whose load callback will complete it. Ended and stopped sounds already
  // complete synchronously. They have no such object and no _kF callback
  // to remove their entry from the two lookup arrays.
  if (typeof root._mW2 === 'function' && typeof root._sc1 === 'number') {
    R.hook('window._mW2', OWNER, function (native) {
      return function (target, event) {
        if (target === undefined && event && event._qW2 === root._sc1) return;
        return native.apply(this, arguments);
      };
    });
  }

  // The static crowd, animated stands and fan atlas use sprite_add with a
  // single PNG. Each owns a fresh Image. Native deletion frees its GPU
  // texture but keeps the decoded Image and data URL in _F4 indefinitely.
  function generatedFrame(manager, pages, id) {
    if (!manager || typeof manager._E5 !== 'function' || !Array.isArray(pages) ||
        !Number.isInteger(id) || id < 0) return;
    var sprite = manager._E5(id);
    if (!sprite || !sprite._Fg1 || typeof sprite.pName !== 'string' ||
        sprite.pName.indexOf('data:image/png;') !== 0 ||
        !Array.isArray(sprite._C4) || sprite._C4.length !== 1) return;
    var frame = sprite._C4[0];
    if (frame && frame.texture && Number.isInteger(frame.tp) && frame.tp >= 0 &&
        pages[frame.tp] === frame.texture) return frame;
  }

  if (typeof root.sprite_delete === 'function') {
    R.hook('window.sprite_delete', OWNER, function (native) {
      return function (id) {
        var manager = root._D5, pages = root._F4;
        var frame = generatedFrame(manager, pages, id);
        var result = native.apply(this, arguments);
        if (!frame || manager._E5(id) != null) return result;
        var index = frame.tp, image = frame.texture;
        // Give the existing helmet and logo owners first chance to perform
        // and count their own cleanup. Never renumber page or sprite IDs,
        // cancel an in-flight load, or clear a reused or shared page.
        Promise.resolve().then(function () {
          if (pages !== root._F4 || pages[index] !== image || manager !== root._D5 ||
              manager._E5(id) != null || !Array.isArray(manager.Sprites)) return;
          var shared = manager.Sprites.some(function (sprite) {
            return sprite && Array.isArray(sprite._C4) && sprite._C4.some(function (other) {
              return other && (other.tp === index || other.texture === image);
            });
          });
          if (!shared) pages[index] = null;
        });
        return result;
      };
    });
  }
})(typeof window !== 'undefined' ? window : null);
