/*
 * RBC27 real roster face scans. Owns: s_face_from_set (player portraits).
 * Uses the native uniform recolour shader, including green and pink masks.
 * Online: both, visual only. Public, no debug toggle; editor atlases untouched.
 */
(function(root){
  'use strict';
  if(!root||!root.RBC27||root.RBC27FaceScans)return;
  var paths=Object.create(null),sprites=Object.create(null);
  var dbPath='html5game/v2/facescans.csv',artPath='html5game/Facescans/';
  function rosterId(uid,name){
    var n=Number(uid),s=String(name||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    return Number.isInteger(n)&&n>=32&&s?String(n)+':'+s:'';
  }
  function originalUid(id){
    var match=/^(\d+)-\d+-\d+-\d+$/.exec(String(id||''));
    return match?Number(match[1]):0;
  }
  function validId(id){return typeof id==='string'&&/^\d+:[a-z0-9]+$/.test(id);}
  function playerId(p){
    if(!p)return '';
    if(validId(p.rb_facescan_id))return p.rb_facescan_id;
    // Existing saves predate the stable roster ID. Only authored players
    // can use this migration; generated players with identical names cannot.
    if(!p.rb_community_roster)return '';
    return rosterId(originalUid(p.id),p.name);
  }
  function read(map,key){return root.ds_map_exists(map,key)?root.ds_map_find_value(map,key):undefined;}
  function nativeId(map){
    if(map==null||map===-4||!root.ds_exists(map,1))return '';
    var id=read(map,'rb_facescan_id');
    if(validId(id))return id;
    if(!Number(read(map,'rb_year1_real_roster')))return '';
    var uid=originalUid(read(map,'rb_dynasty_id'))||Number(read(map,'rb_community_exhibition_uid'))||Number(read(map,'teamid'));
    return rosterId(uid,String(read(map,'fname')||'')+' '+String(read(map,'lname')||''));
  }
  function loadCsv(text){
    var lines=String(text||'').replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    if(lines.shift()!=='Player ID,Image')throw Error('Invalid facescan CSV header');
    var next=Object.create(null);
    lines.forEach(function(line){
      if(!line)return;
      var row=line.split(','),id=row[0],image=row[1];
      if(row.length!==2||!validId(id)||!/^[a-zA-Z0-9 _-]+\/[a-zA-Z0-9 _-]+\.png$/.test(image)||next[id])
        throw Error('Invalid or duplicate facescan: '+line);
      next[id]=image;
    });
    paths=next;
    return Object.keys(paths).length;
  }
  function assetUrl(path){
    return new URL(path.split('/').map(encodeURIComponent).join('/'),root.document.baseURI).href;
  }
  function spriteFor(id,base){
    var image=paths[id];
    if(!image)return base;
    // Lazy load only the scans displayed; the engine handles GPU texture
    // creation and the existing shader handles uniform recolouring.
    try{
      var entry=sprites[image];
      if(!entry){
        var sprite=root.sprite_add(assetUrl(artPath+image),1,false,false,
          root.sprite_get_xoffset(base),root.sprite_get_yoffset(base));
        entry=sprites[image]={sprite:sprite};
      }
      if(entry.sprite<0||!root.sprite_exists(entry.sprite)||
          root.sprite_get_width(entry.sprite)<=0||root.sprite_get_height(entry.sprite)<=0)return base;
      if(!entry.aligned){
        // Generic faces occupy a padded 32x36 cell; cropped scans retain
        // their original pixels. Center horizontally and align at the collar.
        var dx=Math.round((root.sprite_get_width(base)-root.sprite_get_width(entry.sprite))/2);
        var dy=root.sprite_get_height(base)-root.sprite_get_height(entry.sprite);
        root.sprite_set_offset(entry.sprite,root.sprite_get_xoffset(base)-dx,root.sprite_get_yoffset(base)-dy);
        entry.aligned=true;
      }
      return entry.sprite;
    }catch(_){return base;}
  }
  root.RBC27FaceScans={rosterId:rosterId,playerId:playerId,nativeId:nativeId,loadCsv:loadCsv};
  // Every native player portrait (roster cards, player profile, headshot)
  // resolves its face through this function while the native shader is active.
  // A one-frame sprite is safe: draw_sprite_ext wraps subimages modulo count.
  root.RBC27.hook('s_face_from_set','dynasty/face-scans',function(native){
    return function(inst,other,base,map){
      var generic=native.apply(this,arguments);
      try{return spriteFor(nativeId(map),generic);}catch(_){return generic;}
    };
  });
  // The league's compact AI portrait uses a reused DS map, not the full
  // roster card. Always overwrite identity, including for unmapped players.
  var leagueMap=root.rb_league_portrait_map;
  if(typeof leagueMap==='function')root.rb_league_portrait_map=function(inst,p){
    var map=leagueMap.apply(this,arguments);
    root.ds_map_set(map,'rb_facescan_id',playerId(p));
    return map;
  };
  if(typeof root.fetch==='function')root.fetch(dbPath,{cache:'default'})
    .then(function(response){if(!response.ok)throw Error('HTTP '+response.status);return response.text();})
    .then(loadCsv).catch(function(e){console.warn('[RBC27 face scans] Using generic portraits:',e);});
})(typeof window!=='undefined'?window:null);
