/*
 * RBC27 career: the TRANSFER PORTAL page, the portal from the player's side.
 * Opened by the offseason (career-offseason.js portal step) once you enter.
 *
 *   RBC27CareerPortal.open({m, schools: [{uid, name, stars, qb}], worth, mine,
 *                           commit: fn(row), withdraw: fn()})
 *
 * A board of schools with your position projection, their NIL per week and their
 * interest. Tap a school, then VISIT (one a week) or COMMIT; the arrow
 * moves to next week; WITHDRAW (or running out of weeks) sends you back.
 * Rules: career-transfer.js. Look: menus/ui-kit.js stage.
 */
(function (root) {
  'use strict';
  if (!root || !root.RBC27Career || !root.RBC27CareerTransfer || !root.RBC27UI || typeof document === 'undefined') return;
  var C = root.RBC27Career, T = root.RBC27CareerTransfer, UI = root.RBC27UI, at = UI.at, gp = UI.gp;

  var css = document.createElement('style');
  css.textContent = [
    '#rbc-portal{z-index:99990;text-transform:uppercase}',
    '#rbc-portal .j-label{white-space:nowrap;overflow:hidden;pointer-events:none}',
    '#rbc-portal .pt-row{position:absolute;display:flex;align-items:center;cursor:pointer}',
    '#rbc-portal .rbc-ui-btn{--rbc-ui-line:#9783af}'
  ].join('');
  var screen = null, o = null, p = null, pick = -1, note = '', confirmWithdraw = false, confirmation = false;
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }

  function build() {
    if (screen) return screen;
    document.head.appendChild(css);
    screen = document.createElement('div');
    screen.id = 'rbc-portal';
    screen.className = 'rbc-ui-screen';
    screen.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      try { act(b.getAttribute('data-act'), b); } catch (err) { C.warn('portal', err); }
    });
    document.body.appendChild(screen);
    return screen;
  }
  function selected() { return p && p.rows[pick] || null; }
  function act(name, el) {
    var k = C.knobs(), row = selected();
    if (confirmation) {
      confirmation=false;
      if(name==='sign' && T.canCommit(row,k)){ close(); o.commit(row); return; }
      draw(); return;
    }
    if (name !== 'withdraw') confirmWithdraw = false;
    if (name === 'row') { pick = Number(el.getAttribute('data-i')); note = ''; }
    else if (name === 'visit') {
      if (!row) note = 'TAP A SCHOOL FIRST.';
      else if (!T.visit(p, row.uid, k)) note = 'ONE VISIT A WEEK. YOU ALREADY WENT THIS WEEK.';
      else note = 'VISITED ' + row.name + ': NIL ' + money(row.nil) + ' A WEEK.';
    } else if (name === 'commit') {
      if (!row) note = 'TAP A SCHOOL FIRST.';
      else if (!T.canCommit(row, k)) note = row.name + ' WANTS TO SEE MORE FIRST.';
      else confirmation=true;
    } else if (name === 'next') {
      var name0 = row && row.uid;
      var open = T.advance(p, k);
      if (!open) { close(); o.withdraw(); return; }
      pick = -1;
      p.rows.forEach(function (r, i) { if (r.uid === name0) pick = i; });
      note = p.dropped.length ? p.dropped.length+' SCHOOLS MOVED ON.' : 'A NEW WEEK. ALL OFFERS STILL OPEN.';
    } else if (name === 'withdraw') {
      if (!confirmWithdraw) { confirmWithdraw = true; note = 'CONFIRM TO RETURN TO YOUR SCHOOL. COACH TRUST -8.'; }
      else { close(); o.withdraw(); return; }
    }
    draw();
  }
  function action(label,name,x,w,cls,back){
    var attrs={'data-act':name,style:at(x,232,w,31)};
    if(back)attrs['data-back']='';
    return UI.button(label,{cls:cls||'',attrs:attrs});
  }
  function draw() {
    const k=C.knobs(),s=C.state(o.m)||{},pos=s.position||'QB',row=selected();
    const {text:t,box:b,bar,logo}=root.RBC27Journey.ui;
    const gold='#ffda78',mint='#74e5bd',muted='#c2badb',ink='#211930';
    const ready=T.canCommit(row,k),used=p.visit===p.week;
    let h='<div class="rbc-ui-stage">'+UI.header('TRANSFER PORTAL',{right:'WK '+p.week+'/'+k.crPortalWeeks});
    if(confirmation&&row){
      h+=b(12,39,456,178,ink)+logo(row.uid,32,64,94)+t(row.name,142,54,315,22,13,gold)+
        t('PROJECTED '+pos+'   '+row.spot,142,87,311,17,9,mint)+
        t(money(row.nil)+' / WK FOR 12 WEEKS',142,110,311,17)+t('COACH TRUST RESETS TO '+T.trust(row.spot),142,133,311,17)+
        t('Leave your school and its current NIL deals?',20,169,440,21,9,muted,'center')+
        action('CANCEL','cancel',60,168,'',true)+action('CONFIRM TRANSFER','sign',241,182,'rbc-ui-pick');
    }else{
      h+=t(note||'Visit once per week. Reach '+k.crPortalCommitAt+' interest to commit.',12,29,456,16,8,gold,'center')+
        b(8,48,464,162,ink)+t('SCHOOL',16,49,120,14,8,muted)+t(pos+' SPOT',169,49,77,14,8,muted)+
        t('FIT',250,49,37,14,8,muted)+t('NIL / WK',291,49,80,14,8,muted)+t('INTEREST',372,49,90,14,8,muted);
      p.rows.slice(0,7).forEach((r,i)=>{
        const y=64+i*21,sel=pick===i,school=o.schools.find(sc=>sc.uid===r.uid);
        const fit=root.RBC27CareerSenior.projection(school,{position:pos,ability:o.mine,stars:o.worth},k).fit;
        h+='<div class="pt-row" data-act="row" data-i="'+i+'" style="'+at(10,y,459,20)+';background:'+
          (sel?'#225046':i%2?ink:'#372a50')+'"></div>'+
          logo(r.uid,14,y+1,18)+t(r.name,37,y,126,20,8,sel?gold:'#fff')+
          t(r.spot,169,y,76,20,8,r.spot==='STARTER'?mint:r.spot==='BATTLE'?gold:muted)+
          t(fit,250,y,36,20)+t(money(r.nil),291,y,76,20,8,r.visited===p.week?mint:'#fff')+
          bar(372,y+7,53,6,r.interest,100,T.canCommit(r,k)?mint:gold)+t(r.interest,429,y,31,20,8,'#fff','right');
      });
      h+=t(!p.rows.length?'No interested schools. Withdraw to return.':row?
        row.name+'   /   Trust '+T.trust(row.spot)+'   /   '+(ready?'Ready to sign':(k.crPortalCommitAt-row.interest)+' more interest needed'):
        'Select a school to compare starting trust and offers.',12,211,456,17,8,muted,'center');
      h+=action(confirmWithdraw?'CONFIRM':'WITHDRAW','withdraw',8,99,confirmWithdraw?'rbc-ui-pick':'',true)+
        action(used?'VISITED':'VISIT','visit',122,95,!row||used?'rbc-ui-off':'')+
        action('COMMIT','commit',223,105,ready?'rbc-ui-pick':'rbc-ui-off')+
        action(p.week>=k.crPortalWeeks?'CLOSE WINDOW':'NEXT WEEK','next',343,128);
    }
    screen.innerHTML=h+'</div>';
    UI.loadTeamLogos?.(screen);
  }
  function screenColour() {
    var c = Number(root.global && root.global.gmlc_background);
    if (!Number.isFinite(c) || c < 0) return null;
    var hex = function (v) { return ('0' + (v & 255).toString(16)).slice(-2); };
    return '#' + hex(c) + hex(c >> 8) + hex(c >> 16); // GameMaker colours are BGR
  }
  function open(opts) {
    o = opts; pick = -1; note = ''; confirmWithdraw = confirmation = false;
    p = T.start({worth: opts.worth, mine: opts.mine, schools: opts.schools}, C.knobs());
    build();
    screen.style.setProperty('--rbc-ui-fill', screenColour() || '#0b3069');
    draw();
    screen.style.display = 'flex';
  }
  function close() { if (screen) screen.style.display = 'none'; }

  root.RBC27CareerPortal = {open: open, close: close, state: function () { return p; },
    get visible() { return !!(screen && screen.style.display === 'flex'); }};
})(typeof window !== 'undefined' ? window : null);
