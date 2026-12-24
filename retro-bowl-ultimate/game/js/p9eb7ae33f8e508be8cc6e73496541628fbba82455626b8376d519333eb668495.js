/* The player editor crops existing GameMaker atlas frames. No images are
 * generated or stored. The athlete save contains only indexes and item IDs. */
(function(root){
  'use strict';
  var B=root?.RBC27CareerBuilder, G=root?.RBC27CareerGear, H=root?.RBC27Journey;
  var C=root?.RBC27Career, R=root?.RBC27, UI=root?.RBC27UI;
  var outfits=['HOME','AWAY','RIVALRY','COLD WEATHER','BOWL','SPECIAL'];
  var appearances=[
    ['skin','SKIN',['DARK','MEDIUM','LIGHT']],
    ['face','HEAD',8],['set','STYLE',['CLASSIC','COLLEGE','ALTERNATE']],
    ['cut','HAIRSTYLE',9],['eyes','EYES + BROWS',9],['beard','JAW + MOUTH',9],
    ['hair','HAIR COLOR',['NATURAL','DARK','BROWN','COPPER']],
    ['eyeBlack','EYE BLACK',['OFF','ON']],
    ['guard','MOUTHGUARD',['OFF','WHITE','GOLD','RED']]
  ];
  var gloveColors=['NONE','WHITE','BLACK','GOLD','RED'];
  var extras=[
    ['left','LEFT SLEEVE'],['right','RIGHT SLEEVE'],['gloves','GLOVES',gloveColors],['band','WRISTBANDS'],
    ['play','PLAY CARD'],['warmer','HAND WARMER'],['towel','TOWEL'],['collar','NECK ROLL'],
    ['vest','UNDERSHIRT'],['socks','LEG SLEEVES'],['brace','KNEE BRACE'],['fit','JERSEY FIT',['STANDARD','TUCKED','LONG']]
  ];
  function cycle(value,n){return ((Math.floor(Number(value)||0)%n)+n)%n;}
  function defaults(s,p){
    var b=B.build(s);
    if(!b.look) {
      function get(k){return p!=null?C.get(p,k):null;}
      b.look={skin:s.skin??get('skin')??1,face:s.faceX??get('face_x')??0,
        row:s.faceY??get('face_y')??0,set:get('face_set')??0};
    }
    var a=b.look;
    if(a.eyes==null||(!a.eyes&&a.brows))a.eyes=a.brows||0;
    delete a.brows;
    a.skin=cycle(a.skin,3);a.face=cycle(a.face,8);a.set=cycle(a.set,3);
    a.row=cycle(a.row,[9,1,3][a.skin]);
    appearances.concat(extras).forEach(function(row){
      var options=row[2]||5;
      if(a[row[0]]!=null)a[row[0]]=cycle(a[row[0]],options.length||options);
    });
    s.skin=a.skin;s.faceX=a.face;s.faceY=a.row;
    return a;
  }
  function profile(s,index,write){
    if(!Number.isInteger(index)||index<0||index>=outfits.length)return false;
    var b=B.build(s),profiles=b.profiles||(b.profiles={}),g=G.wardrobe(s);
    if(write) {
      var colors={},a=defaults(s);
      extras.forEach(function(row){colors[row[0]]=a[row[0]]||0;});
      profiles[index]={equipped:g.equipped,colors:colors};return true;
    }
    var data=profiles[index];if(!data)return false;
    s.gear=G.wardrobe({gear:{owned:g.owned,equipped:data.equipped}});
    Object.assign(defaults(s),data.colors);return true;
  }
  function faceName(a){
    var row=a.skin===0?[1,2,3,4,5,6,6,7,8][a.row]:a.row+1;
    return 'spr_'+['dark','mix','light'][a.skin]+'_00'+row+['','_co','_co_s'][a.set];
  }
  // Brows move with the eyes across each eight-frame atlas family. Copy
  // the whole expression at once. The alternate light row has a lower eye
  // line (13). In every other row the lips may start at that same pixel.
  function strips(a,fn){
    var jaw=faceName(a)==='spr_light_003_co_s'?14:13;
    if(a.cut)fn(a.cut-1,7,0,19,8);
    if(a.eyes||a.brows)fn((a.eyes||a.brows)-1,12,8,9,jaw-8);
    if(a.beard)fn(a.beard-1,12,jaw,9,19-jaw);
  }
  // GameMaker omits default sprite dimensions, notably the 16px width
  // of spr_run and spr_spike. Prefer the frame's original size, not its crop.
  function dimensions(sp,e){
    return [Math.max(e.ow||sp.width||0,(e.XOffset||0)+e.w),
      Math.max(e.oh||sp.height||0,(e.YOffset||0)+e.h)];
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={faceName:faceName,strips:strips,cycle:cycle,dimensions:dimensions,armBand:armBand,gearRegions:gearRegions};
  if(!B||!G||!H||!C||!R||!UI)return;
  var pages={},serial=0;
  function sprite(name){return root.JSON_game?.Sprites?.find(function(v){return v?.pName===name;});}
  function frame(sp,i){
    var e=root.JSON_game?.TPageEntries?.[sp?.TPEntryIndex?.[i]];
    return e?.w>0&&e.h>0?e:null;
  }
  function page(e,redraw) {
    if(!e)return;
    if(e.texture?.naturalWidth)return e.texture;
    var file=root.JSON_game.Textures?.[e.tp];
    if(!file)return;
    if(!pages[file]){
      var hit=root.performance?.getEntriesByType('resource').find(function(r){return r.name.split('?')[0].endsWith('/'+file);});
      var img=new Image();
      img.src=hit?.name||new URL('html5game/'+file,document.baseURI).href;
      pages[file]=img;
    }
    var tex=pages[file];
    if(!tex.complete&&redraw)tex.addEventListener('load',redraw,{once:true});
    return tex.naturalWidth?tex:null;
  }
  function drawFrame(ctx,e,redraw){
    var image=page(e,redraw);
    if(image)ctx.drawImage(image,e.x,e.y,e.w,e.h,e.XOffset||0,e.YOffset||0,e.w,e.h);
  }
  // The blue channel marks exposed skin both above and below the collar.
  // Locate the arm rows between shoulder trim and pants for each frame.
  function armBand(pixels,w,h){
    var shoulder=-1,pants=-1,top=h,end=0;
    for(var i=0;i<pixels.length;i+=4){
      if(!pixels[i+3])continue;
      var y=Math.floor(i/(4*w)),r=pixels[i],g=pixels[i+1],b=pixels[i+2];
      if(shoulder<0&&r===128&&g===128&&b===128)shoulder=y;
      if(pants<0&&r===255&&g===0&&b===255)pants=y;
      if(shoulder>=0&&y>shoulder&&y<=shoulder+5&&(pants<0||y<=pants+1)&&r===0&&g===0&&b===255){
        top=Math.min(top,y);end=y+1;
      }
    }
    return top<end&&pants>shoulder?{top:top,end:end,width:w}:null;
  }
  // Blue is shared by the face, hands, arms and legs. Split the original
  // frame into small clips that the preview and the field shader can share.
  function gearRegions(pixels,w,h){
    const parts={mask:[],sleeves:[],gloves:[]},arms=armBand(pixels,w,h);
    function blue(x,y){
      const i=(y*w+x)*4;
      return pixels[i+3]&&pixels[i]===0&&pixels[i+1]===0&&pixels[i+2]===255;
    }
    // There are two eye pixels above the gray mask joint and one in
    // front of it. Never include the cheek below the joint or the bars.
    for(let y=1;y<h&&!parts.mask.length;y++)for(let x=0;x<w-1;x++){
      const i=(y*w+x)*4;
      if(pixels[i+3]&&pixels[i]===158&&pixels[i+1]===158&&pixels[i+2]===158&&
          blue(x,y-1)&&blue(x+1,y-1)&&blue(x+1,y)){
        parts.mask.push([x,y-1,2,1],[x+1,y,1,1]);
        break;
      }
    }
    if(!arms)return parts;
    // Read each arm from its fingertips up. A full-size hand is two
    // pixels wide and two rows high. Short poses retain an upper arm.
    let previous=[];
    for(let y=arms.end-1;y>=arms.top;y--){
      const row=[];
      for(let x=0;x<w;){
        if(!blue(x,y)){x++;continue;}
        let right=x+1;
        while(right<w&&blue(right,y))right++;
        const below=previous.find(a=>a.left<right&&a.right>x);
        const hand=below?below.hand:Math.max(x,right-2);
        const age=below?below.age+1:0;
        row.push({left:x,right,hand,age});
        for(let u=x;u<right;u++){
          const glove=age<2&&y>arms.top&&u>=hand&&u<hand+2;
          const clips=glove?parts.gloves:parts.sleeves;
          const last=clips.at(-1);
          if(last&&last[1]===y&&last[0]+last[2]===u)last[2]++;
          else clips.push([u,y,1,1]);
        }
        x=right;
      }
      previous=row;
    }
    return parts;
  }
  var gearCache=new WeakMap();
  function spriteRegions(id,index){
    var sp=root.JSON_game?.Sprites?.[Number(id)&0xffffff];
    var e=frame(sp,cycle(index,sp?.TPEntryIndex?.length||1));
    if(!e)return null;
    if(gearCache.has(e))return gearCache.get(e);
    var size=dimensions(sp,e);
    if(!size.every(v=>v>0&&v<=64)||!page(e,null))return null;
    var canvas=document.createElement('canvas');
    canvas.width=size[0];canvas.height=size[1];
    var ctx=canvas.getContext('2d');
    if(!ctx)return null;
    drawFrame(ctx,e,null);
    var parts=gearRegions(ctx.getImageData(0,0,...size).data,...size);
    gearCache.set(e,parts);
    return parts;
  }
  var palette=G.palette;
  // Read the same home row as the native profile, without spawning a
  // GameMaker uniform instance or changing the next matchup's selection.
  var collegeKits=new Map();
  function homeRow(row){
    if(!row)return {};
    var kit={};
    row.keys.forEach(function(key,i){
      if(key.startsWith('home_'))kit[key.slice(5)]=row.values[i];
    });
    return kit;
  }
  function collegeHome(m,uid){
    if(!m||!(uid>=32)||!root.rb_uni_find_team||!root.gml_Script_s_uniforms_default_file)return {};
    var file=root.gml_Script_s_uniforms_default_file(m,m);
    if(!root.global?.gmlbrowser&&!root.global?.gmlexhibition&&m.gmlmap_options!=null){
      var slot=C.get(m.gmlmap_options,'saveslot');
      var custom='uniforms_custom_'+slot+'.txt';
      if(slot!=null&&root.file_exists?.(custom)){
        var row=root.rb_uni_find_team(m,m,custom,uid);
        if(row)return homeRow(row);
      }
    }
    // Only packaged data is immutable. Read a saved custom kit afresh.
    var key=file+':'+uid;
    if(!collegeKits.has(key)){
      var found=root.rb_uni_find_team(m,m,file,uid);
      if(found)collegeKits.set(key,homeRow(found));
    }
    return collegeKits.get(key)||{};
  }
  function colours(x){
    var team=x.m?.gmlmyteam, valid=!x.setup&&!x.pro&&team!=null&&C.exists(team);
    var p=x.teamColors||{},kit={};
    if(!x.teamColors&&x.pro){
      p=x.pro.club>=0&&root.RBC27Franchise?.club?.(x.pro.club)||{};
      if(p.code)kit=root.RBC27FranchiseUniforms?.kit(p,0,true)||{};
    }else if(!x.teamColors&&x.setup){
      p=x.s.school||{};
      if(p.name)kit=homeRow(root.RBC27HighSchools?.uniform?.(p));
    }else if(!x.teamColors)kit=collegeHome(x.m,x.m?.gmlmyteam_id??x.s.school);
    function read(value,fallback){
      // The native data may store leading zeroes implicitly.
      var hex=String(value??'').trim().replace(/^[$#]/,'');
      return /^[0-9a-f]{1,6}$/i.test(hex)?hex.padStart(6,'0').match(/../g).map(function(c){return parseInt(c,16);}):fallback;
    }
    var shirt=read(kit.shirt||p.primary||(valid&&C.get(team,'colshirt')),[76,96,158]);
    var trim=read(kit.helmet||p.helmet||p.secondary||(valid&&C.get(team,'colhelmet')),[241,185,50]);
    var pants=read(kit.pants||p.pants||(valid&&C.get(team,'colpants')),[221,224,235]);
    return {shirt:shirt,trim:trim,pants:pants,mask:read(kit.mask,trim),logo:read(kit.logo,shirt),
      sleeve:read(kit.sleeve,shirt),stripe:read(kit.stripe,shirt),
      socks1:read(kit.socks1||kit.socks,shirt),socks2:read(kit.socks2||kit.socks,pants)};
  }
  // These are throwaway copies. A teammate card must never initialize a
  // career, change face fields on a map, or equip a preview in the save.
  function copy(x){
    var s=x.s||{},source=s.journey?.build, a=source?.look;
    return {...s,journey:{build:{...source,look:a&&{...a}}}};
  }
  function render(x,pose,canvas){
    if(!canvas?.isConnected)return;
    var closeup=pose==='head';
    if(closeup)pose=null;
    var s=copy(x),a=defaults(s,x.p),sp=sprite(pose||faceName(a));
    var entry=frame(sp,pose?sp?.TPEntryIndex?.length-1:a.face);
    if(!entry)return;
    var size=dimensions(sp,entry);
    if(!size.every(function(n){return n>0&&n<=128;}))return;
    var source=document.createElement('canvas');
    source.width=size[0];source.height=size[1];
    var c=source.getContext('2d'),redraw=function(){render(x,closeup?'head':pose,canvas);};
    if(!c)return;
    drawFrame(c,entry,redraw);
    if(!pose)strips(a,function(i,left,top,w,h){
      c.save();c.beginPath();c.rect(left,top,w,h);c.clip();
      if(!top)c.clearRect(left,top,w,h);
      drawFrame(c,frame(sp,i),redraw);c.restore();
    });
    var worn=G.wardrobe(s).equipped,colors=colours(x);
    function rgb(k,fallback){
      var item=G.items[worn[k]];
      return item?item.rgb.map(function(v){return Math.round(255*v);}):fallback;
    }
    var shirt=colors.shirt,pants=colors.pants,trim=colors.trim,sleeve=rgb('sleeves',null);
    var kit={
      '255,0,0':trim,'128,0,0':colors.logo,'158,158,158':colors.mask,'128,128,255':shirt,
      '128,128,128':colors.sleeve,'255,0,255':pants,'128,0,128':pants,'0,0,128':colors.stripe,
      '0,255,0':rgb('socks',colors.socks1),'0,128,0':rgb('socks',colors.socks2),'0,127,0':rgb('socks',colors.socks2),
      '0,0,255':[[93,51,36],[217,160,102],[238,195,154]][a.skin],'255,255,0':rgb('cleats',[35,35,40])};
    var image=c.getImageData(0,0,source.width,source.height),pixels=image.data;
    var eyeLine=0;
    var gear=pose&&gearRegions(pixels,source.width,source.height);
    // Use existing eye highlights and lip colours as anchors. Never stamp a
    // second mouth or eye onto a guessed row on tall or short heads.
    function paint(u,v,r,g,bl){
      if(pose){
        if(pose==='spr_player_edit_co'&&a.brace&&v===14&&u>6)return palette[a.brace];
        if(pose==='spr_player_edit_co'&&a.socks&&r===0&&g===128&&bl===0)return palette[a.socks];
        return kit[[r,g,bl].join(',')];
      }
      if(v<8&&a.hair&&r<90&&g<90&&bl<90)return [null,[31,28,28],[87,54,38],[139,68,32]][a.hair];
      if(v>=9&&v<=13&&Math.abs(u-16)>=2&&Math.abs(u-16)<=3&&r===g&&r===bl&&r>230)eyeLine=v;
      if(a.eyeBlack&&eyeLine&&v===eyeLine+1&&Math.abs(u-16)===2)return palette[2];
      if(a.guard&&v>=13&&v<18&&Math.abs(u-16)<=2&&r>135&&bl>90&&bl>g+10)return palette[[0,1,3,4][a.guard]];
      if(v>=18&&v<=21&&Math.abs(u-16)<4&&a.collar)return palette[a.collar];
      if(v>=23&&(u<9||u>23)){
        if(a.gloves&&v>=32)return palette[a.gloves];
        if(a.band&&v>=30&&v<32)return palette[a.band];
        if(a.play&&u<9&&v>=27&&v<30)return palette[a.play];
        if(v<30&&r>g&&g>=bl&&r>65)return palette[u<9?a.left:a.right]||sleeve;
      }
      if(a.warmer&&v>=29&&v<=31&&Math.abs(u-16)<=3)return palette[a.warmer];
      if(a.towel&&v>=31&&u===12)return palette[a.towel];
      if(a.fit===1&&v>=31&&u>10&&u<22)return pants;
      if(a.fit===2&&v<35&&v>=32&&u>10&&u<22)return shirt;
      if(r===158&&g===158&&bl===158)return colors.mask;
      if(r===255&&g===0&&bl===0)return trim;
      if(r===0&&g===255&&bl===0)return (v>=30&&a.vest)?palette[a.vest]:shirt;
      if(r===255&&g===0&&bl===255)return pants;
    }
    for(var i=0;i<pixels.length;i+=4){
      if(!pixels[i+3])continue;
      var value=paint(i/4%source.width,Math.floor(i/4/source.width),pixels[i],pixels[i+1],pixels[i+2]);
      if(value)pixels.set(value,i);
    }
    if(gear){
      const inks={mask:rgb('mask',null),sleeves:sleeve,gloves:palette[a.gloves]};
      for(const slot of Object.keys(inks)){
        if(!inks[slot])continue;
        for(const [x,y,w] of gear[slot]){
          for(let u=x;u<x+w;u++)pixels.set(inks[slot],(y*source.width+u)*4);
        }
      }
    }
    c.putImageData(image,0,0);
    var ctx=canvas.getContext('2d');
    if(!ctx)return;
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(source,Math.round((canvas.width-source.width)/2),pose?canvas.height-source.height:0);
  }
  function portrait(x,left,y,size,pose){
    var id='career-portrait-'+(++serial),side=pose?20:32;
    root.requestAnimationFrame(function(){render(x,pose,document.getElementById(id));});
    return '<canvas id="'+id+'" width="'+side+'" height="'+side+'" style="pointer-events:none;image-rendering:pixelated;'+UI.at(left,y,size,size)+'"></canvas>';
  }

  var gold='#ffda76',mint='#77e0b1',dim='#cbc4df';
  function tabs(names,x,y,w,state){
    var width=Math.floor((w+3)/names.length);
    return names.map(function(name,i){
      return H.button(name,x+i*width,y,width-3,27,function(){state.tab=i;},state.tab===i?'j-selected':'j-tab');
    }).join('');
  }
  function stage(x,pose,caption){
    var ui=H.ui;
    return ui.box(10,34,161,197)+ui.text(caption,14,39,153,19,8,gold,'center')+
      portrait(x,18,60,144,pose)+ui.box(10,205,161,26,'#403059')+
      ui.text('#'+B.profile(x.s).number+'  '+x.pos+'   '+B.grade(copy(x))+' OVR',14,206,153,23,8,'#fff','center');
  }
  function editor(x,title,names,groups){
    var ui=H.ui,entry=H.frame();
    // A draft belongs to the current navigation entry only. Back, cancel,
    // closing the menu or switching saves all discard it.
    var draft=entry.draft||(entry.draft={s:copy(x),tab:0});
    var a=defaults(draft.s,x.p),preview={...x,s:draft.s},pose,caption='PORTRAIT PREVIEW';
    if(title==='APPEARANCE')pose='head';
    else if(title==='ACCESSORIES'&&draft.tab===2){
      pose='spr_player_edit_co';caption='CARD PREVIEW';
    }
    var out=stage(preview,pose,caption);
    if(names)out+=tabs(names,180,34,290,draft);
    else out+=ui.text('ON THE FIELD',180,34,290,24,10,gold);
    groups[draft.tab].forEach(function(row,i){
      var k=row[0],opts=row[2]||['TEAM','WHITE','BLACK','GOLD','RED'],n=typeof opts==='number'?opts:opts.length;
      var pick=a[k]||0;
      var values=Array.from({length:n},function(_,i){return i;});
      if(k==='row'&&a.skin===0){
        // Native rows 5 and 6 share a sprite. Keep old saves valid but skip
        // the duplicate when cycling the eight distinct dark head families.
        values.splice(6,1);
        if(pick===6)pick=5;
      }
      if(k==='set'){
        // College and Classic often reference exactly the same texture.
        var seen=new Map();
        values=values.filter(function(set){
          var e=frame(sprite(faceName({...a,set:set})),a.face);
          if(!e)return true;
          var id=[e.tp,e.x,e.y,e.w,e.h].join(',');
          if(seen.has(id)){
            if(pick===set)pick=seen.get(id);
            return false;
          }
          seen.set(id,set);return true;
        });
      }
      if(['cut','eyes','beard'].includes(k)){
        // BASE is the selected head. Skip that same donor frame.
        values.splice(a.face+1,1);
        if(pick===a.face+1)pick=0;
      }
      n=values.length;
      function change(d){
        a[k]=values[cycle(values.indexOf(pick)+d,n)];
        if(k==='skin')a.row=0;
        if(k==='face'||k==='set'||k==='row'||k==='skin')a.eyes=a.cut=a.beard=0;
      }
      var index=values.indexOf(pick);
      var value=typeof opts==='number'?(k==='face'||k==='row'?(index+1)+' / '+n:index||'BASE'):opts[pick];
      var y=66+i*34;
      out+=ui.box(180,y,290,31)+ui.text(row[1],188,y,115,31,8,dim)+
        H.button('-',305,y,32,31,n>1?function(){change(-1);}:null)+
        ui.text(String(value),338,y,98,31,8,'#fff','center')+
        H.button('+',438,y,32,31,n>1?function(){change(1);}:null);
    });
    var tip=draft.tab===0?'Gloves also appear on the field.':'Card only. Buy field gear in the store.';
    if(title==='APPEARANCE')tip=['Changing heads resets facial features.','Eyes and brows move as a pair.','Tints visible eyes and lips only.'][draft.tab];
    out+=ui.text(tip,181,204,289,26,8,dim);
    function confirm(){
      B.build(x.s).look={...a};
      defaults(x.s,x.p);
      if(x.p!=null)B.sync(x.s,x.m,x.p);
      H.save();H.back();
    }
    return {title:title,extra:out,footer:H.button('CANCEL',225,237,107,29,H.back,'j-flat')+
      H.button('CONFIRM',337,237,133,29,confirm,'j-primary')};
  }
  H.page('appearance',function(x){
    var a=defaults(H.frame().draft?.s||copy(x),x.p);
    var rows=[9,1,3][a.skin];
    return editor(x,'APPEARANCE',['HEAD','FEATURES','DETAILS'],[
      [appearances[0],appearances[2],['row','FACE SET',rows],appearances[1]],appearances.slice(3,7),appearances.slice(7)]);
  });
  H.page('accessories',function(x){
    return editor(x,'ACCESSORIES',['ARMS','JERSEY','LEGS','LAYERS'],
      [extras.slice(0,4),extras.slice(4,8),extras.slice(9,11),[extras[8],extras[11]]]);
  });
  H.page('equipment',function(x){
    var ui=H.ui,g=G.wardrobe(x.s),count=Object.keys(g.equipped).length;
    var look=defaults(x.s,x.p),glove=look.gloves||0;
    var out=stage(x,'spr_player_edit_co','HOME UNIFORM')+ui.box(180,34,290,90)+
      ui.text('ON FIELD',188,39,118,21,9,gold)+ui.text((count+(glove?1:0))+' / 5 EQUIPPED',300,39,160,21,8,mint,'right');
    ['mask','sleeves','cleats','socks'].forEach(function(slot,i){
      var item=G.items[g.equipped[slot]];
      out+=ui.text(item?.name||(slot==='mask'?'NO VISOR':'TEAM '+slot.toUpperCase()),189+139*(i%2),62+19*Math.floor(i/2),134,19,8,item?'#fff':dim);
    });
    out+=H.button('FIELD STORE',180,129,143,31,function(){H.open('wardrobe');},'j-primary')+
      H.button('PRESETS',327,129,143,31,function(){H.open('profiles');})+
      H.button('PORTRAIT',180,165,143,31,function(){H.open('appearance');})+
      H.button('ACCESSORIES',327,165,143,31,function(){H.open('accessories');})+
      ui.box(180,201,290,30)+ui.text('GLOVES',188,201,115,30,8,dim)+
      H.button('-',305,201,32,30,function(){look.gloves=cycle(glove-1,gloveColors.length);})+
      ui.text(gloveColors[glove],338,201,98,30,8,'#fff','center')+
      H.button('+',438,201,32,30,function(){look.gloves=cycle(glove+1,gloveColors.length);});
    return {title:'LOCKER',extra:out};
  });
  H.page('wardrobe',function(x){
    var ui=H.ui,g=G.wardrobe(x.s),state=H.frame(),slots=['sleeves','mask','cleats','socks'];
    state.tab=state.tab||0;
    var slot=slots[state.tab],ids=Object.keys(G.items).filter(function(id){return G.items[id].slot===slot;});
    var id=ids.includes(state.item)?state.item:ids[0],item=G.items[id],owned=g.owned.includes(id),worn=g.equipped[slot]===id;
    function tryOn(id){
      var s=copy(x);
      s.gear={owned:g.owned.concat(id),equipped:{...g.equipped,[slot]:id}};
      return {...x,s:s};
    }
    var out=tabs(slots.map(function(k){return k==='mask'?'VISOR':k.toUpperCase();}),10,34,460,state)+
      ui.box(10,65,149,166)+portrait(tryOn(id),14,68,140,'spr_player_edit_co')+
      ui.text(worn?'EQUIPPED':'FIELD PREVIEW',14,204,140,24,8,mint,'center');
    ids.forEach(function(key,i){
      var it=G.items[key],l=166+i*102;
      out+=ui.box(l,65,100,137,id===key?'#514370':'#281e3c')+
        portrait(tryOn(key),178+i*102,65,76,'spr_player_edit_co')+
        ui.text(g.equipped[slot]===key?'EQUIPPED':g.owned.includes(key)?'OWNED':'$'+it.price,l+2,144,96,19,8,gold,'center')+
        H.button(it.name.replace(/ (SLEEVES|CLEATS|SOCKS|VISOR)$/,''),l+2,168,96,31,function(){state.item=key;},key===id?'j-selected':'j-tab');
    });
    out+=ui.text(item.name,166,205,151,26,8)+ui.text('CASH $'+Number(x.s.money||0).toLocaleString('en-US'),320,205,150,26,8,gold,'right');
    var blocked=!owned&&!(x.s.money>=item.price);
    function buy(){
      var next=G.change(x.s,id);
      if(!next)return H.toast('Not enough cash.');
      if(!owned&&root.RBC27CareerSocial?.purchase){
        if(!root.RBC27CareerSocial.purchase(x.s,item.price,item.name))return H.toast('Insufficient funds.');
        x.s.gear=next.gear;
      }else Object.assign(x.s,next);
      H.toast(item.name+(worn?' REMOVED':' EQUIPPED'));
    }
    return {title:'FIELD STORE',extra:out,footer:H.button(blocked?'NEED $'+item.price:worn?'REMOVE':owned?'EQUIP':'BUY + EQUIP $'+item.price,
      269,237,201,29,blocked?null:buy,'j-primary')};
  });
  H.page('profiles',function(x){
    var b=B.build(x.s),ui=H.ui,state=H.frame(),slot=state.slot||0,s=copy(x),saved=profile(s,slot,false);
    var out=stage({...x,s:s},'spr_player_edit_co',saved?'SAVED OUTFIT':'CURRENT OUTFIT');
    outfits.forEach(function(name,i){
      var l=181+146*(i%2),y=35+50*Math.floor(i/2);
      out+=ui.box(l,y,142,47)+H.button(name,l,y,142,28,function(){state.slot=i;},slot===i?'j-selected':'j-tab')+
        ui.text(b.profiles?.[i]?'SAVED':'EMPTY',l,y+28,142,18,8,b.profiles?.[i]?mint:dim,'center');
    });
    out+=ui.text('Stores field gear and card accessories.',181,191,289,30,8,dim);
    return {title:'UNIFORM PRESETS',extra:out,footer:H.button(saved?'REPLACE':'SAVE OUTFIT',172,237,143,29,function(){
      profile(x.s,slot,true);H.toast(outfits[slot]+' SAVED');
    })+H.button('EQUIP',320,237,150,29,saved?function(){profile(x.s,slot,false);H.toast(outfits[slot]+' EQUIPPED');}:null,'j-primary')};
  });

  function asset(name){
    var i=root.JSON_game?.Sprites?.findIndex(function(sp){return sp?.pName===name;});
    return i>=0?root.YYASSET_REF(0x01000000+i):null;
  }
  // The native card has already drawn the base head and applied team colors.
  // Overlay just the chosen facial strips, leaving the portrait atlas intact.
  R.hook('s_draw_player_image','career/look',function(native){
    return function(inst,other,x,y,map,scale){
      var result=native.apply(this,arguments);
      if(!C.fullAllowed()||!C.exists(map)||C.get(map,'rb_career')==null)return result;
      var s=C.state(),a=s?.journey?.build?.look;
      if(!a||(!a.brows&&!a.eyes&&!a.beard&&!a.cut))return result;
      var id=asset(faceName(a));if(id==null)return result;
      strips(a,function(i,left,top,w,h){
        root.draw_sprite_part_ext(inst,id,i,left,top,w,h,x+left*scale,y+top*scale,scale,scale,16777215,1);
      });
      return result;
    };
  });
  root.RBC27CareerLook={defaults:defaults,profile:profile,spriteRegions:spriteRegions,render:render,portrait:portrait};
})(typeof window!=='undefined'?window:null);
