/* RBC27 native-asset lobby uniform preview.
 * Reuses GameMaker's college uniform sprite (spr_player_edit_co / sprite #308)
 * from its existing texture atlas and the exact colors in uniforms_default_CO.txt
 * or, for an NFL lobby, the Franchise owner's uniform database.
 * No generated player art, synthetic game field, or substitute gameplay.
 */
(() => {
  "use strict";
  const DEFAULT_UID = 114; // Air Force in the game's team lookup.
  const colors = new Map();
  const kitNames = ["HOME","AWAY",...Array.from({length:10},(_,i)=>"ALT "+(i+1))];
  const proClub=id=>id>=900000&&id<900032?window.RBC27Franchise?.club(id-900000):null;
  let loadPromise=null, atlasPromise=null;
  const channels = [
    ["helmet",[255,0,0]],
    ["mask",[158,158,158]],
    ["logo",[128,0,0]],
    ["shirt",[128,128,255]],
    ["sleeve",[128,128,128]],
    ["pants",[255,0,255]],
    ["pants",[128,0,128]],
    ["stripe",[0,0,128]],
    ["socks1",[0,255,0]],
    ["socks2",[0,128,0]],
    ["skin",[0,0,255]],
    ["cleats",[255,255,0]]
  ];
  const validColor = value => {
    const c=String(value??"").replace(/^[$#]/,"").trim();
    if(c==="0")return "#000000";
    // GameMaker data may omit leading zeros; Arizona's 2647 means #002647.
    if(/^[0-9a-f]{3}$/i.test(c))return "#"+c.split("").map(v=>v+v).join("").toUpperCase();
    return /^[0-9a-f]{1,6}$/i.test(c)?"#"+c.padStart(6,"0").toUpperCase():null;
  };
  async function load(){
    if(loadPromise)return loadPromise;
    loadPromise=(async()=>{
      for(const url of ["html5game/v2/uniforms_default_CO.txt",
                        "html5game/v2/d2/uniforms_default_CO.txt"]){
        let response;
        try{response=await fetch(url,{credentials:"same-origin",cache:"force-cache"});}
        catch(_){continue;}
        if(!response.ok)continue;
        const rows=(await response.text()).replace(/\r/g,"").split("\n");
        const headers=rows.shift()?.split("\t")||[];
        for(const row of rows){
          if(!row.trim())continue;
          const values=row.split("\t"),id=Number(values[0]);
          if(!Number.isInteger(id)||id<1)continue;
          const info={};
          for(let i=1;i<headers.length;i++)info[headers[i]]=values[i]||"";
          colors.set(id,info);
        }
      }
      return colors;
    })().catch(e=>{loadPromise=null;throw e});
    return loadPromise;
  }
  function kit(id,name){
    const club=proClub(id);
    if(club){
      // Lobby labels refer to absolute kits. Use home=true to avoid an
      // implicit side swap if the coordinator elects a different host.
      const selected=kitNames.indexOf(name);
      const colors=window.RBC27FranchiseUniforms.kit(club,selected,true);
      const palette={...colors,socks1:colors.socks,socks2:colors.socks,skin:"BB895E",cleats:"161C25"};
      return Object.fromEntries(Object.entries(palette).map(([key,hex])=>[key,validColor(hex)]));
    }
    const row=colors.get(Number(id))||colors.get(DEFAULT_UID);
    if(!row)return null;
    const key=String(name||"HOME").toLowerCase().replace(/\s+/g,"");
    const prefix=key.startsWith("alt")?key:key==="away"?"away":"home";
    const keys=["helmet","mask","logo","shirt","sleeve","pants","stripe","socks1","socks2"];
    const result={};
    for(const part of keys)result[part]=validColor(row[prefix+"_"+part]);
    // Only an alternate with all required pieces is a valid real game uniform.
    if(keys.some(k=>k!=="mask"&&!result[k])) {
      if(prefix!=="home")return kit(id,"HOME");
      return null;
    }
    result.mask ||= result.helmet;
    result.skin="#BB895E";
    result.cleats="#161C25";
    return result;
  }
  function available(id){
    const club=proClub(id);
    if(club)return kitNames.slice(0,window.RBC27FranchiseUniforms.count(club));
    const row=colors.get(Number(id));
    if(!row)return ["HOME","AWAY"];
    const required=["helmet","logo","shirt","sleeve","pants","stripe","socks1","socks2"];
    const seen=new Set();
    return kitNames.filter(name=>{
      const prefix=name.toLowerCase().replace(/\s+/g,"");
      if(!required.every(piece=>validColor(row[prefix+"_"+piece])))return false;
      // Uniform files sometimes repeat an existing kit in ALT 10 as a
      // legacy fallback. Don't show empty slots or exact duplicate kits.
      const signature=required.map(piece=>validColor(row[prefix+"_"+piece])).join("|");
      if(name!=="HOME"&&name!=="AWAY"&&seen.has(signature))return false;
      seen.add(signature);
      return true;
    });
  }
  function atlasPath(path){
    if(!path)return "";
    if(/^https?:\/\//i.test(path)||path.startsWith("/"))return path;
    const normalized=path.replace(/^\.\//,"");
    return normalized.startsWith("html5game/")?"/"+normalized:
      "html5game/"+normalized;
  }
  async function atlas(){
    if(atlasPromise)return atlasPromise;
    atlasPromise=(async()=>{
      const game=window.JSON_game;
      const sprite=game?.Sprites?.[308]; // the actual native exhibition preview.
      if(!sprite||sprite.pName!=="spr_player_edit_co")throw Error("Native college preview sprite unavailable");
      const texIndex=sprite.TPEntryIndex[1]??sprite.TPEntryIndex[0];
      const region=game.TPageEntries?.[texIndex];
      const url=atlasPath(game.Textures?.[region?.tp]);
      if(!region||!url)throw Error("Native preview texture metadata missing");
      const image=new Image();
      image.decoding="async";
      image.src=url;
      if(image.decode)await image.decode();
      else await new Promise((resolve,reject)=>{
        if(image.complete&&image.naturalWidth)return resolve();
        image.onload=resolve;image.onerror=reject;
      });
      const base=document.createElement("canvas");
      base.width=sprite.width;base.height=sprite.height;
      const ctx=base.getContext("2d",{willReadFrequently:true});
      if(!ctx)throw Error("Canvas 2D unavailable");
      ctx.imageSmoothingEnabled=false;
      ctx.drawImage(image,region.x,region.y,region.CropWidth||region.w,
        region.CropHeight||region.h,region.XOffset||0,region.YOffset||0,
        region.CropWidth||region.w,region.CropHeight||region.h);
      return ctx.getImageData(0,0,base.width,base.height);
    })().catch(e=>{atlasPromise=null;throw e});
    return atlasPromise;
  }
  function match(original){
    let best=null,bestDiff=30;
    for(const [part,palette] of channels){
      const diff=Math.abs(original[0]-palette[0])+
        Math.abs(original[1]-palette[1])+Math.abs(original[2]-palette[2]);
      if(diff<bestDiff){bestDiff=diff;best=part;}
    }
    return best;
  }
  function rgb(hex){
    if(!hex)return null;
    return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),
      parseInt(hex.slice(5,7),16)];
  }
  const drawing=new WeakMap();
  async function draw(canvas,uid,uniform){
    if(!canvas)return false;
    const request=(drawing.get(canvas)||0)+1;
    drawing.set(canvas,request);
    if(!proClub(uid))await load();
    if(!canvas.isConnected || drawing.get(canvas)!==request)return false;
    const palette=kit(uid,uniform);
    if(!palette)return false;
    let original;
    try{original=await atlas();}
    catch(e){console.warn("[RBC27 H2H kit] native sprite unavailable:",e.message);return false;}
    if(!canvas.isConnected || drawing.get(canvas)!==request)return false;
    canvas.width=original.width;canvas.height=original.height;
    const ctx=canvas.getContext("2d");
    if(!ctx)return false;
    const out=new ImageData(new Uint8ClampedArray(original.data),original.width,original.height);
    const replacements=Object.fromEntries(Object.entries(palette).map(([part,hex])=>[part,rgb(hex)]));
    for(let i=0;i<out.data.length;i+=4){
      if(out.data[i+3]===0)continue;
      const channel=match([out.data[i],out.data[i+1],out.data[i+2]]);
      const color=replacements[channel];
      if(color)out.data.set(color,i);
    }
    ctx.putImageData(out,0,0);
    canvas.style.visibility="visible";
    return true;
  }
  window.RBC27H2HKit={load,draw,available,defaultUid:DEFAULT_UID};
})();
