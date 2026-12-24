/* Career gear paid with in-save NIL earnings. The on-field palette change
 * uses the player's own uniform shader and never mutates team colors. */
(function (root) {
  'use strict';

  var items = {
    'white-sleeves': {name:'WHITE SLEEVES', price:250, slot:'sleeves', rgb:[.95,.95,.95]},
    'black-sleeves': {name:'BLACK SLEEVES', price:250, slot:'sleeves', rgb:[.12,.12,.12]},
    'white-cleats': {name:'WHITE CLEATS', price:350, slot:'cleats', rgb:[.95,.95,.95]},
    'gold-cleats': {name:'GOLD CLEATS', price:600, slot:'cleats', rgb:[.93,.68,.20]},
    'red-cleats': {name:'RED CLEATS', price:350, slot:'cleats', rgb:[.86,.16,.18]},
    'ice-sleeves': {name:'ICE SLEEVES', price:450, slot:'sleeves', rgb:[.35,.76,.96]},
    'tint': {name:'SMOKE VISOR', price:400, slot:'mask', rgb:[.15,.16,.22]},
    'clear': {name:'CLEAR VISOR', price:150, slot:'mask', rgb:[.7,.9,.98]},
    'high-socks': {name:'HIGH WHITE SOCKS', price:100, slot:'socks', rgb:[.96,.96,.96]},
    'low-socks': {name:'BLACK ANKLE SOCKS', price:125, slot:'socks', rgb:[.10,.10,.10]},
  };
  // 'mask' is the saved visor slot. The team always owns the facemask.
  var uniforms={sleeves:null,cleats:'Cleats',mask:null,socks:'Socks'};
  var palette=[null,[245,245,245],[31,31,40],[238,174,50],[207,47,42]];
  var gloves=palette.map(c=>c&&c.map(v=>v/255));

  function wardrobe(state) {
    var source = state.gear || {};
    var owned = [...new Set(Array.isArray(source.owned) ?
      source.owned.filter(function (id) { return Object.hasOwn(items, id); }) : [])];
    var equipped = {};
    Object.keys(uniforms).forEach(function (slot) {
      var id = source.equipped?.[slot];
      if (owned.includes(id) && items[id].slot === slot) equipped[slot] = id;
    });
    return {owned:owned, equipped:equipped};
  }
  function change(state, id) {
    if (!Object.hasOwn(items, id)) return null;
    var gear = wardrobe(state), item = items[id], amount = Number(state.money);
    var balance = Number.isFinite(amount) ? Math.max(0,amount) : 0;
    if (gear.owned.includes(id)) {
      if (gear.equipped[item.slot] === id) delete gear.equipped[item.slot];
      else gear.equipped[item.slot] = id;
    } else {
      if (balance < item.price) return null;
      balance -= item.price;
      gear.owned.push(id);
      gear.equipped[item.slot] = id;
    }
    return {money:balance, gear:gear};
  }

  var api = {items:items, wardrobe:wardrobe, change:change, palette:palette};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root?.RBC27CareerScreen || !root.RBC27Career) return;
  var C = root.RBC27Career, S = root.RBC27CareerScreen, R = root.RBC27;
  root.RBC27CareerGear = api;

  S.tab('gear', {
    label:'GEAR', title:'NIL STORE', order:4,
    draw:function (m, ui) {
      var s = C.state(m);
      if (!s) return '';
      var gear = wardrobe(s), h = ui.frame(14, 70, 452, 150, 'ACCESSORIES');
      h += ui.text(26, 80, 'NIL BALANCE $' + s.money.toLocaleString('en-US'), 420, 'rbc-ui-gold');
      Object.entries(items).slice(0,4).forEach(function (entry, i) {
        var id = entry[0], item = entry[1], y = 99 + i * 28;
        var worn = gear.equipped[item.slot] === id, owned = gear.owned.includes(id);
        var blocked = !owned && s.money < item.price;
        var action = worn ? 'REMOVE' : owned ? 'EQUIP' : 'BUY $' + item.price;
        var rgb = item.rgb.map(function (v) { return Math.round(v * 255); }).join(',');
        h += '<span style="position:absolute;' + ui.at(28,y + 5,12,12) + ';background:rgb(' + rgb + ');border:1px solid white"></span>';
        h += ui.text(50,y + 5,item.name + (worn ? ' · EQUIPPED' : owned ? ' · OWNED' : ''),270);
        h += ui.button(322,y,128,24,action,id,blocked ? 'rbc-ui-off' : '');
      });
      return h;
    },
    act:function (id, el, m) {
      if (!C.playerSeason(m)) return;
      var before = C.state(m), next = before && change(before,id);
      if (!next || !C.save(Object.assign({},before,next),m)) return;
      try {
        if (root.gml_Script_s_savegame(m,m) === false) C.save(before,m);
      } catch (err) {
        C.save(before,m);
        C.warn('saving NIL gear',err);
      }
    }
  });

  // Only the isolated blue pixels change. The team's mask, jersey trim
  // and the player's exposed skin keep their native shader colors.
  var pending=null;
  if(root.window===root&&typeof root.draw_sprite_ext==='function'&&typeof root.draw_sprite_part_ext==='function'){
    R.hook('window.draw_sprite_ext','career/career-gear',function(native){
      return function(inst,spr,index,x,y,xs,ys,angle,color,alpha){
        if(!pending||pending.inst!==inst)return native.apply(this,arguments);
        var inks=pending.inks;
        pending=null;
        var result=native.apply(this,arguments);
        if(angle!==0||alpha!==1||root.global.gmlreplaceSkin==null)return result;
        var parts=root.RBC27CareerLook?.spriteRegions?.(spr,index);
        if(!parts)return result;
        var left=x-root.sprite_get_xoffset(spr)*xs;
        var top=y-root.sprite_get_yoffset(spr)*ys;
        try{
          for(var slot in inks){
            if(!parts[slot]?.length)continue;
            root.shader_set_uniform_f(root.global.gmlreplaceSkin,...inks[slot]);
            for(const [u,v,w,h] of parts[slot]){
              root.draw_sprite_part_ext(inst,spr,index,u,v,w,h,left+u*xs,top+v*ys,xs,ys,color,alpha);
            }
          }
        }finally{
          root.shader_set_uniform_f(root.global.gmlreplaceSkin,inst.gmlcol_skin_r,inst.gmlcol_skin_g,inst.gmlcol_skin_b);
        }
        return result;
      };
    });
  }
  R.hook('s_shader_set_uniforms','career/career-gear',function (native) {
    return function (inst) {
      var result = native.apply(this,arguments);
      pending=null;
      var match = root.RBC27CareerMatchday, c = R.controller();
      var practice = root.RBC27CareerStart?.practice?.();
      var hs=root.global?.rbCareerHS;
      if (C.onlineBusy?.() || (!practice && !hs && !C.coachPosition() && !C.active()) || !match?.mine(inst,c)) return result;
      var state=practice || (hs?.stage==='game'?hs:C.state());
      var equipped=state?.gear?.equipped;
      var glove=gloves[practice?practice.gloves:state?.journey?.build?.look?.gloves];
      if (!equipped&&!glove) return result;
      var inks=glove?{gloves:glove}:null;
      Object.keys(uniforms).forEach(function (slot) {
        var id=equipped?.[slot], item=items[id];
        if (item?.slot!==slot) return;
        if(!uniforms[slot]){
          if(!inks)inks={};
          inks[slot]=item.rgb;
          return;
        }
        root.shader_set_uniform_f(root.global['gmlreplace'+uniforms[slot]],...item.rgb);
        if(id==='high-socks')root.shader_set_uniform_f(root.global.gmlreplaceSocks_b,...item.rgb);
      });
      if(inks)pending={inst:inst,inks:inks};
      return result;
    };
  });
})(typeof window !== 'undefined' ? window : null);
