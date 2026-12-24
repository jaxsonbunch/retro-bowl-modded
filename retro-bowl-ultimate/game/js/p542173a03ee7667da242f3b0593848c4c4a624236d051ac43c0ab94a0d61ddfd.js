/*
 * RBC27 high-school field art (offline Exhibition and Career). Owns school initials, pixel lettering and atlas decoration.
 * Uses the field switcher's shared bowl geometry, atlas upload and pack loader.
 * Reads the shared high-school field replacement CSV by stable team UID.
 */
(function(root){
  'use strict';
  if(!root || root.RBC27HighSchoolFields)return;
  var LOGO_FONT='RBC27BaseballClub', ENDZONE_FONT='RBC27Colleges';
  var LOGO_STYLE=Object.freeze({family:LOGO_FONT,pixel:2,ss:4,threshold:112});
  var ENDZONE_STYLE=Object.freeze({family:ENDZONE_FONT,pixel:1,ss:6,threshold:88});
  var fontPromises=Object.create(null);
  var replacementPromise=null;
  // The first two CSV columns are machine keys (UID and relative atlas or standalone tile path).
  // Remaining columns are descriptive metadata only; keep paths comma-free.
  function parseReplacements(text){
    var lines=String(text||'').replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    var header=lines.shift().split(',');
    if(header[0].trim()!=='uid'||(header[1]||'').trim()!=='file')throw new Error('Invalid high-school fields CSV header');
    var map=new Map();
    lines.forEach(function(line){
      var row=line.split(','),uid=(row[0]||'').trim(),file=(row[1]||'').trim();
      if(/^\d+$/.test(uid)&&(/^highschool\/[a-z]{2}\/[^/\\,]+\.(?:png|webp|jpg|jpeg)$/i.test(file)||/^tiles\/(?:High School\/[A-Z]{2}\/)?[A-Za-z0-9][A-Za-z0-9 _().-]*\.png$/i.test(file))&&!map.has(uid))map.set(uid,file);
    });
    return map;
  }
  function replacement(team){
    if(!team)return Promise.resolve(null);
    if(!replacementPromise){
      replacementPromise=Promise.resolve().then(function(){
        return root.fetch('html5game/v2/highschools/fields.csv');
      }).then(function(response){
        if(!response.ok)throw new Error('High-school fields CSV unavailable');
        return response.text();
      }).then(parseReplacements).catch(function(error){
        replacementPromise=null;
        console.warn('[Field] High-school replacements unavailable; using generated fields',error);
        return new Map();
      });
    }
    return replacementPromise.then(function(map){return map.get(String(team.uid))||null;});
  }
  function loadFace(name,path){
    if(!fontPromises[name]){
      fontPromises[name]=Promise.resolve().then(function(){
        var face=new root.FontFace(name,'url("'+path+'")');
        return face.load().then(function(loaded){root.document.fonts.add(loaded);return loaded;});
      }).catch(function(e){delete fontPromises[name];throw e;});
    }
    return fontPromises[name];
  }
  function ready(){
    return Promise.all([
      loadFace(LOGO_FONT,'html5game/BaseballClubSolid-E4X69.ttf'),
      loadFace(ENDZONE_FONT,'html5game/colleges.ttf')
    ]);
  }
  function clean(s){return String(s||'').trim().replace(/\s+/g,' ');}
  function initials(name){
    var words=clean(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'')
      .replace(/\b(?:high[\s-]+school|senior[\s-]+high|junior[\s-]+high|high[\s-]+sch(?:ool)?|h\.?\s*s\.?(?=\s|$))\b/gi,' ')
      .replace(/['’]/g,'').match(/[A-Za-z0-9]+/g)||[];
    var skip=new Set(['HIGH','SCHOOL','HS','THE','OF','AND','CAMPUS']);
    var letters=words.filter(function(w){return !skip.has(w.toUpperCase());}).map(function(w){return w[0].toUpperCase();});
    return letters.join('')||'HS';
  }
  function color(s,fallback){
    var v=String(s||'').replace(/^#/,'').toUpperCase();
    return /^[0-9A-F]{6}$/.test(v)?'#'+v:fallback;
  }
  function palette(team){
    var primary=color(team.primary,'#0B3069'), secondary=color(team.secondary,'#FFFFFF');
    return {primary:primary,secondary:secondary,endzoneOutline:secondary==='#FFFFFF'?null:secondary};
  }
  function signature(team){
    return JSON.stringify([team.uid,team.name,team.mascot,team.primary,team.secondary]);
  }
  function canvas(w,h){
    var c=root.document.createElement('canvas');c.width=w;c.height=h;return c;
  }
  // Separable 5-tap Gaussian on a supersampled alpha mask; no Canvas filter
  // dependency (older mobile WebViews may not support ctx.filter).
  function blurAlpha(rgba,w,h){
    var k=[1,4,6,4,1], tmp=new Uint8Array(w*h), out=new Uint8Array(w*h);
    for(var y=0;y<h;y++)for(var x=0;x<w;x++){
      var sum=0;
      for(var i=-2;i<=2;i++)if(x+i>=0 && x+i<w)sum+=rgba[(y*w+x+i)*4+3]*k[i+2];
      tmp[y*w+x]=Math.round(sum/16);
    }
    for(var y=0;y<h;y++)for(var x=0;x<w;x++){
      var sum=0;
      for(var i=-2;i<=2;i++)if(y+i>=0 && y+i<h)sum+=tmp[(y+i)*w+x]*k[i+2];
      out[y*w+x]=Math.round(sum/16);
    }
    return out;
  }
  // Average the blurred coverage in each mosaic cell, then threshold to
  // opaque/transparent. The result has no antialiased edge pixels.
  function mosaicMask(alpha,w,h,cell,threshold){
    var cols=Math.floor(w/cell),rows=Math.floor(h/cell),mask=new Uint8Array(cols*rows);
    for(var y=0;y<rows;y++)for(var x=0;x<cols;x++){
      var sum=0;
      for(var j=0;j<cell;j++)for(var i=0;i<cell;i++)sum+=alpha[(y*cell+j)*w+x*cell+i];
      mask[y*cols+x]=sum>=threshold*cell*cell?1:0;
    }
    return {mask:mask,cols:cols,rows:rows};
  }
  function rgb(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];}
  function inkMask(ctx,grid,pixel,fill,outline){
    var w=grid.cols*pixel,h=grid.rows*pixel,im=ctx.createImageData(w,h),data=im.data;
    var a=rgb(fill),b=outline?rgb(outline):null;
    for(var y=0;y<grid.rows;y++)for(var x=0;x<grid.cols;x++){
      var ink=grid.mask[y*grid.cols+x]?a:null;
      if(!ink && b){
        for(var dy=-1;dy<=1 && !ink;dy++)for(var dx=-1;dx<=1;dx++){
          var nx=x+dx,ny=y+dy;
          if(nx>=0&&nx<grid.cols&&ny>=0&&ny<grid.rows&&grid.mask[ny*grid.cols+nx]){ink=b;break;}
        }
      }
      if(!ink)continue;
      for(var j=0;j<pixel;j++)for(var i=0;i<pixel;i++){
        var p=((y*pixel+j)*w+x*pixel+i)*4;
        data[p]=ink[0];data[p+1]=ink[1];data[p+2]=ink[2];data[p+3]=255;
      }
    }
    ctx.putImageData(im,0,0);
  }
  function metrics(ctx,text){
    var m=ctx.measureText(text);
    var left=Number.isFinite(m.actualBoundingBoxLeft)?m.actualBoundingBoxLeft:0;
    var right=Number.isFinite(m.actualBoundingBoxRight)?m.actualBoundingBoxRight:m.width;
    var ascent=Number.isFinite(m.actualBoundingBoxAscent)?m.actualBoundingBoxAscent:80;
    var descent=Number.isFinite(m.actualBoundingBoxDescent)?m.actualBoundingBoxDescent:20;
    return {text:text,left:left,width:Math.max(1,left+right),ascent:ascent,height:Math.max(1,ascent+descent)};
  }
  function plan(ctx,text,w,h,wrap){
    function candidate(lines){
      var ms=lines.map(function(l){return metrics(ctx,l);});
      var gap=12, width=Math.max.apply(null,ms.map(function(m){return m.width;}));
      var height=ms.reduce(function(n,m){return n+m.height;},0)+gap*(ms.length-1);
      var scale=Math.min(w/width,h/height);
      return {lines:ms,gap:gap,height:height,scale:scale};
    }
    var best=candidate([text]);
    if(wrap){
      var words=text.split(' '),single=best;
      for(var i=1;i<words.length;i++){
        var next=candidate([words.slice(0,i).join(' '),words.slice(i).join(' ')]);
        // Prefer the traditional single line unless wrapping improves size.
        if(next.scale>single.scale*1.25 && next.scale>best.scale)best=next;
      }
    }
    return best;
  }
  function lettering(text,w,h,fill,outline,wrap,style){
    style=style||LOGO_STYLE;
    text=clean(text).toUpperCase();
    if(!text)return null;
    // Endzones use finer one-pixel cells to retain the thin collegiate strokes.
    var pixel=style.pixel, ss=style.ss, cols=Math.floor(w/pixel),rows=Math.floor(h/pixel);
    w=cols*pixel;h=rows*pixel;
    var src=canvas(w*ss,h*ss),ctx=src.getContext('2d',{willReadFrequently:true});
    ctx.font='100px "'+style.family+'"';ctx.textAlign='left';ctx.textBaseline='alphabetic';
    var p=plan(ctx,text,(w-8)*ss,(h-8)*ss,wrap),scale=p.scale;
    var top=(src.height-p.height*scale)/2;
    ctx.fillStyle='#FFFFFF';
    for(var i=0;i<p.lines.length;i++){
      var m=p.lines[i],x=(src.width-m.width*scale)/2;
      ctx.save();ctx.translate(x+m.left*scale,top+m.ascent*scale);
      ctx.scale(scale,scale);ctx.fillText(m.text,0,0);ctx.restore();
      top+=(m.height+p.gap)*scale;
    }
    var alpha=blurAlpha(ctx.getImageData(0,0,src.width,src.height).data,src.width,src.height);
    var grid=mosaicMask(alpha,src.width,src.height,pixel*ss,style.threshold);
    var dst=canvas(w,h);inkMask(dst.getContext('2d'),grid,pixel,fill,outline);
    src.width=src.height=1;
    return dst;
  }
  function rotated(ctx,rect,art,direction){
    if(!art)return;
    ctx.save();
    ctx.beginPath();ctx.rect(rect.x,rect.y,rect.w,rect.h);ctx.clip();
    ctx.translate(Math.round(rect.x+rect.w/2),Math.round(rect.y+rect.h/2));
    ctx.rotate(direction*Math.PI/2);
    ctx.drawImage(art,-art.width/2,-art.height/2);
    ctx.restore();
  }
  // Shared initials and pixel lettering, with distinct field and broadcast palettes.
  function midfieldLogo(team){
    var p=palette(team);
    return lettering(initials(team.name),92,53,p.primary,p.secondary,false);
  }
  // Menus use the exact same canvas as midfield; no second artwork style.
  var menuLogos=new Map(), menuFontReady=false, menuFontLoading=false;
  function menuLogoUrl(team){
    if(!team||!team.name)return null;
    if(!menuFontReady){
      if(!menuFontLoading){
        menuFontLoading=true;
        ready().then(function(){menuFontReady=true;},function(){menuFontLoading=false;});
      }
      return null;
    }
    var key=signature(team), hit=menuLogos.get(key);
    if(hit){menuLogos.delete(key);menuLogos.set(key,hit);return hit;}
    var url=midfieldLogo(team).toDataURL('image/png');
    menuLogos.set(key,url);
    if(menuLogos.size>180)menuLogos.delete(menuLogos.keys().next().value);
    return url;
  }
  function menuReady(){return ready().then(function(){menuFontReady=true;});}
  function scorebugLogo(team){
    var p=palette(team);
    return lettering(initials(team.name),92,53,p.secondary,null,false);
  }
  function endzoneLettering(text,w,h,fill,outline){
    return lettering(text,w,h,fill,outline,true,ENDZONE_STYLE);
  }
  function decorate(ctx,team,geometry){
    var p=palette(team),left=geometry.left,right=geometry.right;
    var school=endzoneLettering(team.name,left.h-12,Math.min(68,left.w-12),'#FFFFFF',p.endzoneOutline);
    var mascot=endzoneLettering(team.mascot,right.h-12,Math.min(68,right.w-12),'#FFFFFF',p.endzoneOutline);
    var mark=midfieldLogo(team);
    ctx.save();ctx.imageSmoothingEnabled=false;
    try{
      // The supplied bowl slot has legacy RBC markings. Copy its midfield
      // from the clean regular slot, not any unrelated atlas sprite.
      var cx=Math.round((left.x+left.w+right.x)/2);
      var cy=left.y+Math.floor(left.h/2);
      if(geometry.bowlRow!==undefined){
        var dy=geometry.bowlRow-geometry.firstRow;
        ctx.drawImage(ctx.canvas,cx-70,cy-42,140,84,cx-70,cy+dy-42,140,84);
      }
      geometry.rows.forEach(function(row){
        var offset=row-geometry.firstRow;
        var l={x:left.x,y:left.y+offset,w:left.w,h:left.h};
        var r={x:right.x,y:right.y+offset,w:right.w,h:right.h};
        // Same bowl endzone slots and orientation; only the interior is painted.
        ctx.fillStyle=p.primary;ctx.fillRect(l.x,l.y,l.w,l.h);ctx.fillRect(r.x,r.y,r.w,r.h);
        rotated(ctx,l,school,-1);rotated(ctx,r,mascot,1);
        if(mark)ctx.drawImage(mark,cx-mark.width/2,cy+offset-mark.height/2);
      });
    } finally {
      ctx.restore();
      [school,mascot,mark].forEach(function(c){if(c)c.width=c.height=1;});
    }
  }
  root.RBC27HighSchoolFields={ready:ready,replacement:replacement,parseReplacements:parseReplacements,initials:initials,palette:palette,signature:signature,
    blurAlpha:blurAlpha,mosaicMask:mosaicMask,midfieldLogo:midfieldLogo,menuLogoUrl:menuLogoUrl,menuReady:menuReady,scorebugLogo:scorebugLogo,endzoneLettering:endzoneLettering,decorate:decorate};
})(typeof window!=='undefined'?window:null);
