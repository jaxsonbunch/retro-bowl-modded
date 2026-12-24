/*
 * FloSports and SWAC TV.
 * scorebug.js owns live game data, logos, score rolls and display sizing.
 */
(function (root) {
  'use strict';
  const R=root.RBC27;
  if (!R || root.RBC27FCSBroadcasts) return;
  R.feature({id:'fcsScorebug',area:'ui',name:'FloSports and SWAC TV',default:true,online:'both'});
  const sizes={flosports:[928,64],swactv:[1344,64]};
  const density=2;
  function fill(c,color,x,y,w,h) {
    c.fillStyle=color;
    c.fillRect(x,y,w,h);
  }
  function gradient(c,height,stops) {
    const g=c.createLinearGradient(0,0,0,height);
    for (const [at,color] of stops) g.addColorStop(at,color);
    return g;
  }
  function inset(c,x,y,w,h) {
    c.beginPath();c.rect(x,y,w,h);c.clip();
  }

  // The nameplates and their timeout trays share the same vertical seams.
  const floTeams=[77,301];
  function floBacking(c,colors,timed) {
    for (const x of floTeams) {
      fill(c,'#161918',x-2,42,161,22);
      fill(c,'#474848',x,46,157,16);
      fill(c,'#2c2d30',x,46,157,4);
    }
    fill(c,'#272c2e',3,0,922,46);
    fill(c,'#676d70',0,4,928,38);
    fill(c,'#a6adb0',2,2,924,42);
    fill(c,gradient(c,44,[[0,'#0c1114'],[.5,'#43494b'],[.56,'#62696d'],[1,'#303638']]),5,3,918,39);
    for (const [i,x] of floTeams.entries()) {
      fill(c,colors[i],x,3,157,39);
      fill(c,gradient(c,44,[[0,'#0707109c'],[.47,'#0a080f52'],[.55,'#130e1620'],[1,'#100d1678']]),x,3,157,39);
    }
    for (const x of [76,233,300,459,528,648,704,835]) {
      if (x===648 && !timed) continue;
      fill(c,'#090d12a8',x-1,3,3,39);
      fill(c,'#ffffff19',x+2,3,1,39);
    }
    fill(c,'#ecf5fa73',6,1,916,1);
    fill(c,'#101214',5,42,918,2);
  }

  const swacTeams=[0,412];
  function swacBacking(c,colors) {
    fill(c,gradient(c,64,[[0,'#4a424b'],[.44,'#2a232b'],[1,'#151218']]),0,0,1344,64);
    for (const [i,x] of swacTeams.entries()) {
      fill(c,colors[i],x,0,411,64);
      const shade=c.createLinearGradient(x,0,x+411,0);
      shade.addColorStop(0,'#321b3b50');
      shade.addColorStop(.55,'#34224655');
      shade.addColorStop(.8,'#090811c9');
      shade.addColorStop(1,'#080711dc');
      fill(c,shade,x,0,411,64);
      fill(c,'#09081155',x+313,0,98,64);
      fill(c,'#06060e42',x+312,0,2,64);
    }
    fill(c,'#100e15',1076,8,262,49);
    fill(c,gradient(c,64,[[0,'#78747a'],[.3,'#bdb8bd'],[.93,'#ece8e9']]),1080,11,254,42);
    for (const x of [1085,1325]) for (const y of [16,31,46]) {
      fill(c,'#ffffff87',x,y+1,4,4);
      fill(c,'#716e77',x,y,4,4);
    }
    fill(c,'#ffffff20',0,0,1344,2);
    fill(c,'#07040e66',0,61,1344,3);
  }

  // Cache only the current broadcast. Never bake a clock, score or timeout into it.
  let panel=null;
  function background(game,tools) {
    const style=game.scorebug, timed=!!game.clock;
    const key=style+timed+tools.colors.join('/');
    if (panel?.key===key) return panel.canvas;
    const [w,h]=sizes[style];
    const canvas=tools.makeCanvas(w*density,h*density), c=canvas.getContext('2d');
    c.scale(density,density);
    if (style==='flosports') floBacking(c,tools.colors,timed);
    else swacBacking(c,tools.colors);
    tools.dither(canvas,density);
    panel={key,canvas};
    return canvas;
  }
  function points(state,now,drawScore,side,x,y,scale,height) {
    const {ctx:c,current:g}=state;
    const score=side?g.homeScore:g.awayScore;
    c.save();
    c.translate(x,0);c.scale(score>=100?scale*.72:scale,1);
    drawScore([-60,60],score,state.scoreRolls[side],now,
      {centerY:y,color:'#ffffff',fontSize:height*2.4,maxHeight:height,
        clipTop:3,windowHeight:2*y-6,centerInk:true});
    c.restore();
  }
  function teamName(team,rank) {
    const name=team.name.toUpperCase();
    const school=name==='ALBANY'?'UALBANY':name;
    return (rank?rank+' ':'')+school;
  }

  // Knock out the white outline before tinting the CAA lettering, preserving
  // counters in the type. Other leagues use their existing multi-color marks.
  let mark=null;
  function leagueMark(image,makeCanvas) {
    if (mark?.image===image) return mark.canvas;
    const canvas=makeCanvas(image.naturalWidth||image.width,image.naturalHeight||image.height);
    const c=canvas.getContext('2d');
    c.drawImage(image,0,0);
    const pixels=c.getImageData(0,0,canvas.width,canvas.height), data=pixels.data;
    for (let i=0;i<data.length;i+=4) {
      if (Math.min(data[i],data[i+1],data[i+2])>200) data[i+3]=0;
      else data[i]=data[i+1]=data[i+2]=248;
    }
    c.putImageData(pixels,0,0);
    mark={image,canvas};
    return canvas;
  }
  function drawFlo(state,now,tools) {
    const {ctx:c,current:g}=state;
    const {drawLogo,drawScore,label,conferenceLogo,makeCanvas}=tools;
    for (const [i,x] of floTeams.entries()) {
      const team=i?g.home:g.away;
      c.save();
      inset(c,x+1,3,154,39);
      const logo=state.logos[i];
      if (logo) drawLogo(tools.crest(logo),[x+2,x+50],4,41,0,0);
      c.restore();
      const title=g.onlineNames?team.name:teamName(team,state.ranks[i]).replace(/ STATE$/,' ST')
        .replace('MISSISSIPPI VALLEY','MS VALLEY');
      label(title,x+102,23,98,title.length>14?32:41,.89);
      points(state,now,drawScore,i,x+190,23,.88,27);
      for (let j=0;j<3;j++)
        fill(c,j<g.fcsTimeouts[i]?'#fffbc5':'#ffffff38',x+8+j*53,52,35,6);
      if (i===g.downPossession) fill(c,'#fff9bc',x+2,41,153,2);
    }
    if (g.clock) {
      label(g.clock,588,23,104,45,1.22);
      label(g.quarterText.toUpperCase(),676,23,48,31,1.16);
    } else label(g.quarterText.toUpperCase(),616,23,145,40,1.2);
    const down=g.down.replace(/(st|nd|rd|th) & /,' & ').toUpperCase();
    label(down,770,23,118,31,1.4);
    if (conferenceLogo) {
      c.save();
      inset(c,838,3,83,39);
      const mark=g.fcsConference==='CAA'?leagueMark(conferenceLogo,makeCanvas):conferenceLogo;
      drawLogo(tools.crest(mark),[842,916],6,39,0,0);
      c.restore();
    } else label(g.fcsConference || 'FCS',880,23,76,35,1.1);
  }

  function drawSWAC(state,now,tools) {
    const {ctx:c,current:g}=state;
    const {drawLogo,drawScore,label,font}=tools;
    function nameLine(text,end,y) {
      c.font=font(33,'RBCPixelPurl');
      const width=Math.min(189,c.measureText(text).width*.96);
      label(text,end-width/2,y,width,33,.96);
    }
    for (const [i,x] of swacTeams.entries()) {
      const team=i?g.home:g.away;
      c.save();
      inset(c,x,0,312,64);
      const title=g.onlineNames?team.name:teamName(team,state.ranks[i]).replace(/^((?:\d+ )?MISSISSIPPI VALLEY) STATE$/,'$1');
      nameLine(title,x+202,team.teamtext?17:32);
      if (team.teamtext) nameLine(team.teamtext.toUpperCase(),x+202,44);
      const logo=state.logos[i];
      if (logo) drawLogo(tools.crest(logo),[x+207,x+284],0,64,0,0);
      // Three stepped diagonal timeout slashes beside the score.
      for (let j=0;j<3;j++) for(let k=0;k<6;k++)
        fill(c,j<g.fcsTimeouts[i]?'#fff':'#ffffff40',x+289+k*2,17+j*16-k*2,5,5);
      c.restore();
      points(state,now,drawScore,i,x+362,33,1.13,38);
      if (i===g.downPossession) fill(c,'#fff5ad',x+314,60,95,2);
    }
    if (g.clock) {
      fill(c,'#070511ba',830,8,80,48);
      label(g.quarterText.toUpperCase(),870,33,68,34,1.2,'#ffdf7b');
      label(g.clock,992,33,145,55,1.32);
    } else label(g.quarterText.toUpperCase(),950,33,207,50,1.3,'#ffdf7b');
    label(g.down.toUpperCase(),1207,33,224,39,1.35,'#090811');
  }
  function draw(state,now,tools) {
    const {ctx:c,current:g}=state;
    const [w,h]=sizes[g.scorebug];
    c.setTransform(density,0,0,density,0,0);
    c.clearRect(0,0,w,h);
    c.drawImage(background(g,tools),0,0,w,h);
    if (g.scorebug==='flosports') drawFlo(state,now,tools);
    else drawSWAC(state,now,tools);
  }
  root.RBC27FCSBroadcasts={sizes,density,draw};
})(typeof window!=='undefined'?window:globalThis);
