/* Landscape Career phone, relationships and wallet. The action records come
 * from career-social. View state only (tabs, feed offsets) stays off the save. */
(function (root) {
  'use strict';
  const H = root.RBC27Journey, U = root.RBC27UI;
  if (!H || !U) return;
  const images = new Map();
  const dark = 'var(--j-ink,#241a35)', pane = 'var(--j-strip,#332545)', lilac = 'var(--j-lift,#49345f)', teal = '#204b53', red = '#ffa28f';
  const cut = (v,n) => String(v).length <= n ? String(v) : String(v).slice(0,n-3)+'...';
  // Crop an existing frame directly from the game's loaded atlas. The three
  // RetroBowl texture pages containing menu/portrait art are 2048 pixels wide.
  function sprite(name,x,y,size,index=0) {
    const game = root.JSON_game;
    const sp = game?.Sprites?.find(v => v?.pName === 'spr_' + name);
    if (!sp) return '';
    const e = game.TPageEntries[sp.TPEntryIndex[index % sp.TPEntryIndex.length]];
    const file = game.Textures[e?.tp];
    if (!file) return '';
    if (!images.has(file)) {
      const resource = root.performance?.getEntriesByType('resource').find(r => r.name.split('?')[0].endsWith('/'+file));
      images.set(file, resource?.name || new URL('html5game/'+file,root.document.baseURI).href);
    }
    const scale = size/Math.max(e.w,e.h), w = e.w*scale, h = e.h*scale;
    const style = U.at(x+(size-w)/2,y+(size-h)/2,w,h)+';position:absolute;pointer-events:none;image-rendering:pixelated;'+
      'background:url("'+images.get(file)+'") no-repeat '+U.gp(-e.x*scale)+' '+U.gp(-e.y*scale)+' / '+U.gp(2048*scale)+' auto';
    return '<span aria-hidden="true" style="'+U.esc(style)+'"></span>';
  }
  function portraitFor(x,p,left,y,size,coach=false) {
    let n = 0;
    for (const ch of String(p.name)) n = (n*31 + ch.charCodeAt(0)) >>> 0;
    if (coach) return H.ui.person ? H.ui.person(x,p,left,y,size,true) : sprite('coaches_0'+(1+n%4),left,y,size,n%9);
    const [skin,face,row,set] = p.face || [n%3, n%8, 0, 0];
    const s = {position:p.pos,journey:{build:{look:{skin,face,row,set}}}};
    return H.ui.portrait({...x,p:null,s,pos:p.pos},left,y,size);
  }
  function install() {
    if (root.document.getElementById('career-phone-styles')) return;
    const style = root.document.createElement('style');
    style.id = 'career-phone-styles';
    style.textContent = '#rbc-journey .life-cell{position:absolute;inset:0;pointer-events:none}'+
      '#rbc-journey .life-cell>*{position:absolute;pointer-events:none}';
    root.document.head.appendChild(style);
  }

  H.phoneRender = function(id,x,d,view,a) {
    if (!H.ui || id === 'storyLab' || id === 'socialLab') return;
    install();
    const {box:B,bar,portrait,text:T,gold,muted,green} = H.ui;
    const {cash,inc,mood:m,trust:t,products,owned} = a;
    const {s} = x, rows = view.items || [], funds = s.money || 0;
    const week = x.setup ? 'WEEK ' + ((d.seniorWeek || 0)+1) :
      'WEEK ' + (x.pro?.week ?? x.m?.gmlweek ?? d.tick+1);
    const name = [s.fname || root.RBC27Career?.get(x.p,'fname'),s.lname || root.RBC27Career?.get(x.p,'lname')].filter(Boolean).join(' ') || 'MY PLAYER';
    const dating = s.romance?.status === 'dating';
    const frame = H.frame(), state = frame.life || (frame.life={});
    const person = (...args) => portraitFor(x,...args);
    const btn = (label,l,y,w,h,go,cls='j-tab') => H.button(label,l,y,w,h,go,cls);
    const tile = (row,l,y,w,h,body,cls='j-flat') =>
      H.button('<span class="life-cell">'+body+'</span>',l,y,w,h,row?.disabled ? null : row?.go,cls,true);
    const nav = page => () => H.open(page);
    const act = (row,l,y,w,h,cls='j-tab',title=row.label) => btn(title,l,y,w,h,row.disabled?null:row.go,cls);
    const center = (v,l,y,w,h,size=8,color) => T(v,l,y,w,h,size,color,'center');
    const right = (v,l,y,w,h,size=8,color) => T(v,l,y,w,h,size,color,'right');
    const fit = (v,l,y,w,h,color) => T(v,l,y,w,h,8,color);
    const stamp = at => 'W' + (at+1);
    const small = (v,l,y,w,h,color=muted) => T(v,l,y,w,h,7,color);
    const openPhone = () => H.open('social');
    const last = (key,items,count) => {
      const pages = Math.max(1,Math.ceil(items.length/count));
      const page = state[key] = Math.min(pages-1,state[key] || 0);
      const move = delta => () => { state[key] = (page + delta + pages)%pages; H.refresh(); };
      const controls = (left,y,w=106) => pages === 1 ? '' : btn('<',left,y,30,27,move(-1))+
        center((page+1)+'/'+pages,left+30,y,w-60,27,8,gold)+btn('>',left+w-30,y,30,27,move(1));
      return {slice:items.slice(page*count,page*count+count),controls,offset:page*count};
    };
    const paragraph = (text,l,y,w,maxLines=3,size=8,ink) => {
      let out = '', v = String(text);
      const cols = Math.floor(w/(size*.96));
      for (let i=0; v && i<maxLines; i++) {
        let n = v.length;
        if (n>cols) n = v.lastIndexOf(' ',cols)>0 ? v.lastIndexOf(' ',cols) : cols;
        const line = i===maxLines-1 ? cut(v,cols) : v.slice(0,n);
        out += T(line,l,y+i*(size+5),w,size+5,size,ink);
        v = v.slice(n).trimStart();
      }
      return out;
    };
    const gauge = (label,n,l,y,w,invert=false) => {
      const value = invert ? 100-n : n;
      const c = value>=65 ? green : value>=40 ? gold : red;
      return fit(label,l,y,w-31,12)+right(n,l+w-30,y,30,12,8,c)+bar(l,y+14,w,5,n,100,c);
    };
    const footer = btn('PHONE',376,237,94,28,openPhone);
    const screen = (title,extra,foot=footer) => ({title,extra,footer:foot});
    const body = (l,y,w,h,label) => B(l,y,w,h)+fit(label,l+9,y+4,w-18,15,gold);
    // A choice reads as a row with a rule under it, like the Week screen.
    function choice(row,l,y,w,h=34,cls='j-quiet') {
      const rule = cls==='j-quiet' ? B(0,h+1,w,1,'var(--j-rule,#796093)')+(row.disabled?'':right('›',w-16,6,12,20,11,gold)) : '';
      return tile(row,l,y,w,h,rule+fit(row.label,7,3,w-26,13,row.disabled?muted:'#fff')+
        small(row.detail,7,h-17,w-26,13,row.disabled?red:green),cls);
    }
    function choices(items,l,y,w,key=id,count=4,h=36) {
      const page = last(key,items,count);
      return {html:page.slice.map((r,i) => choice(r,l,y+i*(h+4),w,h)).join(''),foot:page.controls(245,238)};
    }
    // Their texts are white, the player's are gold (shared with every screen).
    const bubble = (text,l,y,w,h,own=false,size=8) => H.ui.bubble ? H.ui.bubble(text,l,y,w,h,own,undefined,size) :
      B(l,y,w,h,own?teal:lilac)+paragraph(text,l+9,y+5,w-18,Math.max(1,Math.floor((h-7)/13)));
    // Shared pieces, with plain stand-ins where a page is drawn without them.
    const ui = {phone:H.ui.phone || ((l,y,w,h) => B(l,y,w,h,dark)), face:H.ui.face || (() => 0),
      pips:H.ui.pips || (() => '')};
    if (id === 'social') {
      // The phone's home screen: coloured apps inside the phone, what needs
      // an answer and the people in the player's life beside it.
      const inbox = H.inbox(x), feed = [];
      if (a.incoming && !a.incoming.read) feed.push({title:d.partner,text:a.incoming.text,fresh:true,icon:'heart',go:a.reply,tag:'TEXT'});
      a.due.forEach((v,i) => {
        const story = a.invites[i];
        if (story) feed.push({title:v.partner || story.label,text:story.detail,fresh:!v.read,
          icon:v.partner?'heart':'edit',go:story.go,tag:'REPLY'});
      });
      d.journal.filter(e=>e.read===false && e!==a.incoming).forEach(e => feed.push({title:e.title||'UPDATE',text:e.text,fresh:true,
        icon:e.photo?'cup':'info',person:Object.values(d.people).find(p=>p.name===e.title),go:nav('messages'),tag:'NEW'}));
      const apps = [
        [rows[0],'MESSAGES','edit','#3c9a5b',inbox.unread],[rows[1],'SNAPGRAM','fans','#c2477e'],[rows[2],'CONTACTS','profile','#3f6fc2'],
        [rows[3],'CALENDAR','tick','#c24747'],[rows[4],'MOOD','attitude','#2d2a5c',0,ui.face(m.morale)],[rows[5],'COACHES','details','#2c7f83'],
        [rows[6],'DATING','heart','#e06b7f',Number(a.incoming?.read===false)+a.due.filter(v=>v.partner&&!v.read).length],
        [rows[7],'HOME','home','#d88a35'],[rows[8],'NEWS','info','#666a78'],
        [rows[9],'PHOTOS','cup','#3e9fb0'],[{go:nav('lifestyle')},'WALLET','store','#7c4fb0'],[{go:nav('nil')},x.pro?'DEALS':'NIL','star_b','#b3952e']
      ];
      if(!x.setup){
        let out=ui.phone(8,34,306,197,week,d.fans.toLocaleString('en-US')+' FOLLOWERS');
        const visible=apps.filter((_,i)=>![4,5,8,9].includes(i));
        visible.forEach(([row,label,icon,color,badge],i)=>{
          const l=14+(i%4)*74,y=55+Math.floor(i/4)*83;
          const cell=B(15,7,41,40,color)+sprite(icon,23,15,25)+center(label,1,52,69,16,8,'#fff')+
            (badge?B(50,3,16,14,'#e0485e')+center(badge,50,3,16,14,7):'');
          out+=tile(row,l,y,71,75,cell,'j-quiet');
        });
        const fresh=feed.find(item=>item.fresh);
        out+=B(323,34,147,197,dark)+fit(fresh?'NEW MESSAGE':'INBOX',332,41,128,18,gold);
        if(fresh){
          out+=(fresh.person?person(fresh.person,332,71,32):sprite(fresh.icon,338,77,20))+
            fit(fresh.title,369,72,92,16)+small(fresh.tag,369,89,90,13,green)+
            paragraph(fresh.text||'',332,114,127,4,8);
          out+=btn(fresh.tag==='REPLY'||fresh.tag==='TEXT'?'REPLY':'OPEN INBOX',331,185,131,37,fresh.go,'rbc-ui-pick');
        }else{
          out+=paragraph('No unread messages.',332,78,127,3,8,muted)+
            btn('OPEN INBOX',331,185,131,37,nav('messages'),'j-quiet');
        }
        return {title:'PHONE',extra:out,destinations:true,unread:inbox.unread};
      }
      let out = ui.phone(8,32,330,201,week,d.fans.toLocaleString('en-US')+' FOLLOWERS');
      apps.forEach(([row,label,icon,color,badge,frame],k) => {
        const l = 16+k%4*79, y = 52+Math.floor(k/4)*58;
        const cell = B(22,2,36,34,color)+sprite(icon,28,7,24,frame||0)+center(label,0,39,79,12,label.length>8?6:7,'#fff')+
          (badge ? B(52,0,15,12,'#e0485e')+center(badge,52,0,15,12,7) : '');
        out += tile(row,l,y,79,54,cell,'j-flat');
      });
      out += B(344,32,128,124)+center('NEW',344,34,128,13,8,gold);
      feed.slice(0,3).forEach((f,i) => {
        const pic = f.person ? person(f.person,2,4,24) : sprite(f.icon,6,8,16);
        out += tile({go:f.go},347,49+i*35,122,33,pic+fit(cut(f.title,12),29,3,58,12,f.fresh?gold:'#fff')+
          right(f.tag,88,3,30,12,7,green)+small(cut(f.text||'',16),29,17,90,12),'j-flat');
      });
      if (!feed.length) out += paragraph('Nothing needs an answer right now.',352,62,112,3,7,muted);
      out += B(344,160,128,73)+center('LIFE',344,162,128,13,8,gold);
      [['heart',dating?cut(s.romance.name,9):'DATING',dating?s.romance.harmony:'--'],['home','FAMILY',d.family],
        ['profile','TEAM',t.team],['store','BANK',cash(funds)]].forEach(([icon,label,value],i) => {
        out += sprite(icon,350,178+i*13,10)+fit(label,364,176+i*13,60,12)+right(value,410,176+i*13,56,12,8,i===3?green:'#fff');
      });
      return screen('PHONE',out,fit(d.fans.toLocaleString('en-US')+' FOLLOWERS',156,238,159,25,muted)+
        btn('RELATIONSHIPS',322,237,148,28,rows[6].go));
    }

    if (id === 'mood') {
      const causes = d.causes?.slice(0,2) || [];
      const stats = [['HAPPINESS',m.joy],['CONFIDENCE',m.confidence],['STRESS  (LOW IS GOOD)',m.stress,true],
        ['MOTIVATION',m.drive],['FOCUS',m.focus],['BELONGING',m.belonging]];
      let out = B(8,32,234,201)+B(247,32,225,201,pane)+portrait(x,14,40,62)+
        fit(m.state,80,41,155,17,gold)+fit('MORALE  '+m.morale+'/100',80,60,155,15)+bar(80,80,150,6,m.morale)+
        fit('MENTAL STATS  '+inc(m.bonus),18,106,210,16,m.bonus<0?red:green)+
        small('RECENT CHANGES',18,129,208,14,gold);
      if (causes.length) causes.forEach((c,i) => { out+=fit(c,18,145+i*17,214,16); });
      else out += paragraph('Practice, games and friends shape your mood.',18,147,214,3,8,muted);
      stats.forEach(([label,n,inv],i) => { out+=gauge(label,n,259,39+i*32,201,inv); });
      out += small('Personal time lowers stress by 14.',18,186,212,14)+
        btn('RECOVERY',18,202,104,26,nav('calendar'),'j-primary')+btn('CONTACTS',126,202,105,26,nav('contacts'));
      return screen('MY MOOD',out,footer+btn('MESSAGES',250,237,116,28,nav('messages')));
    }

    if (id === 'messages' || id === 'socialEvents') {
      // A messaging app inside the phone: conversations with faces down the
      // side, the top one open with its text in a bubble.
      const all = id === 'messages', list = all ? rows.slice(0,-1) : rows.slice(0,a.due.length);
      const page = last(id,list,4);
      const entry = index => a.due[index] || d.journal[index-a.due.length];
      const avatar = (r,v,invite,l,y,n) => {
        if (v?.partner || v?.incoming || (dating && v?.chat===d.partner)) return sprite('heart',l+2,y+2,n-4);
        const friend = Object.values(d.people).find(p=>p.name===r.label);
        return friend ? person(friend,l,y,n) : B(l+2,y+2,n-4,n-4,invite?'#3c9a5b':v?.photo?'#3e9fb0':'#666a78')+sprite(invite?'edit':v?.photo?'cup':'info',l+n/4,y+n/4,n/2);
      };
      let out = ui.phone(8,32,330,201,all?'MESSAGES':'INVITATIONS',H.inbox(x).unread+' NEW')+B(12,49,118,180,'rgba(0,0,0,.22)');
      page.slice.forEach((r,i) => {
        const index = page.offset+i, invite = a.due[index], v = entry(index);
        const fresh = invite ? !v.read : v.read===false;
        out += tile(r,12,49+i*45,118,44,avatar(r,v,invite,3,6,26)+(fresh?B(108,4,7,7,'#e0485e'):'')+
          fit(cut(r.label,11),32,6,82,13,fresh?gold:'#fff')+small(cut(r.detail,13),32,22,82,12,'#cbbfdf'),i===0?'j-selected':'j-flat');
      });
      if (!list.length) out += paragraph('No texts yet.',20,70,104,3,8,muted);
      const top = list[page.offset], v = top && entry(page.offset), invite = top && a.due[page.offset];
      if (top) {
        out += avatar(top,v,invite,136,50,20)+fit(cut(top.label,22),160,52,150,16,'#fff')+right(stamp(invite?v.due:v.at),290,52,42,16,7,muted)+
          B(136,73,196,1,'rgba(255,255,255,.18)')+avatar(top,v,invite,136,82,18)+
          bubble(top.detail,158,80,170,66)+
          center(invite||v?.incoming?'THIS NEEDS A REPLY':v?.photo?'SAVED TO YOUR PHOTOS':'TAP OPEN TO READ IT ALL',136,154,196,13,7,invite||v?.incoming?green:muted)+
          act(top,140,170,188,28,'j-primary',invite||v?.incoming?'OPEN REPLIES':'OPEN');
      }
      out += B(344,32,128,96)+center('INBOX',344,34,128,13,8,gold)+
        fit(a.due.length+' NEED A REPLY',352,52,112,13,gold)+fit(list.length+' CONVERSATIONS',352,67,112,13,muted)+
        btn(all?'INVITES':'ALL TEXTS',350,88,116,30,nav(all?'socialEvents':'messages'),'j-tab')+
        btn('CONTACTS',344,134,128,30,nav('contacts'),'j-tab')+btn('SNAPGRAM',344,170,128,30,nav('snapgram'),'j-tab')+
        btn('CALENDAR',344,206,128,27,nav('calendar'),'j-flat');
      return screen(all?'MESSAGES':'INVITATIONS',out,footer+page.controls(230,237));
    }
    if (id === 'decision' || id === 'dm' || id === 'friendDM') {
      // One conversation inside the phone: their text on the left in white,
      // the player's on the right in gold, the replies along the bottom.
      const chat = view.chat, history = chat?.history || [], latest = history[history.length-1];
      const exchange = view.receipt || (history.includes(frame.receipt) ? frame.receipt :
        (!state.compose && !chat?.incoming) || chat?.blocked ? latest : null);
      const index = history.indexOf(exchange);
      const event = id==='decision' && a.due.find(v => a.stories[v.id][0] === view.title);
      const at = exchange?.at ?? event?.due ?? d.tick;
      const move = line => () => { frame.receipt = line; state.compose = !line; H.refresh(); };
      const who = Object.values(d.people).find(p=>p.name===view.title);
      const partner = chat?.partner || view.sender;
      const face = (l,y,n) => who ? person(who,l,y,n) : sprite(id==='dm'||partner?'heart':'edit',l+n/5,y+n/5,n*.6);
      const heading = view.sender ? view.sender + ' / ' + view.title : view.title;
      let out = ui.phone(8,32,330,201,id==='decision'?'MESSAGES':'DIRECT MESSAGES',stamp(at))+
        face(14,50,20)+fit(cut(heading,26),38,52,200,16,'#fff')+B(12,73,322,1,'rgba(255,255,255,.18)');
      if (history.length) {
        const pos = index < 0 ? history.length : index;
        out += btn('<',246,50,26,20,pos ? move(history[pos-1]) : null)+
          center(index < 0 ? 'NEW' : (index+1)+'/'+history.length,272,50,34,20,7,muted)+
          btn('>',306,50,26,20,pos<history.length-1 ? move(history[pos+1]) : null);
      }
      if (exchange) {
        let y = 78;
        if (exchange.prompt) { out += face(14,y,16)+bubble(exchange.prompt,34,y,277,38,false,7); y += 42; }
        out += bubble(exchange.sent,84,y,246,19,true,7); y += 23;
        out += face(14,y,16)+bubble(exchange.reply,34,y,277,38,false,7);
        const invite = rows.find(row => row.invite);
        if (chat?.blocked || exchange.detail) out += center(chat?.blocked || exchange.detail,12,182,322,12,7,gold);
        if (chat && !chat.blocked) {
          out += btn(chat.incoming?'NEW MESSAGE':'KEEP CHATTING',14,197,156,30,move(null),'j-primary');
          out += invite ? act(invite,176,197,156,30,'j-tab',invite.disabled?'ASKED THIS WEEK':'ASK OUT') :
            chat.partner ? btn('DATE IDEAS',176,197,156,30,nav('dateIdeas')) : act(rows[rows.length-1],176,197,156,30);
        } else if (rows.length) rows.forEach((row,i) => { out += act(row,14+i*160,197,rows.length===1?318:156,30,'j-primary'); });
      } else {
        out += face(14,80,18)+bubble(view.note,36,78,274,48)+
          right(chat?'TEXTS ARE FREE':event?'CHOOSE A REPLY':'',100,132,230,12,7,green);
        const replies = chat?.partner ? rows.filter(r=>r.label!=='RELATIONSHIPS') : rows;
        replies.forEach((r,i) => {
          const option = event ? {...r,detail:(r.time?'1 TIME':r.cost?'0 TIME':'FREE')+' / '+r.detail} : r;
          const n = replies.length, h = n>3 ? 18 : n>2 ? 24 : 28, y = 146+i*(h+2);
          out += option.detail==='FREE' ? act(option,96,y,236,h,'j-tab') :
            tile(option,96,y,236,h,fit(option.label,7,1,222,h>20?11:h-2,option.disabled?muted:'#fff')+
              (h>20?small(option.detail,7,h-11,222,10,option.disabled?red:green):''),'j-tab');
        });
      }
      // What a reply costs, beside the phone.
      const freeReply = event && rows.every(row=>!row.time && !row.cost);
      out += B(344,32,128,201)+center(event?'REPLY COSTS':'CHAT',344,34,128,13,8,gold)+
        paragraph(freeReply?'These replies are free, even with no time left.':event?'Check the time and cost before you commit.':
          'Texts are free. Good talks build the bond.',350,52,118,4,7,muted)+
        ui.pips(x.time,7,352,112)+center(x.time+' OF 7 BLOCKS FREE',344,122,128,12,7,'#fff');
      if (who) out += person(who,378,140,60)+center(cut(who.name,14),344,200,128,12,7,gold)+(who.bond!=null?bar(360,215,96,4,who.bond):'');
      else if (partner && dating) out+=gauge('HARMONY',s.romance.harmony,353,148,110)+
        gauge('STRESS',d.stress,353,175,110,true)+btn('DATING',350,200,116,27,nav('romance'));
      return screen(id==='decision'?'MESSAGES':'DIRECT MESSAGES',out);
    }
    if (id === 'readMessage') {
      const v = view.entry;
      let out = B(8,32,464,201,dark)+sprite(v?.photo?'cup':'edit',19,44,22)+
        fit(view.title,54,44,320,21,gold)+right(v?stamp(v.at):week,371,44,90,21,8,muted)+
        bubble(view.body,19,77,383,89);
      if (v) out += btn('CONTACTS',325,190,135,31,nav('contacts'),'j-primary')+
        btn('CALENDAR',188,190,131,31,nav('calendar'));
      return screen(v?'MESSAGES':view.title,out,v?footer:'');
    }

    if (id === 'contacts') {
      const people = Object.values(d.people).sort((p,q)=>Number(q.active)-Number(p.active)||q.bond-p.bond);
      const page = last(id,people,4);
      let out = B(8,32,165,201)+fit('INNER CIRCLE',18,39,144,17,gold);
      const inner = [[d.coach,t.coach,'STAFF'],['FAMILY',d.family,'FAMILY'],[dating?s.romance.name:'SNAPGRAM',dating?s.romance.harmony:null,'DIRECT MSG']];
      inner.forEach(([label,n,kind],i) => {
        const icon = i===0?person({name:d.coach},6,7,34,true):sprite(i===1?'home':'heart',10,12,25);
        out +=tile(rows[i],15,62+i*55,151,50,icon+fit(label,43,5,101,16)+small(kind+(n!=null?'  '+n:''),43,22,100,14,muted)+
          (n!=null ? bar(43,38,98,4,n) : ''),'j-tab');
      });
      page.slice.forEach((p,i) => {
        const memory = p.memory ? stamp(p.last)+'  '+p.memory : 'First practice together';
        const bond = p.bond>=60 ? green : p.bond<30 ? red : gold;
        out += tile(rows[3+page.offset+i],178,32+i*51,294,48,
          person(p,5,4,39,/staff/i.test(p.kind))+fit(p.pos+'  '+p.name,50,3,150,14)+
          small(a.rank(p)+(p.active?'':' / PAST'),50,16,148,14,bond)+
          small(cut(memory,33),50,30,230,14)+right(p.bond,232,4,53,14,8,bond)+bar(206,21,77,5,p.bond,100,bond));
      });
      return screen('CONTACTS',out,footer+page.controls(246,237));
    }
    if (id === 'coaches') {
      let out = '';
      [d.coach,d.assistant].forEach((coach,i) => {
        const left = 8+i*235, n = i?t.coord:t.coach;
        out += body(left,32,229,152,i?(d.unit==='DC'?'DEFENSE':'OFFENSE'):'HEAD COACH')+
          person({name:coach},left+10,60,56,true)+fit(coach,left+75,60,142,20)+small(rows[i].detail,left+75,82,142,15)+
          gauge('TRUST',n,left+75,102,142)+act(rows[i],left+9,140,211,34,'j-tab','MEET '+(i?d.unit:'HC'));
      });
      out+= choice(rows[2],8,189,229,44)+choice(rows[3],243,189,229,44);
      return screen('COACHES',out);
    }
    if (['teammate','headMeeting','coordMeeting','family','romance','breakup','dateIdeas','textFirst','gestures'].includes(id)) {
      const family = id==='family', meet = /Meeting/.test(id), friend = id==='teammate';
      const p = friend ? d.people[a.contact] || Object.values(d.people).find(p=>p.active) : {name:view.title};
      const n = family ? d.family : friend ? p?.bond : meet ? (id==='headMeeting'?t.coach:t.coord) : dating ? s.romance.harmony : null;
      const title = family ? 'FAMILY' : friend ? 'TEAMMATE' : meet ? 'MEETING' : view.title;
      const caption = family ? d.origin || 'Choose a background' : friend ? p?.memory || 'First day together' : view.note;
      const img = family||(!meet&&!friend) ? sprite(family?'home':'heart',64,48,57) : person(p||{name:''},59,38,68,meet);
      const partnerMenu = dating && !family && !meet && !friend;
      let out = B(8,32,171,201)+img+center(family?'HOME':partnerMenu?d.partner:view.title,15,111,157,17,8,gold);
      if (n!=null) out+=gauge(meet?'TRUST':dating&&!family&&!friend?'HARMONY':'BOND',n,19,133,148);
      if (friend && p) out+=small(a.rank(p)+' / '+p.kind,18,157,150,17,green);
      out+=paragraph(caption,18,friend?179:160,151,3,7,muted);
      if (partnerMenu && id!=='breakup') out+=gauge('STRESS',d.stress,19,207,148,true);
      const list = id==='romance' && dating ? rows.map(r=>r.label==='SEND A TEXT' ?
        {...r,label:a.incoming?'REPLY TO '+d.partner:'OPEN CHAT',detail:a.incoming?cut(a.incoming.text,37):r.detail} : r) : rows;
      const options = choices(list,184,32,288,id,5,37);
      return screen(title,out+options.html,footer+options.foot);
    }
    if (id === 'snapgram') {
      const page = last(id,d.posts,2);
      let out = B(8,32,173,201,dark)+portrait(x,15,39,44)+fit(name,65,39,108,16,gold)+
        fit(d.fans.toLocaleString('en-US'),65,55,108,15)+small('FOLLOWERS',65,69,107,12)+
        small('FAME '+Math.round(s.clout || 0)+'   REP '+d.rep,18,87,151,14,green);
      for(let i=1;i<4;i++) out+=choice(rows[i],14,105+(i-1)*42,161,38);
      page.slice.forEach((post,i)=>{
        const y=32+i*102, own=post.author==='YOU';
        const who = own?name:post.author;
        const comment = post.comment || (own ? 'Your post' : post.reacted ? 'You liked this' : 'Tap to like');
        out+=tile({go:()=>{post.reacted=!post.reacted;H.save();H.refresh();}},186,y,286,98,
          sprite(own?'helmet':'fans',9,5,22)+fit(who,37,5,186,18,gold)+right(stamp(post.at),222,5,52,18,7,muted)+
          paragraph(post.text,10,31,265,3)+B(10,72,264,1,lilac)+
          sprite('heart',10,79,12)+small(comment,29,77,194,16,post.reacted?green:muted)+
          right(post.reacted?'LIKED':'LIKE',228,77,46,16,7,post.reacted?green:gold));
      });
      if (page.slice.length<2) out+=body(186,134,286,99,'DIRECT MESSAGES')+
        paragraph(dating?'Catch up with '+s.romance.name+'.':'Reply to a story to start a conversation.',195,161,262,2,8,muted)+
        act(rows[0],195,196,268,30,'j-primary','OPEN DMS');
      return screen('SNAPGRAM',out,footer+page.controls(251,237)+(page.slice.length>1?act(rows[0],154,237,88,28,'j-tab','DMS'):''));
    }
    if (id === 'media') {
      const team=H.ui.team(x), lead=x.j.covers?.[0]||s.feed?.[0];
      let out=B(8,32,218,201,dark)+H.ui.logo(team.uid,17,43,39,!!x.pro)+fit(team.name,65,42,151,19,gold)+
        small(name+' / '+x.pos,65,62,151,17)+fit(lead?.title || lead?.who || 'THE BEAT',18,98,199,18,green)+
        paragraph(lead?.detail || lead?.t || d.posts[0]?.text || 'Preseason under way.',18,120,198,5)+
        btn(x.setup?'SNAPGRAM':'NEWS ARCHIVE',18,192,197,32,nav(x.setup?'snapgram':'news'),'j-primary')+B(231,32,241,201,pane)+
        fit('PRESS ROOM',242,37,120,15,gold)+right('REP '+d.rep,367,37,94,15,8,muted);
      rows.forEach((r,i)=>{out+=choice(r,239,58+i*43,225,39);});
      return screen('NEWS',out);
    }
    if (id === 'photo') {
      const v=view.entry;
      const art=v?.player?portrait({...x,s:v.player,pos:v.player.position},20,45,146):sprite('cup',47,76,86);
      return screen('PHOTO ALBUM',B(8,32,172,201)+art+center(v?'WEEK '+(v.at+1):'NO PHOTOS YET',14,198,160,23,8,gold)+
        B(185,32,287,201,pane)+fit(view.title,196,49,261,21,gold)+paragraph(view.body||view.note,196,81,261,6)+
        btn(v?'ALBUM':'VISIT HOME',196,187,262,33,nav(v?'memories':'family'),'j-primary'));
    }
    if (id === 'memories') {
      const photos = d.journal.filter(v=>v.photo), page = last(id,photos,4);
      let out='';
      page.slice.forEach((p,i) => {
        const pic = p.player ? portrait({...x,s:p.player,pos:p.player.position},9,10,61) : sprite('cup',12,14,54);
        out+=tile(rows[page.offset+i],8+i%2*235,32+Math.floor(i/2)*102,229,98,
          pic+center(stamp(p.at),6,74,66,15,8,gold)+fit(p.title,78,9,142,17)+paragraph(p.text,78,32,141,4,7,muted));
      });
      if (!photos.length) out+=B(8,32,464,201)+portrait(x,41,63,124)+fit('NO PHOTOS YET',191,68,257,19,gold)+
        paragraph('Big games, new teammates and off-field milestones appear here.',191,95,255,4,8,muted)+
        act(rows[0],191,163,185,33,'j-primary','VISIT HOME');
      return screen('PHOTO ALBUM',out,footer+page.controls(249,237));
    }
    if (id === 'calendar') {
      const jobs=d.contracts.filter(c=>!c.done), head=dating?3:2;
      let out = body(8,32,189,201,week)+small(x.time+' FREE BLOCKS',18,57,167,14)+
        fit(x.setup?'SENIOR SEASON':jobs.length?jobs.length+' SPONSOR JOBS':'NO JOBS DUE',18,81,169,16,jobs.length?gold:green);
      for(let i=0;i<head;i++) out+=choice(rows[i],15,101+i*43,175,39);
      out+=B(202,32,270,201,pane)+fit('OPTIONAL PLANS',211,37,246,16,gold);
      const opts=choices(rows.slice(head),209,58,256,id,4,39);
      return screen('CALENDAR',out+opts.html,footer+opts.foot+btn('MOOD',153,237,82,28,nav('mood'),'j-quiet'));
    }

    const deals = x.pro?'ENDORSEMENTS':'NIL DEALS';
    const icons = {shoes:'jacket',console:'gamepad_any',film:'details',dog:'heart',gym:'training',
      trophy:'jacket',car:'spanner',loft:'home',coupe:'spanner',house:'home',clinic:'training',villa:'home'};
    const activity = {console:'Game night',dog:'Walk the dog',gym:'Home workout',car:'Road trip',
      coupe:'Road trip + event',loft:'New neighbors'};
    const rate = n=>cash(n)+'/WK';
    const financeNav = (label,target) => btn(label,329,237,141,28,nav(target));
    if (id==='lifestyle' || id==='banking') {
      const banking = id==='banking';
      const worth = owned.reduce((n,k)=>n+a.resale(k),funds);
      const auto = (s.deals||[]).reduce((n,c)=>n+c.pay,0);
      const jobs = d.contracts.filter(c=>!c.done);
      const pending = d.contracts.reduce((n,c)=>n+c.pay*(c.left-Number(c.done)),0);
      const label = (v,n,y,ink) => fit(v,19,y,111,17,muted)+right(cash(n),132,y,101,17,8,ink);
      let out = B(8,32,236,201,dark)+sprite('credit',19,42,23)+small('AVAILABLE CASH',52,40,178,13,gold)+
        T(cash(funds),52,56,179,23,13)+B(19,84,213,1,lilac)+
        label('NET WORTH',worth,92)+label('AUTO PAY / WK',auto,114,green)+
        label('JOBS DUE',a.forecast,136,gold)+label('BILLS / WK',a.bills,158,a.bills?red:muted)+
        B(19,182,213,1,lilac);
      if (!banking) {
        out+=act(rows[0],18,192,215,31,'j-tab','BANKING')+
          body(249,32,223,79,deals)+right(d.contracts.length+'/2',399,36,60,15,8,green)+
          small(jobs.length?jobs.length+' due / '+cash(a.forecast)+' to earn':d.contracts.length?'All appearances complete':'No active appearances',259,55,202,15)+
          act(rows[1],258,75,205,30,'j-primary',jobs.length?'VIEW JOBS':'VIEW DEALS');
        [[2,'store','MARKET'],[3,'home','MY STUFF']].forEach(([i,icon,label],k)=>{
          out+=tile(rows[i],249+113*k,116,110,76,sprite(icon,41,8,28)+center(label,3,39,104,16)+
            center(i===3?owned.length+' OWNED':x.pro?'PRO SHOP':'COLLEGE',3,54,104,14,7,green),'j-tab');
        });
        out+=act(rows[4],249,197,223,36,'j-tab','PLAN ACTIVITIES');
        return screen('LIFESTYLE',out,'');
      }
      out+=act(rows[3],18,192,215,31,'j-primary')+
        body(249,32,223,201,'CAREER ACCOUNT')+
        small('EARNED',260,59,80,16)+right(cash(d.income),341,59,119,16,8,green)+
        small('SPENT',260,79,80,16)+right(cash(d.paid),341,79,119,16,8,red)+
        B(260,103,199,1,lilac)+fit('REMAINING PAY',260,111,198,16,gold)+
        small('Automatic',260,133,87,16)+right(cash((s.deals||[]).reduce((n,c)=>n+c.pay*c.weeks,0)),347,133,113,16)+
        small('If delivered',260,153,87,16)+right(cash(pending),347,153,113,16)+
        act(rows[1],258,192,107,31,'j-tab',deals)+act(rows[2],370,192,93,31);
      return screen('BANKING',out,financeNav('LIFESTYLE','lifestyle'));
    }
    if (id==='statement') {
      const page=last(id,d.ledger,6);
      let out = B(8,32,464,201)+fit('TRANSACTIONS',19,39,220,16,gold)+right(cash(funds)+' CASH',245,39,216,16,8,green);
      page.slice.forEach((v,i)=>{
        let y=62+i*28;
        out+=B(14,y,452,26,i%2?dark:pane)+small(stamp(v.at),19,y,51,26)+fit(v.label,74,y,230,26)+
          right((v.amount>=0?'+':'-')+cash(Math.abs(v.amount)),309,y,149,26,8,v.amount>=0?green:red);
      });
      if (!d.ledger.length) out+=center('NO TRANSACTIONS YET',20,91,440,24,9,muted)+act(rows[0],143,139,194,36,'j-primary');
      return screen('STATEMENT',out,page.controls(196,237)+financeNav('BANKING','banking'));
    }
    if (id==='marketplace' || id==='inventory') {
      const mine = id==='inventory';
      const keys=mine?owned:Object.keys(products).filter(k=>!products[k][6]||x.pro);
      const cats=[['ALL',keys],['GEAR',['shoes','console','film','dog','gym','trophy','clinic']],
        ['HOMES',['loft','house','villa']],['CARS',['car','coupe']]];
      const filter=id+'Filter';
      const selected=state[filter]||0;
      const list=keys.filter(k=>cats[selected][1].includes(k));
      const page=last(id+selected,list,6);
      let out=B(8,32,464,35,dark)+right(cash(funds),312,34,150,29,10,green);
      cats.forEach(([label],i)=>{
        out+=btn(label,12+i*74,35,70,28,()=>{state[filter]=i;H.refresh();},selected===i?'j-selected':'j-flat');
      });
      page.slice.forEach((k,i)=>{
        const b=products[k], have=d.inventory[k], can=funds>=b[2];
        const l=8+i%3*156, y=71+Math.floor(i/3)*83;
        out+=tile(rows[keys.indexOf(k)],l,y,152,79,
          sprite(icons[k],9,10,28)+fit(b[0],8,43,135,14)+
          small(b[1].toUpperCase(),46,8,98,13,muted)+fit(have?'OWNED':cash(b[2]),46,22,98,15,have?green:can?gold:red)+
          small(mine?'Sell '+cash(a.resale(k)):b[3]?rate(b[3])+' upkeep':'No upkeep',8,59,135,14),'j-tab');
      });
      if (!list.length) {
        out+=B(8,71,464,162)+sprite('store',48,108,62)+fit(mine?'NOTHING OWNED':'NO ITEMS',137,95,319,19,gold)+
          paragraph(mine?'Find something for your downtime. Check weekly upkeep before buying.':'Try another category.',137,119,309,3,8,muted);
        if (mine) out+=btn('SHOP NOW',137,175,159,35,nav('marketplace'),'j-primary');
      }
      return screen(mine?'MY STUFF':'MARKETPLACE',out,page.controls(200,237)+
        financeNav(mine?'MARKETPLACE':'MY STUFF',mine?'marketplace':'inventory'));
    }
    if (id==='purchase') {
      const k=a.product,b=products[k],have=!!d.inventory[k],delta=have?a.resale(k):-b[2];
      const out=B(8,32,194,201,dark)+center(b[1].toUpperCase(),16,39,178,18,8,muted)+
        sprite(icons[k],76,67,57)+center(b[0],16,135,178,19,10,gold)+
        center(have?'OWNED / ACTIVE':'PREVIEW',16,156,178,16,8,green)+
        paragraph(b[4],20,184,171,3)+B(207,32,265,201)+
        fit(have?'CONFIRM SALE':'CONFIRM PURCHASE',218,40,239,18,gold)+
        small('CASH',218,65,106,15)+right(cash(funds),329,65,130,15)+
        small(have?'SALE (65%)':'PRICE',218,85,106,15)+right(cash(Math.abs(delta)),329,85,130,15)+
        B(218,105,241,1,lilac)+fit(funds+delta<0?'SHORT BY':'CASH AFTER',218,110,106,17)+
        right(cash(Math.abs(funds+delta)),329,110,130,17,9,funds+delta<0?red:green)+
        small('UPKEEP',218,133,106,15)+right(rate(b[3]),329,133,130,15,8,b[3]?gold:muted)+
        small(activity[k]?'Unlocks '+activity[k]:'Weekly effect while owned',218,157,241,16,green)+
        btn('CANCEL',216,188,79,34,H.back)+act(rows[0],300,188,163,34,'j-primary',rows[0].disabled?'LOW CASH':rows[0].label);
      return screen('ITEM DETAILS',out,act(rows[1],252,237,104,28)+act(rows[2],361,237,109,28));
    }
    const logoNames = ['ball','fans','gamepad_any','spanner','jacket','cup'];
    if (id==='nil') {
      const page=last('nil',rows,6);
      let out=B(8,32,464,26,dark)+fit('FAME '+Math.round(s.clout||0),18,36,108,17)+
        fit('REP '+d.rep,131,36,114,17,green)+right(d.contracts.length+' / 2 SIGNED',247,36,213,17,8,gold);
      page.slice.forEach((row,n) => {
        const i=page.offset+n,b=a.catalog[i],auto=!b?s.deals[i-a.catalog.length]:null;
        const c=a.deal(d,i), lock=!c&&!auto&&a.offer(x,d,i);
        const pay=auto?.pay??c?.pay??a.quote(s,d,b), weeks=auto?.weeks??c?.left??b[3];
        const status=auto?'AUTO':c?c.done?'PAID':'DUE':lock?'LOCKED':'OPEN';
        const detail=auto?'Agent handles appearances':lock?lock:b[1]+' / '+b[6]+' time';
        out+=tile(row,8+n%2*235,62+Math.floor(n/2)*58,229,55,
          sprite(logoNames[i]||'credit',4,7,19)+fit(row.label,26,3,149,16)+right(status,176,3,46,16,7,lock?red:c?gold:green)+
          small(rate(pay)+' x '+weeks+'  /  '+cash(pay*weeks),33,19,188,16,gold)+small(detail,9,36,210,14),c?'j-selected':lock?'j-flat':'j-tab');
      });
      return screen(deals,out,page.controls(196,237)+financeNav('BANKING','banking'));
    }
    if (id==='contract') {
      const i=a.sponsor,b=a.catalog[i],c=a.deal(d,i),lock=!c&&a.offer(x,d,i);
      const pay=c?c.pay:a.quote(s,d,b),weeks=c?c.left:b[3];
      let out=B(8,32,197,201,dark)+sprite(logoNames[i],82,45,47)+center(b[0],16,105,181,19,10,gold)+
        center(rate(pay),16,130,181,19,10)+center(weeks+' WEEKS  /  '+cash(pay*weeks),16,153,181,16,8,green)+
        center(c?'SIGNED':lock?'LOCKED':'AVAILABLE',16,194,181,20,9,lock?red:gold)+
        body(210,32,262,201,'WEEKLY COMMITMENT')+
        fit(b[1],221,60,240,17)+small(b[6]+' time / first job due on signing',221,80,241,15)+
        fit('FAME '+Math.round(s.clout||0)+' / '+b[4],221,107,112,16)+fit('REP '+d.rep+' / '+b[5],339,107,120,16)+
        small(c?'MISSES  '+c.misses+' / 2':'Two misses end the deal',221,131,240,16,gold)+
        fit(lock || (c&&c.done?'Paid this week':c&&x.time<b[6]?'Not enough free time':rows[0].detail),221,154,241,16,lock?red:green)+
        act(rows[0],220,186,242,36,'j-primary',c&&c.done?'DELIVERED':rows[0].label);
      return screen(deals,out,(c?act(rows[1],154,237,124,28):'')+
        act(rows[rows.length-2],282,237,85,28)+act(rows[rows.length-1],371,237,99,28));
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
