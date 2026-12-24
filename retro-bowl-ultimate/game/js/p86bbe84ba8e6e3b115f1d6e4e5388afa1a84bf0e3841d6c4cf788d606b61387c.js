/*
 * TNT Sports college broadcast.
 * scorebug.js owns match data, timeouts, roll animation and sizing.
 */
(function (root) {
  'use strict';
  const R=root.RBC27;
  if (!R || root.RBC27TNT) return;
  R.feature({id:'tntScorebug',area:'ui',name:'TNT CFB scorebug',default:true,online:'both'});

  const W=1312, H=66, SCALE=2;
  let backing=null;

  function capsule(c,x,y,w,h) {
    const r=h/2;
    c.beginPath();
    c.arc(x+r,y+r,r,Math.PI/2,Math.PI*1.5);
    c.arc(x+w-r,y+r,r,-Math.PI/2,Math.PI/2);
    c.closePath();
  }
  function gradient(c,x,y,u,v,stops) {
    const fill=c.createLinearGradient(x,y,u,v);
    for (const [at,color] of stops) fill.addColorStop(at,color);
    return fill;
  }
  function background(colors,makeCanvas,dither) {
    const id=colors.join('/');
    if (backing?.id===id) return backing.canvas;
    const canvas=makeCanvas(W*SCALE,H*SCALE), c=canvas.getContext('2d');
    c.scale(SCALE,SCALE);
    const charcoal=gradient(c,0,0,0,H,[[0,'#0e1013'],[.32,'#1a1a1c'],[.65,'#060607'],[1,'#000000']]);
    capsule(c,0,0,W,H);
    c.fillStyle=charcoal;
    c.fill();
    for (let i=0;i<2;i++) {
      c.save();
      if (i) {c.translate(W,0);c.scale(-1,1);}
      capsule(c,100,0,600,H);
      c.clip();
      c.fillStyle=colors[i];
      c.fillRect(100,0,600,H);
      c.fillStyle=gradient(c,100,0,565,0,[[0,'#00071270'],[.42,'#0a112036'],[.8,'#080d1c05'],[1,'#04081159']]);
      c.fillRect(100,0,600,H);
      c.fillStyle=gradient(c,0,0,0,H,[[0,'#08111f46'],[.4,'#0c15283d'],[.97,'#bacff223'],[1,'#ffffff5a']]);
      c.fillRect(100,0,600,H);
      // Translucent score windows with a narrow diagonal reflection and rim.
      capsule(c,460,1,152,H-2);
      c.fillStyle=gradient(c,0,1,0,65,[[0,'#ceddf34d'],[.48,'#13213259'],[1,'#c1d7ff63']]);
      c.fill();
      c.save();
      c.clip();
      c.beginPath();
      c.moveTo(448,0);c.lineTo(486,0);c.lineTo(522,H);c.lineTo(486,H);c.closePath();
      c.fillStyle='#e6f0ff1f';c.fill();
      c.restore();
      capsule(c,460,1,152,H-2);
      c.strokeStyle='#daeaff80';c.lineWidth=1.6;c.stroke();
      c.restore();
    }
    capsule(c,542,0,228,H);
    c.fillStyle=gradient(c,0,0,0,H,[[0,'#101113'],[.32,'#27272a'],[.65,'#08080a'],[1,'#000000']]);
    c.fill();
    capsule(c,583,41,146,25);
    c.fillStyle='#010102';c.fill();
    c.strokeStyle='#ffffff24';c.lineWidth=1;c.stroke();
    dither(canvas,SCALE);
    backing={id,canvas};
    return canvas;
  }

  function draw(state,now,tools) {
    const {ctx:c,current:g}=state;
    const {makeCanvas,dither,colors,label,drawScore,drawLogo,arrow,conferenceLogo}=tools;
    const teams=[g.away,g.home];
    c.setTransform(SCALE,0,0,SCALE,0,0);
    c.clearRect(0,0,W,H);
    c.drawImage(background(colors,makeCanvas,dither),0,0,W,H);
    c.fillStyle='#f5f5f6';
    c.beginPath();c.arc(24,33,14,0,2*Math.PI);c.fill();
    label('TNT',24,33,24,18,1,'#08080a');
    label('SPORTS',66,33,54,18,1);
    const mark=conferenceLogo;
    if (mark) drawLogo(mark,[1218,1290],0,H,0,0);
    else label('CFB',1254,33,62,32,1.15);
    for (const [i,team] of teams.entries()) {
      const nameX=i?985:340, logoX=i?1158:143;
      const image=state.logos[i];
      if (image) {
        c.save();
        capsule(c,i?W-700:100,0,600,H);c.clip();
        drawLogo(image,[logoX-33,logoX+33],0,66,0,0);
        c.restore();
      }
      const name=g.onlineNames?team.name:(state.ranks[i]?state.ranks[i]+' ':'')+team.name.toUpperCase();
      const width=label(name,nameX,28,182,48,.73);
      const start=nameX-Math.max(55,Math.round(width/2)-3);
      for (let j=0;j<3;j++) {
        c.fillStyle=j<g.tntTimeouts[i]?'#f7fafc':'#ffffff40';
        c.fillRect(start+j*38,53,34,5);
      }
      const score=i?g.homeScore:g.awayScore;
      c.save();
      c.translate(i?804:508,0);
      c.scale(score>=100 ? .43 : .59,1);
      drawScore([-65,65],score,state.scoreRolls[i],now,
        {centerY:34,color:'#ffffff',fontSize:102,maxHeight:43,clipTop:4,windowHeight:58,centerInk:true});
      c.restore();
    }
    const side=g.downPossession;
    c.fillStyle='#ffffff';
    arrow(c,side?857:455,33,side?1:-1,4);
    const period=g.quarterText.toUpperCase();
    if (g.clock) {
      label(period,573,29,39,28,1);
      label(g.clock,656,22,105,58,1);
      // The game has no play clock. Use the offense's abbreviation in its slot.
      label(teams[side].code,739,29,36,27,1);
    } else label(period,656,22,122,48,1);
    label(g.down,656,53,135,30,1);
  }
  root.RBC27TNT={draw,size:[W,H],density:SCALE};
})(typeof window!=='undefined'?window:globalThis);
