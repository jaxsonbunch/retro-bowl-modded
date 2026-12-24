/*
 * USA Network college broadcast.
 * scorebug.js provides match data, score rolls and NBC strip timing.
 */
(function (root) {
  'use strict';
  const R=root.RBC27;
  if (!R || root.RBC27USA) return;
  R.feature({id:'usaScorebug',area:'ui',name:'USA CFB scorebug',default:true,online:'both'});

  const W=884, PANEL=378, TOP=32, H=114, SCALE=2, MID=W/2;
  const navy='#1b1c2a';
  const leagueNames={P12:'PAC-12',B12:'BIG 12',B1G:'BIG TEN',CUSA:'C-USA',SBC:'SUN BELT'};
  let cached;

  // Use the original pixel shapes as a two-tone watermark. Pale outlines
  // stay faint so a white-bordered logo doesn't overpower a school name.
  function watermark(image,makeCanvas) {
    const w=image.naturalWidth || image.width,h=image.naturalHeight || image.height;
    const mask=makeCanvas(w,h), c=mask.getContext('2d');
    c.drawImage(image,0,0);
    const pixels=c.getImageData(0,0,w,h), data=pixels.data;
    let pale=0,opaque=0;
    for (let i=0;i<data.length;i+=4) {
      if (data[i+3]<128) continue;
      opaque++;
      if (Math.min(data[i],data[i+1],data[i+2])>190) pale++;
    }
    // Keep the white spaces in a detailed two-color mark transparent.
    const detailed=pale>opaque*.28 && pale<opaque*.83;
    for (let i=0;i<data.length;i+=4) {
      const light=(data[i]*3+data[i+1]*6+data[i+2])/10;
      const ink=light<175 || pale>=opaque*.83;
      data[i]=data[i+1]=data[i+2]=ink?255:0;
      data[i+3]*=ink ? (detailed ? .12 : .23) : .13;
    }
    c.putImageData(pixels,0,0);
    return mask;
  }

  function backing(colors,logos,tools) {
    const {makeCanvas,dither}=tools;
    const key=colors.join('/');
    if (cached?.key===key && logos.every((logo,i)=>logo===cached.logos[i])) return cached.canvas;
    const canvas=makeCanvas(W*SCALE,H*SCALE), c=canvas.getContext('2d');
    c.scale(SCALE,SCALE);
    c.imageSmoothingEnabled=false;
    for (const [i,color] of colors.entries()) {
      const x=i?W-PANEL:0;
      c.save();
      c.beginPath();c.rect(x,TOP,PANEL,H-TOP);c.clip();
      c.fillStyle=color;c.fillRect(x,TOP,PANEL,H-TOP);
      const shade=c.createLinearGradient(x,0,x+PANEL,0);
      shade.addColorStop(0,'#07061338');
      shade.addColorStop(.55,'#05091c09');
      shade.addColorStop(1,'#07061338');
      c.fillStyle=shade;c.fillRect(x,TOP,PANEL,H-TOP);
      if (logos[i]) {
        const mark=watermark(logos[i],makeCanvas);
        const scale=118/Math.max(mark.width,mark.height);
        const w=Math.round(mark.width*scale), h=Math.round(mark.height*scale);
        c.drawImage(mark,Math.round(x+PANEL/2-w/2),Math.round(TOP+49-h/2),w,h);
      }
      c.fillStyle='#ffffff12';c.fillRect(x,TOP,PANEL,1);
      c.fillStyle='#00000045';c.fillRect(x,H-2,PANEL,2);
      c.restore();
    }
    dither(canvas,SCALE);
    c.fillStyle=navy;
    c.fillRect(PANEL,0,W-2*PANEL,TOP);
    c.fillStyle='#020204';
    c.fillRect(PANEL,TOP,W-2*PANEL,H-TOP);
    cached={key,logos:logos.slice(),canvas};
    return canvas;
  }

  // Small bitmap marks keep the laces and the network lettering sharp.
  const football=[
    '      ####','   #######','  ###.#.##',' ##.#..###',
    ' ###..### ','##.#.###  ','#######   ','####      '
  ];
  const usa=[
    '##  ##  ###   ####','##  ## ##    #####','##  ## ##   ##  ##','##  ##  ##  ##  ##',
    '##  ##   ## ##  ##','##  ##   ## ##  ##',' ####  ###   #####','  ##   ##     ## #'
  ];
  function bitmap(c,rows,x,y) {
    rows.forEach((row,j)=>{
      for (let i=0;i<row.length;i++) {
        if (row[i]===' ') continue;
        c.fillStyle=row[i]==='.'?'#413e45':'#f7f7f8';
        c.fillRect(x+i*2,y+j*2,2,2);
      }
    });
  }
  function draw(state,now,tools,strip) {
    const {ctx:c,current:g}=state;
    const {label,drawScore,colors,font}=tools;
    c.setTransform(SCALE,0,0,SCALE,0,0);
    c.clearRect(0,0,W,H);
    c.drawImage(backing(colors,state.logos,tools),0,0,W,H);
    if (strip) {
      const x=strip.side?W-PANEL:0, y=Math.round((1-strip.open)*TOP*2)/2;
      c.save();
      c.beginPath();c.rect(x,0,PANEL,TOP);c.clip();
      c.fillStyle=navy;c.fillRect(x,y,PANEL,TOP);
      c.fillStyle='#ffffff45';c.fillRect(strip.side?x:x+PANEL-1,y+6,1,20);
      label(strip.text,x+PANEL/2,y+16,302,34,1.21);
      c.restore();
    }
    const league=g.usaConference;
    label(leagueNames[league] || league || 'CFB',MID,16,112,33,1.6);
    bitmap(c,usa,MID-18,40);
    if (g.clock) label(g.clock.replace(/^0:/,':'),MID,75,112,41,1.35);
    label(g.quarterText.toUpperCase(),MID,g.clock?100:82,108,g.clock?27:46,1.4);
    for (const [i,team] of [g.away,g.home].entries()) {
      const scoreX=i?565:319;
      const points=i?g.homeScore:g.awayScore;
      c.save();
      c.translate(scoreX,0);
      c.scale(points>=100 ? .79 : 1.13,1);
      drawScore([-62,62],points,state.scoreRolls[i],now,
        {centerY:66,color:'#ffffff',fontSize:97,maxHeight:42,clipTop:40,windowHeight:52,centerInk:true});
      c.restore();
      for (let j=0;j<3;j++) {
        c.fillStyle=j<g.usaTimeouts[i]?'#ffffff':'#ffffff4d';
        c.fillRect(scoreX-43+31*j,96,26,4);
      }
      const school=g.onlineNames?team.name:team.name.toUpperCase().replace(/ STATE$/,' ST');
      const title=(state.ranks[i]?state.ranks[i]+' ':'')+school;
      c.save();
      c.font=font(48,'RBCPixelPurl');
      const width=Math.min(192,Math.round(c.measureText(title).width*.82));
      const left=i?W-38-width:38;
      label(title,left+width/2,76,width,48,.82);
      if (g.downPossession===i) bitmap(c,football,i?left-29:left+width+9,68);
      c.restore();
    }
  }
  root.RBC27USA={draw,size:[W,H],density:SCALE};
})(typeof window!=='undefined'?window:globalThis);
