/* Career Lab: off-field life. The Journey shell owns the debug gate,
 * controller, save slot, clock and week boundary. No background timers.
 * Cash, dating, grades and the head coach are shared with Career Life.
 */
(function (root) {
  'use strict';
  var H = root && root.RBC27Journey;
  if (!H) return;
  var love = H.relationships;
  var clamp = (n, max = 100) => Math.max(0, Math.min(max, n));
  var cash = n => '$' + Math.round(n).toLocaleString('en-US');
  var inc = n => (n > 0 ? '+' : '') + n;
  var avg = (list, fallback) => list.length ? Math.round(list.reduce((a,b) => a + b, 0) / list.length) : fallback;
  var hash = text => Array.from(String(text)).reduce((h,c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  var pick = (list, seed) => list[hash(seed) % list.length];
  var live = x => x && x.m && !x.preview && !x.setup && !x.pro;
  var dating = s => s.romance && s.romance.status === 'dating';
  var contexts = new WeakMap();
  var athletes = new WeakMap();
  var item = (label, detail, go, disabled) => ({label, detail, go, disabled: !!disabled});
  var link = (label, detail, page) => item(label, detail, () => H.open(page));
  var panel = (title,note,items) => ({title,note,items});
  var styles = ['PLAYERS COACH','DEVELOPER','DISCIPLINARIAN','TACTICIAN','TRADITIONALIST','MOTIVATOR','RECRUITER','WIN NOW'];
  var temper = ['Film junkie','Social butterfly','Competitor','Quiet leader','Joker'];
  var origins = [
    ['SMALL TOWN','Everybody knows you. Family +20',{family:20}],
    ['WALK-ON','Earn every snap. Drive +20',{drive:20}],
    ['FIRST IN COLLEGE','Study habits. GPA +0.3',{gpa:0.3}],
    ['FORMER PRO PARENT','A famous name. Fame +12, stress +8',{clout:12,stress:8}],
    ['MILITARY FAMILY','Ready to move. Focus +12',{focus:12}],
    ['FOOTBALL FAMILY','Read schemes. Staff trust +8',{coord:8}],
    ['LATE BLOOMER','Found your game. Confidence +15',{belief:15}],
    ['MULTI-SPORT','Know the locker room. Team +10',{team:10}]
  ];
  function social(s) {
    var j = s.journey || (s.journey = {});
    if (!s.romance) s.romance = {status:'single',name:'',harmony:50};
    if (!j.social) j.social = {
      tick:0, hc:50, coord:45, team:50, family:60, belief:58, joy:65, drive:64, stress:28,
      fans:120 + Math.round((s.clout || 0) * 20), rep:50, income:0, paid:0,
      inventory:{}, contracts:[], journal:[], ledger:[],
      posts:[{at:0,author:'@THEBEAT',text:'New faces in camp. Who earns the first start?'}],
      stories:[{id:'invite',due:0}], arcs:{},
      people:{}, used:{}, crush:{}, timers:{}, lastCall:0, lastScore:0, lastGame:'',
      partner:dating(s) ? s.romance.name : '', away:false
    };
    return j.social;
  }
  function note(d, title, text, photo) {
    // Only incoming news gets a badge. A purchase receipt or an outgoing
    // message is already known to the player. Old saves start as read.
    var entry = {at:d.tick,title,text,photo:!!photo,read:!(
      ['BROKEN PROMISE','MISSED BIRTHDAY','MOVING ON','NEW LOCKER ROOM'].includes(title) ||
      /Missed appearance|Deal cancelled|Sold to avoid|Appreciate you|We should talk|Contract ended/.test(text)
    )};
    if (photo) {
      var s = athletes.get(d), b = s?.journey?.build;
      if (s) {
        // Save selections only. The album draws the original game sprites
        // again, so a later haircut or equipment swap won't change history.
        entry.player = {position:s.position,skin:s.skin,faceX:s.faceX,faceY:s.faceY,
          journey:{build:{number:b?.number,look:b?.look && Object.assign({},b.look)}},
          gear:s.gear && JSON.parse(JSON.stringify(s.gear))};
      }
    }
    d.journal.unshift(entry);
    d.journal.length = Math.min(d.journal.length,70);
  }
  function bind(x) {
    contexts.set(x.s,x);
    var d = social(x.s);
    athletes.set(d,x.s);
    // The high-school form and the signed athlete have different native
    // fields. Apply the background to the signed athlete exactly once.
    if (!x.setup && d.pendingOrigin) {
      var e = origins.find(row => row[0] === d.origin);
      delete d.pendingOrigin;
      if (e) effect(x,e[2]);
    }
    if (live(x) && Number.isFinite(Number(x.m.gmlrelationship_boss))) d.hc = clamp(Number(x.m.gmlrelationship_boss));
    return d;
  }
  function context(s) {
    var x = contexts.get(s);
    if (x) return x;
    var m = root.RBC27 && root.RBC27.master && root.RBC27.master();
    return {s,m,preview:!m || !root.RBC27Career || root.RBC27Career.state(m) !== s};
  }
  function page(name,draw) {
    H.page(name,function (x) {
      var d = bind(x);
      checkStories(x,d);
      sync(x,d);
      var model = draw(x,d,x.s);
      // Keep mechanics and save mutations here. A page may also be consumed
      // without a renderer (simulation tests, diagnostic tools).
      var incoming = currentText(d);
      return H.phoneRender?.(name,x,d,model,{
        mood:mood(x.s), trust:trust(x.s), rank, contact, stories,
        due:due(d), invites:decisions(d), incoming, reply:() => openPartner(x,d,incoming),
        catalog:catalog(x,d), sponsor, products, product, owned:owned(d),
        bills:bills(d), forecast:forecast(d), resale, quote, offer, deal, cash, inc, hash
      }) || model;
    });
  }
  function teamKey(x) {
    if (x.pro) return 'PRO/' + x.pro.club;
    if (x.setup) return 'HS';
    return 'TEAM/' + (x.m && x.m.gmlmyteam_id || x.s.school || 'demo');
  }
  // Real roster identities survive position changes. Keep past teammates
  // reachable, but never count them toward the new school's trust.
  function sync(x,d) {
    var team = teamKey(x), key = '2/' + team + '/' + x.key + '/' + x.pos;
    if (d.roster === key) return;
    d.roster = key;
    var defense = /^(DL|LB|CB|S|DB|DE|DT)$/.test(x.pos);
    var unit = defense ? 'DC' : 'OC', hc, coord, roster = [];
    var C = root.RBC27Career, coaches = root.RBC27Coaches, m = x.m;
    if (live(x) && C) {
      if (coaches && coaches.staff && coaches.person && C.exists(m.gmlmyteam)) {
        var staff = coaches.staff(m.gmlmyteam), boss = coaches.person(m.gmlmyteam);
        hc = boss && boss.n;
        coord = staff && staff[unit] && staff[unit].n;
      }
      hc = hc || m.gmllname_coach;
      if (root.ds_list_size && m.gmlroster != null) {
        for (var i = 0; i < root.ds_list_size(m.gmlroster); i++) {
          var p = root.ds_list_find_value(m.gmlroster,i);
          if (!C.exists(p) || p === x.p) continue;
          var name = ((C.get(p,'fname') || '') + ' ' + (C.get(p,'lname') || '')).trim();
          var pos = C.get(p,'rb_depth_pos') || ['','QB','RB','TE','WR','OL','DL','LB','DB','S','K'][Number(C.get(p,'position'))];
          if (name) roster.push([name,pos || 'ATH',C.get(p,'rb_dynasty_id'),
            ['skin','face_x','face_y','face_set'].map(k => Number(C.get(p,k)) || 0)]);
        }
      }
    }
    if (x.pro && !x.preview) {
      var pros = root.RBC27ProLeague?.state()?.teams?.[x.pro.club] || [];
      pros.forEach(p => {
        if (p && p.name && p !== x.pro.player && p.id !== x.pro.player?.id)
          roster.push([p.name,p.pos,'pro/' + p.id]);
      });
    }
    if (!roster.length) {
      var fallback = ['T. Reed','D. Woods','E. Kim','A. Brooks','J. Hall','M. Bell'];
      ['QB','WR','RB','LB','DB',x.pos || 'QB'].forEach((pos,i) => roster.push([fallback[(i + hash(team)) % fallback.length],pos]));
    }
    hc = hc || pick(['C. Carter','S. Vaughn','J. Rivers','D. Moore'],team);
    coord = coord || pick(['A. Ross','B. Young','T. Cruz','D. Allen'],team+unit);
    var firstSigning = d.club === 'HS' && !x.setup;
    if (d.club && d.club !== team && !firstSigning) {
      if (dating(x.s)) d.away = true;
      d.coord = 45;
      d.team = d.origin === 'MILITARY FAMILY' ? 55 : 42;
      d.stress = clamp(d.stress + (d.origin === 'MILITARY FAMILY' ? 0 : 8));
      note(d,'NEW LOCKER ROOM','Keep in touch through Contacts. Chemistry starts over.',true);
    }
    if (d.coach && hc !== d.coach) archive(d,d.coach,'HC',d.hc);
    if (d.assistant && coord !== d.assistant && !firstSigning) {
      archive(d,d.assistant,d.unit,d.coord);
      d.coord = 45;
    }
    d.club = team; d.coach = hc; d.assistant = coord; d.unit = unit;
    Object.values(d.people).forEach(p => { p.active = false; });
    roster.forEach(([name,pos,id,face]) => {
      var key = 'p:' + (id || team + name);
      var p = d.people[key] || (d.people[key] = {name,bond:pos === x.pos ? 22 : 35 + hash(name) % 16,
        kind:pick(temper,name),chem:35,last:d.tick,memory:''});
      p.pos = pos; p.active = true;
      if (face) p.face = face;
    });
  }
  function archive(d,name,pos,bond) {
    d.people['staff:' + name] = {name,pos,bond,active:false,kind:'Former staff',memory:'Remember your first practice?',last:d.tick,chem:0};
  }
  function active(d) { return Object.values(d.people).filter(p => p.active); }
  function coachStyle(s) {
    var d = social(s);
    return {hc:pick(styles,d.coach || 'HC'),coord:pick(styles,d.assistant || 'OC')};
  }
  function trust(s) {
    var d = social(s), list = active(d);
    var chemistry = avg(list.map(p => p.chem),40);
    var team = Math.round(d.team * .6 + avg(list.map(p => p.bond),d.team) * .3 + chemistry * .1);
    return {coach:d.hc,coord:d.coord,team,chemistry};
  }
  function mood(s) {
    var d = social(s), t = trust(s);
    var belonging = avg([t.coach,t.coord,t.team,d.family].concat(dating(s) ? [s.romance.harmony,s.romance.harmony] : []),50);
    var joy = Math.round((d.joy * 2 + belonging) / 3);
    var confidence = clamp(Math.round(d.belief + (Number(s.form) || 0) * .65));
    var focus = Math.round(s.focus == null ? 70 : s.focus);
    var morale = avg([joy,confidence,100 - d.stress,d.drive,focus,belonging],50);
    var state = d.timers.heart > d.tick ? 'HEARTBROKEN' : d.stress > 72 ? 'BURNED OUT' :
      d.tick - d.lastCall > 5 && d.family < 55 ? 'HOMESICK' : d.timers.hot > d.tick ? 'ON FIRE' :
      d.timers.chip > d.tick ? 'CHIP ON SHOULDER' : morale >= 82 ? 'LOCKED IN' :
      s.clout >= 80 ? 'BIG MAN ON CAMPUS' : t.coach < 40 ? 'SOMETHING TO PROVE' : 'STEADY';
    var bonus = morale >= 90 ? 4 : morale >= 75 ? 2 : morale >= 50 ? 0 : morale >= 35 ? -2 : morale >= 20 ? -4 : -6;
    return {morale,bonus,state,joy,confidence,stress:d.stress,drive:d.drive,focus,belonging};
  }
  H.trust = x => {
    bind(x);
    var t = trust(x.s);
    return {hc:t.coach, coordinator:t.coord, team:t.team, chemistry:t.chemistry};
  };
  H.mood = x => { bind(x); return mood(x.s).morale; };

  function bank(s,d,amount,label,earned) {
    var actual = Math.max(-(s.money || 0),Math.round(amount));
    s.money = (s.money || 0) + actual;
    if (earned && actual > 0) d.income += actual;
    if (actual < 0) d.paid -= actual;
    d.ledger.unshift({label,amount:actual,at:d.tick});
    d.ledger.length = Math.min(40,d.ledger.length);
    d.balance = s.money;
  }
  function reconcile(s,d) {
    // Pick up purchases and income from the existing gear and sponsor screens.
    var money = s.money || 0;
    if (d.balance != null && money !== d.balance) {
      var change = money - d.balance;
      s.money = d.balance;
      bank(s,d,change,change < 0 ? 'OTHER PURCHASE' : 'OTHER INCOME',change > 0);
    }
    d.balance = money;
  }
  function effect(x,e,label) {
    var s = x.s, d = bind(x), W = root.RBC27CareerWeek;
    if (label) {
      var changes = {stress:'stress',joy:'joy',belief:'confidence',focus:'focus',drive:'drive',
        team:'team',hc:'HC',coord:'staff',family:'family',harmony:'harmony'};
      var change = Object.keys(changes).find(k => e[k]);
      if (change) {
        var causes = d.causes || (d.causes = []);
        causes.unshift(label + ' / ' + changes[change] + ' ' + inc(e[change]));
        causes.length = Math.min(causes.length,4);
      }
    }
    reconcile(s,d);
    ['team','coord','family','joy','drive','belief','stress','rep'].forEach(k => {
      if (e[k]) d[k] = clamp(d[k] + e[k]);
    });
    if (e.hc) {
      if (live(x) && W && W.applyNative) {
        W.applyNative(x.m,{coach:e.hc});
        d.hc = x.m.gmlrelationship_boss;
      } else d.hc = clamp(d.hc + e.hc);
    }
    if (e.fans) d.fans = Math.max(0,d.fans + e.fans);
    if (e.money) bank(s,d,e.money,label,e.money > 0);
    if (e.focus) s.focus = clamp((s.focus == null ? 70 : s.focus) + e.focus);
    if (e.gpa && !x.pro) s.gpa = Math.round(clamp((s.gpa == null ? 3 : s.gpa) + e.gpa,4) * 100) / 100;
    if (e.clout) s.clout = clamp((s.clout || 0) + e.clout);
    if (e.harmony && dating(s)) s.romance.harmony = clamp(s.romance.harmony + e.harmony);
    if (e.energy && live(x) && W && W.applyNative) W.applyNative(x.m,{energy:e.energy});
  }
  function done(text) { H.save(); H.refresh(); H.toast(text); }
  function action(x,id,label,detail,time,cost,run) {
    var d = social(x.s), tick = d.tick, partner = x.s.romance;
    function locked() {
      if (tick !== d.tick || (['date','present'].includes(id) && partner !== x.s.romance)) return 'Plan expired';
      if (id && d.used[id]) return 'Done this week';
      if (cost > (x.s.money || 0)) return 'Need ' + cash(cost);
      if (time > x.time) return 'Need ' + time + ' time';
      return '';
    }
    return Object.assign(item(label,locked() || detail,() => {
      if (locked() || (time && !H.spend(time))) return;
      if (id) d.used[id] = true;
      if (cost) effect(x,{money:-cost},label);
      var result = run() || label;
      // Story decisions already record the exchange on the conversation page.
      if (id?.startsWith('event-')) { H.save(); H.refresh(); return; }
      if (id !== 'date' || !d.journal[0]?.photo || d.journal[0].text !== result) note(d,label,result);
      done(result);
    },locked()),{time,cost});
  }
  function act(x,id,label,detail,e,cost = 0,after) {
    return action(x,id,label,detail,1,cost,() => {
      effect(x,e,label);
      return after && after() || label + ' / ' + detail;
    });
  }
  function practice(s,grade,delta) {
    var d = social(s), strong = /^[AB]/.test(grade), style = coachStyle(s);
    var shift = Number(delta) || 0;
    var boost = strong && style.coord === 'DEVELOPER' ? 2 : 0;
    effect(context(s),{hc:shift,coord:shift + boost,drive:strong ? 3 : 1,belief:strong ? 2 : -1,stress:2},'PRACTICE '+grade);
    d.practice = grade;
  }
  function breach(s,promise) {
    var d = social(s);
    effect(context(s),{hc:-5,coord:-7,team:-2,stress:6},'BROKEN PROMISE');
    d.timers.chip = d.tick + 2;
    note(d,'BROKEN PROMISE',String(promise) + '. A meeting can help repair trust.');
  }
  function purchase(s,cost,label) {
    if (!Number.isInteger(cost) || cost < 0 || cost > (s.money || 0)) return false;
    var d = social(s);
    reconcile(s,d);
    if (cost) bank(s,d,-cost,label || 'GEAR',false);
    return true;
  }
  // High school advances on the recruiting board, including simmed games.
  // Opening a page, reloading or changing settings must never advance a week.
  function seniorWeek(m,h,week) {
    var d = social(h), j = h.journey, key = 'hs:' + week;
    if (d.seniorWeek === week) return;
    var advance = d.seniorWeek != null && week > d.seniorWeek;
    d.seniorWeek = week;
    if (j.key !== key || !Number.isFinite(j.time)) j.time = 7;
    j.key = key;
    var x = {m,s:h,j,key,setup:true,pos:h.position,time:j.time};
    if (advance) rollover(x);
    else sync(x,bind(x));
  }
  function signing(life,h) {
    var d = life.journey?.social;
    if (!d || d.seniorWeek == null) return;
    if (h.romance) life.romance = {...h.romance};
    if (Number.isFinite(h.focus)) life.focus = h.focus;
    if (Number.isFinite(h.gpa)) life.gpa = h.gpa;
    if (h.clout) life.clout = clamp((life.clout || 0) + h.clout);
    delete d.seniorWeek;
    d.used = {};
    d.balance = life.money || 0;
  }
  root.RBC27CareerSocial = {mood,trust,coachStyle,practice,breach,purchase,seniorWeek,signing,coachName:s => social(s).coach,
    training:s => Number(!!social(s).inventory.film) + Number(!!social(s).inventory.gym)};

  page('social',(x,d,s) => panel('PHONE',x.time + ' TIME   ' + d.fans + ' FOLLOWERS   ' + cash(s.money || 0),[
    link('MESSAGES ' + due(d).length,d.stories.length + ' decisions / ' + d.journal.length + ' updates','messages'),
    link('SNAPGRAM','Post, browse and send DMs','snapgram'),
    link('CONTACTS',active(d).length + ' teammates and your inner circle','contacts'),
    link('CALENDAR','Plans, birthdays and recovery','calendar'),
    link('MY MOOD',mood(s).state + '  ' + mood(s).morale + '/100','mood'),
    link('COACHES','Staff meetings and trust','coaches'),
    link('RELATIONSHIPS',dating(s) ? s.romance.name + ' / ' + s.romance.harmony : 'Single / meet someone','romance'),
    link('HOME',d.origin || 'Choose a background','family'),
    link('NEWS','Media, interviews and fans','media'),
    link('PHOTOS','Memories from your career','memories')
  ]));
  page('family',(x,d,s) => panel('HOME', (d.origin || 'CHOOSE ONE BACKGROUND') + ' / BOND ' + d.family,[
    act(x,'call','CALL HOME','1 TIME / family +8, stress -7',{family:8,stress:-7,joy:4},0,() => {
      d.lastCall = d.tick;
      return d.family >= 80 ? 'Your whole family wears your jersey.' : 'They saved your seat at the table.';
    }),
    act(x,'gift','SEND A GIFT','1 TIME / $150 / family +15',{family:15,joy:8},150,() => {
      d.lastCall = d.tick;
      note(d,'MAIL DAY','A photo of your gift on the mantel.',true);
    })
  ].concat(d.origin ? [link('BACKGROUND',origins.find(o => o[0] === d.origin)?.[1] || d.origin,'memories')] :
    origins.map(([name,detail,e]) => action(x,'origin',name,detail,0,0,() => {
      d.origin = name;
      if (x.setup) d.pendingOrigin = true;
      else effect(x,e);
      note(d,'MY STORY',name + ' / ' + detail,true); return name;
    })))));
  page('mood',(x,d,s) => {
    var m = mood(s);
    return panel(m.state,m.morale + '/100  MORALE   MENTAL STATS ' + inc(m.bonus),[
      link('HAPPINESS ' + m.joy,'Friends, dates and hobbies','contacts'),
      link('CONFIDENCE ' + m.confidence,'Games and practice grades','calendar'),
      link('STRESS ' + m.stress,'Lower is better / take a break','calendar'),
      link('MOTIVATION ' + m.drive,'Set goals with staff','coaches'),
      link('FOCUS ' + m.focus,'Study or take personal time','calendar'),
      link('BELONGING ' + m.belonging,'Trust, home and relationships','contacts'),
      link('RECENT EVENTS','See what has changed','messages')
    ]);
  });

  var staffPlans = [
    ['TEAM CHECK-IN','Focus on the locker room',{team:5,joy:3}],
    ['ASK FOR FEEDBACK','Listen to corrections',{belief:4}],
    ['ARRIVE EARLY','Set an example',{focus:5}],
    ['FILM SESSION','Understand the scheme',{focus:6}],
    ['WORK ON BASICS','Master the details',{drive:4}],
    ['SET A GOAL','Find your motivation',{drive:6}],
    ['HOST A VISITOR','Meet a new recruit',{clout:3}],
    ['GAME PLAN','Prepare for Saturday',{belief:5}]
  ];
  page('coaches',(x,d,s) => {
    var style = coachStyle(s);
    return panel('COACHES','HC ' + d.hc + '   ' + d.unit + ' ' + d.coord + '   TEAM ' + trust(s).team,[
      link('HC ' + d.coach,style.hc,'headMeeting'),
      link(d.unit + ' ' + d.assistant,style.coord,'coordMeeting'),
      link('TEAM CHEMISTRY',trust(s).chemistry + '/100 / work out together','contacts'),
      link('FOLLOW-UPS',d.stories.length + ' open decisions','socialEvents')
    ]);
  });
  ['headMeeting','coordMeeting'].forEach((name,i) => page(name,(x,d,s) => {
    var key = i ? 'coord' : 'hc', style = coachStyle(s)[key];
    var match = styles.indexOf(style);
    return panel(i ? d.assistant : d.coach,style + ' / TRUST ' + d[key] + ' / 1 TIME', [match,(match+1)%8,(match+3)%8].map(k => {
      var plan = staffPlans[k], boost = k === match ? 7 : 4;
      return act(x,key,plan[0],plan[1] + ' / +' + boost,Object.assign({[key]:boost},plan[2]));
    }).concat([act(x,key,'ASK FOR MORE SNAPS',d[key] >= 60 ? 'Make a case / trust +5' : 'Early demand / trust -3',
      d[key] >= 60 ? {[key]:5,belief:5} : {[key]:-3,drive:4})]));
  }));
  function rank(p) {
    return p.bond >= 90 ? 'Best friend' : p.bond >= 75 ? 'Close friend' : p.bond >= 60 ? 'Friend' :
      p.bond >= 45 ? 'Acquaintance' : p.bond >= 30 ? 'Stranger' : p.bond >= 15 ? 'Rival' : 'Hostile';
  }
  var contact;
  page('contacts',(x,d,s) => {
    var list = Object.entries(d.people).sort((a,b) => Number(b[1].active) - Number(a[1].active) || b[1].bond - a[1].bond);
    return panel('CONTACTS','TEAM ' + trust(s).team + '   CHEMISTRY ' + trust(s).chemistry,[
      link('COACHES',d.coach + ' / ' + d.assistant,'coaches'),
      link('FAMILY',d.family + '/100','family'),
      link(dating(s) ? s.romance.name : 'MEET SOMEONE',dating(s) ? 'Dating' : 'Open SnapGram','romance')
    ].concat(list.map(([id,p]) => item(p.pos + ' ' + p.name,(p.active ? '' : 'Past / ') + rank(p) + ' ' + p.bond + ' / ' + p.chem + ' chem',() => {
      contact = id; H.open('teammate');
    }))));
  });
  page('teammate',(x,d,s) => {
    var p = d.people[contact] || active(d)[0];
    if (!p) return panel('CONTACTS','No teammates yet',[link('HOME','Call your family','family')]);
    var opts = [
      ['WATCH FILM',7,9,{focus:5}],['HANG OUT',10,2,{joy:6,stress:-3}],
      ['EXTRA REPS',6,14,{drive:4,energy:-3}],['CHECK IN',9,4,{stress:-4}],['TRADE MEMES',8,2,{joy:8}]
    ];
    if (p.bond < 30) opts.push(['CLEAR THE AIR',13,5,{stress:-4}]);
    if (p.bond >= 60) opts.push(['LEAN ON A FRIEND',4,3,{stress:-12,belief:7}]);
    if (p.bond >= 45) opts.push(['TALK TRASH',-15,-6,{drive:6,team:-4}]);
    var activities = opts.filter((a,i) => p.active || [1,3,4,5].includes(i)).map(([label,bond,chem,e]) => {
      var gain = bond + (temper[opts.findIndex(row => row[0] === label)] === p.kind ? 5 : 0);
      var extra = p.active ? {team:gain >= 0 ? 3 : -4} : {};
      return act(x,'pal-' + p.name,label,'1 TIME / ' + inc(gain) + ' bond' + (p.active ? ' / ' + inc(chem) + ' chem' : ''),Object.assign(extra,e),0,() => {
        var before = rank(p);
        p.bond = clamp(p.bond + gain); p.last = d.tick;
        if (p.active) p.chem = clamp(p.chem + chem);
        p.memory = label + ' / ' + rank(p) + ' ' + p.bond;
        if (before !== rank(p)) note(d,p.name,p.memory,true);
        return p.name + ' / ' + rank(p);
      });
    });
    if (p.kind !== 'Former staff') activities.unshift(item('SEND A TEXT','Free / catch up',() => {
      contact = Object.keys(d.people).find(id => d.people[id] === p);
      H.open('friendDM');
    }));
    activities.push(link('LAST MEMORY',p.memory || 'First day in the room','memories'));
    return panel(p.name,rank(p) + ' ' + p.bond + ' / ' + p.kind,activities);
  });

  var profiles = [
    ['MAYA','School photographer','Photo walk','Caught the sunset! And a pigeon with half a burrito.','Trade sunset spots?',0,'Deal. Mine has a very strict pigeon dress code.'],
    ['JULES','Sports editor','Trivia night','Called the upset. Our editor made me pick again.','Pick next week too?',20,'I will if you promise to look surprised.'],
    ['SAM','Drummer','Open mic','We need a band name by 6. Please save us.','The False Starts?',35,'Five yards off every ticket. I love it.'],
    ['RILEY','Track captain','Park picnic','Got my mile time down again. Race me?','I can hold the timer.',50,'Perfect. My last timer tried to keep up.'],
    ['SKYE','Style blogger','Thrift trip','Found an old jersey for $4. Still smells like 1998.','Trade thrift spots?',70,'Okay but the good rack is a family secret.']
  ];
  var selected = 0;
  function attention(s,d,c) {
    return Math.round((s.clout || 0) * .45 + mood(s).confidence * .15 +
      Math.min(20,d.fans / 200) + d.rep * .15 + c.bond);
  }
  function post(d,author,text,comment) {
    d.posts.unshift({author,text,at:d.tick,comment});
    d.posts.length = Math.min(d.posts.length,36);
  }
  function signoff(s,d) {
    var name = d.partner || s.romance.name;
    s.romance = {status:'single',name:'',harmony:50,ex:name};
    d.partner = ''; d.away = false; d.timers.heart = d.tick + 3;
    retireText(d);
    d.stories = d.stories.filter(v => !partnerStories.includes(v.id));
    d.joy = clamp(d.joy - 14);
    if (d.crush[name]) d.crush[name].cool = d.tick + 4;
    note(d,'MOVING ON',name + ' asked for some space.');
  }
  function currentText(d) {
    return d.journal.find(v => v.incoming && v.title === d.partner && love.scene(v.incoming));
  }
  function retireText(d) {
    for (const v of d.journal) if (v.incoming) {
      delete v.incoming;
      v.read = true;
    }
  }
  function openPartner(x,d,entry,line) {
    if (!dating(x.s) || x.s.romance.name !== d.partner) return;
    selected = profiles.findIndex(row => row[0] === d.partner);
    if (entry && !entry.read) { entry.read = true; H.save(); }
    H.open('dm');
    const frame = H.frame?.();
    if (frame) {
      frame.receipt = line;
      if (frame.life) frame.life.compose = !!entry && !line;
      H.refresh();
    }
  }
  function relationshipPage(id,draw) {
    page(id,(x,d,s) => !dating(s) ?
      panel('RELATIONSHIPS','Single',[link('MEET SOMEONE','Open SnapGram','romance')]) :
      draw(x,d,s.romance));
  }
  function changes(e) {
    return Object.entries(e).map(([k,v]) => (k === 'belief' ? 'confidence' : k) + ' ' + inc(v)).join(', ');
  }
  // The reply is saved in the same bounded DM history as a received text.
  function outgoing(x,d,p,sent,reply,e) {
    if (x.s.romance !== p || !dating(x.s)) return;
    const c = d.crush[p.name] || (d.crush[p.name] = {bond:0,cool:0});
    const line = {at:d.tick,prompt:'',sent,reply,partner:true,outgoing:true,detail:changes(e)};
    effect(x,e,sent);
    remember(d,c,p.name,line);
    H.save(); openPartner(x,d,null,line);
  }
  relationshipPage('textFirst',(x,d,p) => {
    const tick = d.tick;
    return panel('TEXT FIRST',p.name + ' / ONE FREE TEXT A WEEK',love.starters.map(([label,pairs,e],i) => {
      const turns = p.openers || {};
      const [sent,reply] = pairs[(turns[i] || 0) % pairs.length];
      return item(label,d.used.opener ? 'Sent this week' : sent,() => {
        if (d.used.opener || tick !== d.tick || x.s.romance !== p) return;
        d.used.opener = true; p.openers = turns;
        turns[i] = (turns[i] || 0) + 1;
        outgoing(x,d,p,sent,reply,e);
      },d.used.opener);
    }));
  });
  relationshipPage('gestures',(x,d,p) => {
    const tick = d.tick;
    return panel('LITTLE THINGS',p.name + ' / NO TIME BLOCKS / ' + cash(x.s.money || 0),
      love.gestures.map(([label,cost,e,reply]) => {
        const locked = d.used.present ? 'Already sent a gift' : cost > (x.s.money || 0) ? 'Need ' + cash(cost) : '';
        return item(label,locked || (cost ? cash(cost) : 'FREE') + ' / ' + changes(e),() => {
          if (d.used.present || tick !== d.tick || x.s.romance !== p || cost > (x.s.money || 0)) return;
          d.used.present = true;
          if (cost) effect(x,{money:-cost},label);
          outgoing(x,d,p,label,reply,e);
        },locked);
      }));
  });
  relationshipPage('dateIdeas',(x,d,p) => panel('DATE IDEAS',
    (d.away ? 'LONG DISTANCE' : p.name) + ' / 1 TIME / ' + cash(x.s.money || 0),
    love.dates.filter(row => !d.away || row[5]).map(([label,cost,e,caption,next]) =>
      act(x,'date',label,(cost ? cash(cost) : 'FREE') + ' / ' + changes(e),e,cost,() => {
        note(d,p.name + ' / ' + label,caption,true);
        queue(d,next,1);
        return caption;
      }))));
  page('romance',(x,d,s) => {
    if (!dating(s)) return panel('SNAPGRAM DM','Reply to a story or make plans together',profiles.map((p,i) => {
      var c = d.crush[p[0]];
      return item(p[0],p[1] + ' / ' + (c ? c.bond : 0) + ' bond',() => { selected = i; H.open('dm'); });
    }));
    var p = s.romance, info = profiles.find(row => row[0] === p.name);
    var birthday = (d.tick + hash(p.name)) % 12 === 0;
    var incoming = currentText(d);
    var plans = [
      item('SEND A TEXT',incoming ? 'Reply / ' + incoming.text : 'Free / see how her day went',() => openPartner(x,d,incoming)),
      link('TEXT FIRST','Start a conversation for free','textFirst'),
      link('DATE IDEAS',d.away ? 'Make plans from a distance' : 'Pick a date / 1 time','dateIdeas'),
      link('LITTLE THINGS','Notes and gifts / no time needed','gestures'),
      act(x,'date','VIDEO CALL','1 TIME / harmony +8',{harmony:8,stress:-6,joy:3}),
      act(x,'date',d.away ? 'WEEKEND VISIT' : (info ? info[2] : 'DINNER DATE').toUpperCase(),
        '1 TIME / ' + cash(d.away ? 180 : 30) + ' / harmony +15',{harmony:15,joy:9},d.away ? 180 : 30,() => {
          note(d,p.name,'You made time for each other.',true); return 'A date to remember.';
        }),
      act(x,'present',birthday ? 'BIRTHDAY SURPRISE' : 'SEND FLOWERS','1 TIME / $50 / harmony +' + (birthday ? 22 : 8),
        {harmony:birthday ? 22 : 8,joy:5},50),
      act(x,'date','COOK TOGETHER','1 TIME / harmony +9, joy +6',{harmony:9,joy:6},0,() => {
        queue(d,'kitchen',1); return 'The smoke alarm had a lot to say.';
      }),
      link('END RELATIONSHIP','Talk it over first','breakup')
    ];
    if (d.away) plans.splice(-2,1);
    if (adultCouple(x) && !d.away && p.harmony >= 70) {
      plans.splice(4,0,act(x,'date','NIGHT IN','Have fun / 1 time / harmony +10',{harmony:10,joy:5},0,() => {
        p.nights = (p.nights || 0) + 1;
        if (p.nights === 1 + hash(p.name + p.since) % 4 && !d.stories.some(v=>privateStories.includes(v.id))) queue(d,'private',2);
        return 'The two of you had fun. Nobody finished the movie.';
      }));
      if (x.j.testSlot && !d.stories.some(v=>privateStories.includes(v.id)) && !d.used['event-private']) {
        plans.splice(-1,0,item('TEST CHECK-IN','Private conversation / test slot only',() => {
          if (!x.j.testSlot || !adultCouple(x) || x.s.romance !== p || d.stories.some(v=>privateStories.includes(v.id))) return;
          queue(d,'private',0);
          effect(x,{stress:24},'CAN WE TALK?');
          decisions(d)[0].go();
        }));
      }
    }
    var index = due(d).findIndex(v => v.partner === p.name);
    if (index >= 0) plans.unshift(decisions(d)[index]);
    return panel(p.name,(d.away ? 'LONG DISTANCE' : 'DATING') + (p.age ? ' / AGE ' + p.age : '') +
      ' / WEEK ' + ((p.weeks || 0)+1) + (birthday ? ' / BIRTHDAY' : ''),plans);
  });
  page('breakup',(x,d,s) => panel('END RELATIONSHIP',dating(s) ? 'SAY GOODBYE TO ' + s.romance.name + '?' : 'SINGLE',[
    item('GO BACK','Keep things going',() => H.back()),
    item('END IT','Move on respectfully',() => { signoff(s,d); H.save(); H.back(); },!dating(s))
  ]));
  function adultCouple(x) {
    const adult = age => Number.isInteger(age) && age >= 18;
    return live(x) && x.p != null && dating(x.s) && adult(x.s.romance.age) &&
      adult(root.RBC27Career?.get?.(x.p,'age'));
  }
  // Each line is a prompt plus [text, change in bond, reply] options.
  var smallTalk = [
    ["What's your idea of a perfect day off?",
      ['Pancakes at noon.',10,'Finally. Someone with a normal sleep schedule.'],
      ['Show me your hobby?',12,"Careful. I have a three-hour presentation ready."],
      ['Another practice.',-2,'So your perfect day off is a day on?']],
    ["My phone thinks your name is 'Coach'. Help.",
      ['Run two laps.',10,'You sound just like him. Terrifying.'],
      ['What am I saved as?',8,"Wouldn't you like to know."],
      ['New phone time.',2,'Great. Send money.']],
    ['Found a stray kitten under the bleachers. Name?',
      ['Blitz.',12,'Fits. He just sacked my shoelaces.'],
      ['Coach.',9,'He does yell a lot.'],
      ['Cat.',-2,'Wow. Saving the good names for later?']],
    ["I'm having a rough day. Can I vent?",
      ["Of course. I'm here.",14,'Thanks. I just needed someone to listen.'],
      ['Want a distraction?',8,'Please. Send me your worst pun.'],
      ['Can we talk later?',2,"Sure. Thanks for letting me know."]],
    ['What do you do after a bad game?',
      ['Call my people.',12,'Same. My mom picks up on the first ring.'],
      ['Rewatch the tape.',6,'I respect it. I delete bad photos immediately.'],
      ['I never lose.',-4,'I have internet access, you know.']],
    ['You get the aux for one song. Choose wisely.',
      ['The fight song.',3,'Do you ever leave work?'],
      ['Your favorite.',11,'Smooth. Hope you like eight-minute drum solos.'],
      ['Whale sounds.',8,'Finally, something we can both sing along to.']]
  ];
  var partnerTalk = [
    ['We have exactly one fry left. Your move.',
      ['Split it.',4,"I knew I could trust you."],
      ['You have it.',6,"I already ate it. I just wanted to see."],
      ['Flag on the play.',2,'The ruling on the field stands.']],
    ['I miss spending time with you. Just us.',
      ['I miss you too.',6,'Okay, good. Thought it was just me.'],
      ['Can we call later?',4,"Yeah. I've got so much to tell you."],
      ['I need a quiet night.',1,'I get that. Sleep well.']],
    ['Your hoodie is so comfortable. Very unfortunate for you.',
      ['Keep it.',5,'Thank you for your generous donation.'],
      ['Trade for yours?',4,'You could get one arm in it. Maybe.'],
      ['Is it safe?',3,'It asked to stay here. Respect its wishes.']],
    ['I waved at someone in your jersey. Wrong person.',
      ['Did they wave back?',4,'Yes. Then my soul left my body.'],
      ['At least you tried.',3,'I live in a different town now.'],
      ["I'll wear a name tag.",6,'Make it BIG.']],
    ['We just won a free dinner for two. I entered a drawing at the mall!',
      ['Fancy outfit?',4,'Absolutely. Our finest sweatpants.'],
      ['Where are we eating?',3,'Food court. We get TWO whole samples.'],
      ['You are my lucky charm.',6,"See? Worth filling out sixteen forms."]],
    ['Had a bad day. Could use some cheering up.',
      ['Want me to listen?',6,'Yeah. Thanks for making room for that.'],
      ['Dog photos incoming.',4,'The one in the raincoat. Please.'],
      ['Want a pep talk?',3,'Only if you say it in coach voice.']],
    ['Your family invited me to the group chat. There are 64 new messages.',
      ['That is a slow day.',4,'Someone just sent a sixth picture of the same squirrel.'],
      ['Mute it for a bit.',5,'Genius. I can finally feel my hands.'],
      ['Sorry about my uncle.',3,'He signs every text. Kind of charming.']],
    ['Which one of us would last longer on a deserted island?',
      ['You. No question.',5,'I would build a raft and come back for you.'],
      ["I've got stamina.",3,'You asked me to open a pickle jar yesterday.'],
      ['We are a package deal.',6,'Fine. You carry the coconuts.']]
  ];
  var teammateTalk = [
    ['Coach put me in the group chat as "Maybe: Kevin".',
      ['Congrats, Kevin.',3,'Tell my mom I finally made the roster.'],
      ['Need me to tell him?',5,"Please. I'm starting to answer to it."],
      ['New jersey incoming.',4,'All 12 letters. Including the colon.']],
    ['I washed my gloves. They fit my little brother now.',
      ['Need a spare pair?',5,'You just saved my hands and my allowance.'],
      ['How old is he?',3,'Seven. This is a serious situation.'],
      ['Cold wash next time.',2,"Thanks, professor."]],
    ['Real talk. Think I have a shot at more snaps?',
      ['I see the work.',5,'Needed to hear that. Thanks.'],
      ['Ask coach together?',4,"Yeah. I'll do the talking this time."],
      ['No idea, honestly.',1,'Fair. Thanks for keeping it real.']],
    ['Who changed the group photo to coach eating soup?',
      ['Was it good soup?',3,'He gave it a B+ on film.'],
      ['I plead the fifth.',4,'Sending this to the league office.'],
      ['He did.',5,'No way. He has more range than I thought.']],
    ['Need a new touchdown dance. Suggestions?',
      ['File your taxes.',4,'Gonna need a very long end zone.'],
      ['The sprinkler.',3,"That's my dad's whole wedding routine."],
      ['Hand the ref the ball.',5,'Coach? How did you get this number?']],
    ["Can't sleep. I keep replaying that missed block.",
      ['We all miss one.',5,'Thanks. Needed some perspective.'],
      ['Want to talk?',5,"Yeah. Glad you're up."],
      ['Tomorrow is a reset.',4,"Fresh start. I'm in."]],
    ['My mom sent a care package big enough for the whole bus. Want anything?',
      ['One of those cookies.',4,'Already saved you two.'],
      ['A napkin.',3,'She sent a whole roll of paper towels.'],
      ['Tell her thanks.',5,'She says you need to eat more.']],
    ['I wore my jersey backwards for half of warmups. How bad was it?',
      ['Did you get open?',4,'Wide open. Even I lost track of me.'],
      ['Nobody saw.',3,'A very kind lie.'],
      ['I thought it was cool.',5,"Perfect. Let's start a movement."]],
    ['Coach said to work on our hand signals. What does this one mean?',
      ['Check your phone.',4,'Wait. I forgot to attach the photo.'],
      ['Timeout?',3,'He has been asking for one since Tuesday.'],
      ['Free pizza.',5,"I like your playbook better."]]
  ];

  function thread(c) {
    // Old saves only kept the last exchange.
    if (!c.history) c.history = c.reply ? [{at:c.at || 0,sent:c.sent || 'Hey!',reply:c.reply}] : [];
    return c.history;
  }
  function remember(d,c,name,line,friend) {
    const history = thread(c);
    history.push(line);
    if (history.length > 12) history.shift();
    note(d,name,line.reply);
    d.journal[0].chat = friend ? Object.keys(d.people).find(key => d.people[key] === c) : name;
  }
  function chat(x,d,c,name,scene,friend,partner,profile,incoming) {
    var history = thread(c), prompt = scene[0];
    var tick = d.tick;
    var left = (friend || partner ? 2 : 3) - history.filter(line =>
      line.at === d.tick && !line.invite && !line.outgoing && !line.event && !!line.partner === partner).length;
    var cooldown = c.cool > d.tick, unavailable = !friend && dating(x.s) && !partner;
    var latest = history[history.length-1], title = name + ' / ' + (partner ? 'HARMONY ' + x.s.romance.harmony : 'BOND ' + c.bond);
    var blocked = cooldown ? 'GIVE THEM SPACE FOR ' + (c.cool - d.tick) + ' WEEKS' :
      unavailable ? 'IN A RELATIONSHIP' : left <= 0 ? 'CHECK BACK NEXT WEEK' : '';
    function send(sent,reply,invite) {
      var line = {at:d.tick,prompt:invite ? '' : prompt,sent,reply,invite,partner};
      remember(d,c,name,line,friend);
      var frame = H.frame?.();
      if (frame) frame.receipt = line;
      H.save(); H.refresh();
    }
    function current() {
      return tick === d.tick && latest === history[history.length-1] && !cooldown && !unavailable &&
        (!partner || (dating(x.s) && x.s.romance.name === name && (!incoming || incoming === currentText(d))));
    }
    var items = blocked ? [] : scene.slice(1).map(([label,gain,text]) =>
      item(label,'FREE',() => {
        if (!current()) return;
        if (partner) effect(x,{harmony:gain,stress:-1},'TEXT FROM ' + name);
        else c.bond = clamp(c.bond + gain);
        if (friend) {
          c.memory = text; c.last = d.tick;
          if (c.active) c.chem = clamp(c.chem + 1);
        }
        if (incoming) {
          incoming.read = true;
          delete incoming.incoming;
          if (incoming.birthday) d.used.birthday = true;
        } else c.turn = (c.turn || 0) + 1;
        send(label,text,false);
      }));
    if (friend) items.push(link('HANG OUT','See activities','teammate'));
    else if (!partner && !cooldown && !unavailable) {
      var date = profile[2], asked = d.used.ask;
      var ask = item('ASK OUT',asked ? 'Asked this week' : date,() => {
        if (!current() || d.used.ask || dating(x.s)) return;
        d.used.ask = true;
        var reply;
        if (c.bond < 8 || attention(x.s,d,c) < 36 + profile[5]) {
          c.cool = d.tick + 2;
          reply = c.bond < 8 ? 'Can we get to know each other first?' : "I'm flattered, but I'd rather stay friends.";
          effect(x,{joy:-3,drive:3});
        } else {
          var romance = x.s.romance = {status:'dating',name,harmony:65,since:(x.m?.gmlyear || 1)*100 + (x.m?.gmlweek || 0)};
          if (live(x) && !c.highSchool) romance.age = 19;
          retireText(d);
          d.partner = name; d.away = false;
          reply = 'Yes! ' + date + ' on Friday?';
          effect(x,{joy:10,stress:-5});
          note(d,'FIRST DATE',name + ' / ' + date,true);
          c.turn = 0;
        }
        send('Want to go out with me?',reply,true);
      },asked);
      ask.invite = true;
      items.push(ask);
    }
    if (!friend && (blocked || partner)) items.push(link('RELATIONSHIPS',dating(x.s) ? x.s.romance.name : 'Browse profiles','romance'));
    return {...panel(title,blocked || prompt,items),chat:{name,history,blocked,incoming:!!incoming,partner}};
  }
  page('friendDM',(x,d) => {
    var c = d.people[contact] || active(d)[0];
    if (!c) return panel('TEAM','No teammates yet',[link('CONTACTS','Catch up','contacts')]);
    var scene = teammateTalk[(hash(c.name) + (c.turn || 0)) % teammateTalk.length];
    return chat(x,d,c,c.name,scene,true,false);
  });
  page('dm',(x,d,s) => {
    var p = profiles[selected] || (dating(s) ? [s.romance.name] : profiles[0]);
    var name = p[0], c = d.crush[name] || (d.crush[name] = {bond:0,cool:0});
    if (x.setup) c.highSchool = true;
    var partner = dating(s) && s.romance.name === name;
    var incoming = partner && currentText(d);
    var scene = partner ? love.scene(incoming?.incoming) || love.conversation(name,c.turn || 0,d.away,partnerTalk,thread(c)) :
      c.turn ? smallTalk[(c.turn-1 + selected) % smallTalk.length] :
      [p[3],[p[4],18,p[6]],['Come to my game?',8,"Maybe. Are you saving me a seat?"],['Know who I am?',-6,'Which one? You all wear helmets.']];
    return chat(x,d,c,name,scene,false,partner,p,incoming);
  });
  function reading(title,detail,body,entry) {
    return item(title,detail,() => {
      if (entry?.incoming) {
        const x = H.context(), d = social(x.s);
        if (entry === currentText(d)) return openPartner(x,d,entry);
      }
      if (entry && !entry.read) { entry.read = true; H.save(); }
      if (entry?.chat) {
        var d = social(H.context().s), friend = d.people[entry.chat];
        var history = (friend || d.crush[entry.chat])?.history;
        var line = history?.find(line => line.at === entry.at && line.reply === entry.text);
        var index = profiles.findIndex(p => p[0] === entry.chat);
        if (line && (friend || index >= 0 || d.partner === entry.chat)) {
          if (friend) contact = entry.chat; else selected = index;
          H.open(friend ? 'friendDM' : 'dm');
          var frame = H.frame?.();
          if (frame) { frame.receipt = line; H.refresh(); }
          return;
        }
      }
      viewer = {title,body,entry}; H.open('readMessage');
    });
  }
  var viewer;
  page('readMessage',(x,d) => viewer && (!viewer.entry || d.journal.includes(viewer.entry))
    ? viewer : {title:'MESSAGES',body:'Open any message to read the full text.'});
  page('snapgram',(x,d,s) => panel('SNAPGRAM', d.fans + ' FOLLOWERS / FAME ' + Math.round(s.clout || 0) + ' / REP ' + d.rep,[
    link('DIRECT MESSAGES',dating(s) ? s.romance.name : 'Browse profiles','romance'),
    act(x,'post','TEAM HIGHLIGHTS','1 TIME / fans +80, team +4',{fans:80,clout:2,team:4},0,() => {
      post(d,'YOU','No solo highlights. Watch the block at the edge.','@OLINE  Finally, some love!'); return 'The linemen reposted it.';
    }),
    act(x,'post','CALL OUT RIVAL','1 TIME / fans +230, rep -8',{fans:230,clout:5,rep:-8,hc:-3},0,() => {
      post(d,'YOU','Hope they bring a scoreboard with three digits.','@RIVAL  Keep that energy.'); queue(d,'rival',1); return 'That one made the bulletin board.';
    }),
    act(x,'post','COMMUNITY DAY','1 TIME / rep +7, fans +45',{fans:45,rep:7,team:3,joy:4},0,() => {
      post(d,'YOU','First football clinic in the books!','@YOUTH  Same time next week?'); return 'The kids want you back.';
    })
  ].concat(d.posts.map(p => reading(p.author,p.text,p.text)))));
  page('media',(x,d,s) => panel('PRESS ROOM','REPUTATION ' + d.rep + '  /  1 TIME PER INTERVIEW',[
    act(x,'press','CREDIT TEAM','Rep +5, trust +4',{rep:5,team:4},0,() => { post(d,'THE BEAT','Unselfish answer earns locker room praise.'); }),
    act(x,'press','MAKE A GUARANTEE','Fans +200, stress +6',{fans:200,clout:4,stress:6},0,() => { queue(d,'rival',1); }),
    action(x,'press','DECLINE PRESS','Free / stress -7, fans -25',0,0,() => {
      effect(x,{stress:-7,fans:-25},'DECLINE PRESS'); return 'No interview today.';
    }),
    link('PRESS ARCHIVE','Recent quotes and reactions','snapgram')
  ]));

  // Each endorsement has a per-week commitment. Existing Career Life
  // deals continue to be paid by Career Life only.
  var brands = [
    ['GOAL LINE DELI','Sign jerseys',100,3,0,0,1],
    ['SATURDAY COLLECTIVE','Coach a clinic',260,5,10,40,1],
    ['PIXEL SPORTS','Record a game spot',400,4,22,45,1],
    ['MAIN STREET AUTO','Visit a showroom',800,5,35,55,2],
    ['FOURTH DOWN WEAR','Post a fit check',1400,6,52,60,1],
    ['NATIONAL NETWORK','Host a camp',4200,8,75,72,2]
  ];
  var endorsements = [
    ['CITY RADIO','Join the recap',18000,4,0,0,1],
    ['PRO GRIDIRON','Sign jerseys',36000,6,20,40,1],
    ['ALL STAR SHOES','Film an ad',58000,8,35,48,1],
    ['SUNDAY NETWORK','Host a show',92000,6,50,55,2],
    ['NATIONAL MOTORS','Lead a launch',160000,10,65,65,2],
    ['CHAMPION SPORTS','Run a camp',350000,12,85,75,2]
  ];
  function brand(c) { return (c.pro ? endorsements : brands)[c.id]; }
  // Keep the original terms if a college deal carries over into the pros.
  function catalog(x,d) {
    return (x.pro ? endorsements : brands).map((b,i) => {
      var signed = deal(d,i);
      return signed ? brand(signed) : b;
    });
  }
  var sponsor = 0;
  function quote(s,d,row) {
    var scale = root.RBC27Career && root.RBC27Career.knobs && root.RBC27Career.knobs().crNilPayScale;
    return Math.round(row[2] * (Number.isFinite(scale) ? scale : 1) * (1 + Math.min(.5,d.fans/30000)));
  }
  function offer(x,d,i) {
    var b = catalog(x,d)[i], s = x.s;
    if (x.setup && !x.preview) return 'Opens in college';
    if (d.contracts.length >= 2) return 'Two active deals max';
    if ((s.clout || 0) < b[4] || d.rep < b[5]) return 'Need ' + b[4] + ' fame, ' + b[5] + ' reputation';
    return '';
  }
  function deal(d,i) { return d.contracts.find(c => c.id === i); }
  page('nil',(x,d,s) => panel(x.pro ? 'ENDORSEMENTS' : 'NIL DEALS','FAME ' + Math.round(s.clout || 0) + ' / REP ' + d.rep + ' / ' + d.contracts.length + ' OF 2 SIGNED',
    catalog(x,d).map((b,i) => {
      var c = deal(d,i);
      var status = c ? (c.done ? 'Delivered' : 'Due / ' + b[6] + ' time') + ' / ' + cash(c.pay) + ' x ' + c.left :
        offer(x,d,i) || cash(quote(s,d,b)) + '/wk x ' + b[3] + ' / ' + b[6] + ' time';
      return item(b[0],status,() => { sponsor = i; H.open('contract'); });
    }).concat((s.deals || []).map(c => reading(c.brand,'Automatic / ' + cash(c.pay) + ' x ' + c.weeks,'Appearance and payment handled by your agent.')))
  ));
  page('contract',(x,d,s) => {
    var i = sponsor, b = catalog(x,d)[i], c = deal(d,i), pay = c ? c.pay : quote(s,d,b), lock = offer(x,d,i);
    var terms = cash(pay) + '/WK X ' + (c ? c.left : b[3]) + ' / ' + b[6] + ' TIME EACH WEEK';
    return panel(b[0],terms,(c ? [
      item(b[1].toUpperCase(),c.done ? 'Already delivered' : 'Do it now / earn ' + cash(pay),() => {
        if (c.done || !H.spend(b[6])) return;
        effect(x,{money:c.pay,rep:3,fans:60,stress:b[6]*3,clout:2},b[0]);
        c.done = true;
        post(d,b[0],'Thanks for the appearance. See you at the game!');
        done(cash(pay) + ' deposited');
      },c.done || x.time < b[6]),
      item('DROP SPONSOR','End deal / -8 reputation',() => {
        d.contracts = d.contracts.filter(v => v !== c); effect(x,{rep:-8}); done('Deal cancelled');
      })
    ] : [
      item('SIGN DEAL',lock || b[1] + ' every week',() => {
        if (deal(d,i) || offer(x,d,i)) return;
        d.contracts.push({id:i,pro:!!x.pro,pay,left:b[3],done:false,misses:0});
        note(d,b[0],cash(pay) + ' per appearance. First due this week!');
        if (H.news) H.news(x,'SIGNED WITH ' + b[0],cash(pay) + ' per appearance for ' + b[3] + ' weeks.');
        done('Signed / first appearance due');
      },!!lock)
    ]).concat([
      reading('TERMS','Miss twice and lose the deal',b[1] + ' once each week. Your first appearance is due immediately. Miss a week and lose that payment and 7 reputation. Two misses end the deal.'),
      link('BANKING',cash(s.money || 0),'banking')
    ]));
  });

  var products = {
    shoes:['VINTAGE SNEAKERS','Apparel',220,0,'Weekly followers +12',{fans:12}],
    console:['GAME CONSOLE','Fun',350,0,'Game nights / weekly joy +1',{joy:1}],
    film:['FILM TABLET','Training',540,0,'Study / weekly focus +2',{focus:2}],
    dog:['RESCUE PUP','Pets',280,15,'Weekly joy +4 / walks',{joy:4}],
    gym:['HOME GYM','Training',1150,0,'Weekly motivation +3',{drive:3}],
    trophy:['SIGNED JERSEY','Collectible',1350,0,'Weekly confidence +2',{belief:2}],
    car:['USED SEDAN','Vehicle',1650,30,'Road trips / weekly stress -2',{stress:-2}],
    loft:['DOWNTOWN LOFT','Housing',3100,120,'Weekly stress -6',{stress:-6}],
    coupe:['SPORTS COUPE','Vehicle',6400,95,'Weekly +100 fans / +1 fame',{fans:100,clout:1}],
    house:['FAMILY HOME','Housing',16500,180,'Weekly family +5 / joy +3',{family:5,joy:3}],
    clinic:['YOUTH ACADEMY','Training',155000,3200,'Weekly team +3 / rep +2',{team:3,rep:2},true],
    villa:['LAKE HOUSE','Housing',950000,5000,'Weekly stress -9 / joy +4',{stress:-9,joy:4},true]
  };
  var product = 'shoes';
  var owned = d => Object.keys(d.inventory).filter(k => products[k]);
  var bills = d => owned(d).reduce((n,k) => n + products[k][3],0);
  var resale = k => Math.floor(products[k][2] * .65);
  function forecast(d) { return d.contracts.reduce((n,c) => n + (c.done ? 0 : c.pay),0); }
  H.inbox = x => {
    var d = bind(x);
    checkStories(x,d);
    sync(x,d);
    var active = due(d), jobs = d.contracts.filter(c => !c.done);
    var reminders = jobs.map(c => brand(c)[1] + ' / ' + brand(c)[6] + ' time');
    if (dating(x.s) && (d.tick + hash(x.s.romance.name)) % 12 === 0 && !d.used.present && !d.used.date && !d.used.birthday)
      reminders.push(x.s.romance.name + ' has a birthday');
    return {
      unread:active.filter(a => !a.read).length + d.journal.filter(a => a.read === false).length,
      obligation:reminders[0] || '', reminders, bills:bills(d), income:forecast(d),
      sponsorBlocks:jobs.reduce((n,c) => n + brand(c)[6],0)
    };
  };
  page('lifestyle',(x,d,s) => panel('LIFESTYLE',cash(s.money || 0) + ' AVAILABLE / ' + cash(bills(d)) + ' WEEKLY BILLS',[
    link('BANKING','Balance, income and expenses','banking'),
    link(x.pro ? 'ENDORSEMENTS' : 'NIL DEALS',d.contracts.filter(c => !c.done).length + ' jobs due / ' + cash(forecast(d)),'nil'),
    link('MARKETPLACE','Cars, homes, gear and more','marketplace'),
    link('MY STUFF',owned(d).length + ' owned / sell for 65%','inventory'),
    link('PLANS','Activities unlocked by purchases','calendar')
  ]));
  page('banking',(x,d,s) => {
    reconcile(s,d);
    var worth = owned(d).reduce((n,k) => n + resale(k),s.money || 0);
    var scheduled = (s.deals || []).reduce((sum,c) => sum + c.pay * c.weeks,0);
    var pending = d.contracts.reduce((sum,c) => sum + c.pay * (c.left - Number(c.done)),0);
    return panel('BANKING',cash(s.money || 0) + ' CASH / ' + cash(worth) + ' NET WORTH',[
      link('CAREER INCOME',cash(d.income) + ' earned / ' + cash(d.paid) + ' spent','statement'),
      link('CONTRACT VALUE',cash(scheduled) + ' auto / ' + cash(pending) + ' if done','nil'),
      link('BILLS',cash(bills(d)) + ' due each week','inventory'),
      link('TRANSACTIONS',d.ledger.length + ' recent transactions','statement')
    ]);
  });
  page('statement',(x,d,s) => panel('STATEMENT',cash(s.money || 0) + ' BALANCE',
    d.ledger.length ? d.ledger.map(v => reading(v.label,'W' + (v.at+1) + ' / ' + (v.amount >= 0 ? '+' : '-') + cash(Math.abs(v.amount)),v.label + ' / ' + cash(v.amount))) :
      [link('FIND WORK','No transactions yet','nil')]));
  ['marketplace','inventory'].forEach((pageId,i) => page(pageId,(x,d,s) => {
    var list = i ? owned(d) : Object.keys(products).filter(k => !products[k][6] || x.pro);
    return panel(i ? 'MY STUFF' : 'MARKETPLACE',cash(s.money || 0) + ' / ' + cash(bills(d)) + ' BILLS PER WEEK',
      list.length ? list.map(k => {
        var b = products[k];
        return item(b[0],(d.inventory[k] ? 'Owned' : cash(b[2])) + ' / ' + b[1] + ' / ' + cash(b[3]) + '/wk',
          () => { product = k; H.open('purchase'); });
      }) : [link('SHOP','No purchases yet','marketplace')]);
  }));
  page('purchase',(x,d,s) => {
    var k = product, b = products[k], have = d.inventory[k];
    return panel(b[0],b[4],[
      item(have ? 'SELL ' + cash(resale(k)) : 'BUY ' + cash(b[2]),cash(b[3]) + ' upkeep per week',() => {
        if (have) {
          if (!d.inventory[k]) return;
          delete d.inventory[k]; bank(s,d,resale(k),'SOLD ' + b[0],false);
        } else {
          if ((s.money || 0) < b[2] || d.inventory[k]) return;
          effect(x,{money:-b[2],joy:5},b[0]);
          d.inventory[k] = true;
          note(d,'NEW ' + b[0],b[4],true);
          if (k === 'coupe') queue(d,'keys',0);
          if (k === 'loft') queue(d,'neighbors',0);
        }
        done((have ? 'Sold ' : 'Bought ') + b[0]);
      },!have && (s.money || 0) < b[2]),
      reading('UPKEEP','Unpaid costs trigger a sale','If you cannot cover upkeep at rollover, the item is sold for 65% of its price.'),
      link('PLANS','Find activities','calendar')
    ]);
  });

  // Branches are IDs so a save can be reloaded anywhere in an arc.
  // Choices carry label, consequence, effects, reply, optional follow-up and time.
  // A reply is free unless the player commits to an activity.
  var privateStories = ['private','waiting','space','relief'];
  var partnerStories = ['distance','photo','kitchen','tickets',...privateStories,...Object.keys(love.stories)];
  var stories = {
    ...love.stories,
    film:['POSITION ROOM','Coach found a missed read. Stay late?',[
      ['STAY FOR FILM','Staff +8, stress +4',{coord:8,stress:4,focus:3},"Good. Grab a chair. You control the remote today.",'mentor',1],
      ['GO REST','Stress -8, staff -2',{stress:-8,coord:-2},"All right. Be ready to talk coverage tomorrow."]]],
    mentor:['PAUSE THE TAPE','A freshman struggles with the same read.',[
      ['TEACH THE READ','Team +8, staff +4',{team:8,coord:4},"Oh! I kept watching the wrong shoulder. Thanks.",'thankyou',1],
      ['PROTECT MY SPOT','Focus +6, team -4',{focus:6,team:-4},"Okay. I'll ask somebody else."]]],
    thankyou:['GROUP CHAT','The rookie credits you in an interview.',[
      ['GIVE PROPS BACK','Team +7, rep +4',{team:7,rep:4},"You made my mom's day. She saved the clip twice."],
      ['REPOST THE CLIP','Fans +180, fame +4',{fans:180,clout:4},"My uncle keeps asking if we're famous now."]]],
    rival:['RIVAL WEEK','They printed your quote on every locker.',[
      ['OWN IT','Drive +8, stress +7',{drive:8,stress:7},"Good. I hope you like a very loud road crowd.",'mic'],
      ['COOL IT DOWN','HC +5, fans -70',{hc:5,fans:-70},"Smart. Let's save the talking for the field."]]],
    mic:['HOT MIC','A reporter asks who called that play.',[
      ['TAKE OWNERSHIP','HC +7, confidence -4',{hc:7,belief:-4},"Tough answer. Your teammates will remember it."],
      ['BLAME THE CALL','Fans +100, staff -8',{fans:100,coord:-8},"Coach just asked for a copy of this interview.",'film']]],
    keys:['AFTER THE PARTY','Too tired to drive. Leave the coupe here?',[
      ['BOOK A RIDE','$28, rest up, collect car later',{money:-28,stress:-5},"I'm outside in the blue hatchback.",'ticket'],
      ['CALL A FRIEND','Team +4, return the favor',{team:4},"I'll come get you. You owe me one!",'ride'],
      ['CALL HOME','Family +6, stress +3',{family:6,stress:3},"On the way. You can always call us."]]],
    ticket:['PARKING NOTICE','The lot charges for overnight parking.',[
      ['PAY THE FEE','$45 and a clear head',{money:-45,focus:4},"Payment received. Keep this receipt for pickup."],
      ['ASK FOR A WAIVER','Stress +5, no fee',{stress:5},"We'll let this one slide. Just this once."]]],
    ride:['RETURN THE FAVOR','Your friend needs a ride before practice.',[
      ['PICK THEM UP','Team +9, energy -3',{team:9,energy:-3},"Thank you! My alarm and I have trust issues.",null,1],
      ['SEND RIDE MONEY','$20, stress -4',{money:-20,stress:-4},"Got it. I'll grab us seats in the meeting room."]]],
    neighbors:['NEW NEIGHBORS','Movie night is getting loud at the loft.',[
      ['WRAP IT UP','HC +4, team -3',{hc:4,team:-3},"Thanks. The ceiling stopped shaking."],
      ['MOVE TO THE LOUNGE','Team +6, stress +3',{team:6,stress:3},"The lounge has a bigger TV anyway.",'invite']]],
    invite:['TEAM INVITE','Movie marathon? We hid the remote from the guy who explains every scene.',[
      ['ONE MOVIE','Joy +5, team +4',{joy:5,team:4},"Deal. I saved you the one chair with a cushion.",null,1],
      ['STAY UP LATE','Team +10, focus -8',{team:10,focus:-8},"Bring a blanket. Somebody set the AC to winter.",'film',1],
      ['PASS','Focus +5, team -2',{focus:5,team:-2},"All good. If anyone asks, you hated the sequel."]]],
    home:['FAMILY CHAT','A sibling made varsity and wants you there.',[
      ['MAKE THE TRIP','$70, family +16',{money:-70,family:16,joy:9},"Look for the giant sign. Mom bought glitter.",null,1],
      ['WATCH THE STREAM','Family +6, focus -2',{family:6,focus:-2},"You might hear Dad. Everyone hears Dad.",null,1],
      ['SEND ADVICE','Focus +4, family -3',{focus:4,family:-3},"Thanks. I was hoping you'd be there, though."]]],
    photo:['TAGGED PHOTO','A fan reposted a private date photo.',[
      ['ASK TO REMOVE','Harmony +10, fans -45',{harmony:10,fans:-45},"Thanks. Some things are just for us."],
      ['LET IT TREND','Fans +280, harmony -12',{fans:280,harmony:-12},"I wish you'd asked me how I felt first.",'distance']]],
    distance:['MISSED CALL','Your partner wants time away from cameras.',[
      ['PRIVATE PICNIC','Harmony +14, joy +4',{harmony:14,joy:4},"Perfect. You bring the blanket. I've got snacks.",null,1],
      ['PUBLIC APOLOGY','Fans +60, harmony -5',{fans:60,harmony:-5},"Did you really just tag me in another post?"]]],
    sponsor:['BRAND REQUEST','Your sponsor wants the team in an ad.',[
      ['SHARE THE SPOT','Rep +7, team +8',{rep:7,team:8},"Great. Tell everyone we have lunch covered.",null,1],
      ['GO SOLO','$200, team -7',{money:200,team:-7},"Just you, then. The team might have questions.",'mic',1]]],
    classmate:['STUDY GROUP','A teammate has fallen behind on the road.',[
      ['STUDY TOGETHER','Team +6, GPA +0.1',{team:6,gpa:.1,stress:2},"Thanks. I was about to start tutoring myself.",'thankyou',1],
      ['SUGGEST A TUTOR','Focus +3, stress -3',{focus:3,stress:-3},"Good call. I'll ask after class."]]],
    mascot:['MASCOT MISSING','Our mascot called in sick. You fit the head. Please say yes.',[
      ["I'M IN",'Team +7, joy +5',{team:7,joy:5},"You're a lifesaver. The head has a fan now!",'mascotClip',1],
      ['ASK THE KICKER','Focus +4',{focus:4},"He said yes before I finished the question."]]],
    mascotClip:['HALFTIME HERO','The clip of you falling down the stairs in costume is up to 20,000 views.',[
      ['POST THE OUTTAKES','Fans +140, joy +6',{fans:140,joy:6},"The slow motion really captures the panic."],
      ['DENY EVERYTHING','Stress -4, rep -1',{stress:-4,rep:-1},"Fair. For the record, that was some other bird."]]],
    haircut:['EMERGENCY TRIM','I let a teammate cut my hair. He just said "trust the process." Can you come over?',[
      ['ON MY WAY','Team +9, stress +2',{team:9,stress:2},"Hurry. He just brought out a ruler.",'yearbook',1],
      ['WEAR MY HAT','Team +3',{team:3},"Does it cover my eyebrows too?"],
      ['SEND A BARBER LINK','Focus +4',{focus:4},"Their first appointment is in two weeks. Pray for me."]]],
    yearbook:['PICTURE DAY','They took the team photo today. I look like a lawn mower got loose.',[
      ['MATCHING BUZZ CUTS?','Team +8, joy +3',{team:8,joy:3},"I appreciate it, but save yourself."],
      ['HATS NEXT YEAR','Team +4, focus +3',{team:4,focus:3},"I'll start a petition."]]],
    laundry:['LOST AND FOUND','Somebody washed a red sock with the white jerseys. Coach wants names.',[
      ['HELP REWASH THEM','Team +8, staff +4',{team:8,coord:4},"Bring quarters. A truly unreasonable number.",null,1],
      ['CALL IT AN ALTERNATE','Joy +5, staff -2',{joy:5,coord:-2},"Coach wants you to stop helping."]]],
    kitchen:['CHEF OF THE YEAR','Remember that pan we left to soak? It is now part of the stove.',[
      ["I'LL DO THE DISHES",'Harmony +9, joy +3',{harmony:9,joy:3},"Thank you. The spatula needs a rescue team.",null,1],
      ['PIZZA NEXT TIME?','Harmony +4',{harmony:4},"Already ordered. You can cook the ice."]]],
    tickets:['DATE NIGHT','I got tickets! Tiny detail. It is a three-hour play about a very sad tree.',[
      ["I'M ROOTING FOR IT",'Harmony +9, joy +5',{harmony:9,joy:5},"Awful. Pick you up at seven.",null,1],
      ["I'LL LEAF YOU TO IT",'Drive +4, harmony -1',{drive:4,harmony:-1},"That joke hurt more than the rejection."]]],
    private:['CAN WE TALK?', "I'm late. Like, late late. I'm worried I might be pregnant. Can we talk?",[
      ["I'M HERE. LET'S TALK.",'Harmony +8, stress -6',{harmony:8,stress:-6},"Thanks. I didn't want to sit with this alone.",'relief'],
      ['WHAT WOULD HELP?','Harmony +6, stress -4',{harmony:6,stress:-4},"A call tonight? We can talk about literally anything else.",'waiting'],
      ['WANT A MINUTE FIRST?','Harmony +3, stress -3',{harmony:3,stress:-3},"Yeah. Let me catch my breath. Please keep this between us.",'space']]],
    waiting:['STILL AWAKE?', "That call helped. I can't believe we ranked every kind of cereal.",[
      ["THAT LIST WAS A MESS",'Joy +4, stress -5',{joy:4,stress:-5},'You put oatmeal first. This is on you.','relief'],
      ['HOW ARE YOU FEELING?','Harmony +5, stress -6',{harmony:5,stress:-6},"A little better. You sounded scared too. Are you okay?",'relief']]],
    space:['READY TO TALK',"Thanks for giving me a minute. I think I just want company now.",[
      ['YOU HAVE ME','Harmony +6, stress -6',{harmony:6,stress:-6},"Thanks. We don't have to figure it all out tonight.",'relief'],
      ['I AM NERVOUS TOO','Harmony +5, stress -7',{harmony:5,stress:-7},"I know. I'm glad we can say it out loud.",'relief']]],
    relief:['CHECKING IN',"False alarm. I'm not pregnant. I'm relieved, but how are you doing?",[
      ["GLAD WE TALKED.",'Harmony +6, stress -16',{harmony:6,stress:-16},"Me too. Thanks for listening."],
      ["STILL SHAKEN TOO.",'Harmony +8, stress -12',{harmony:8,stress:-12},"I hear you. Let's take it easy tonight."]]],
    bench:['SIDELINE TALK','A friend asks how the bench feels.',[
      ['ASK FOR HELP','Team +5, confidence +5',{team:5,belief:5},"Of course. I'll show you what coach looks for.",'mentor'],
      ['ASK FOR A MEETING','HC +5, drive +4',{hc:5,drive:4},"Good idea. Ask for one thing to work on first.",'film']]]
  };
  function queue(d,id,delay) {
    if (!stories[id] || d.stories.some(v => v.id === id)) return;
    var story = {id,due:d.tick+delay};
    if (partnerStories.includes(id)) story.partner = d.partner;
    d.stories.push(story);
  }
  function checkStories(x,d) {
    if (d.partner && (!dating(x.s) || d.partner !== x.s.romance.name)) retireText(d);
    d.stories = d.stories.filter(v => stories[v.id] &&
      (!partnerStories.includes(v.id) || (dating(x.s) && (!v.partner || v.partner === x.s.romance.name))) &&
      (!privateStories.includes(v.id) || adultCouple(x)));
  }
  function due(d) {
    const priority = v => privateStories.includes(v.id) ? 2 : v.partner ? 1 : 0;
    return d.stories.filter(v => v.due <= d.tick).sort((a,b) => priority(b)-priority(a));
  }
  var decision;
  function decisions(d) {
    return due(d).map(v => item(stories[v.id][0],privateStories.includes(v.id) ? 'Private message / ' + v.partner : stories[v.id][1],() => {
      if (!d.stories.includes(v)) return;
      decision = v.id;
      if (!v.read) { v.read = true; H.save(); }
      H.open('decision');
    }));
  }
  page('socialEvents',(x,d,s) => {
    var rows = decisions(d);
    return panel('INVITATIONS','REPLY WITHIN TWO WEEKS',rows.length ? rows :
      [link('CHECK MESSAGES',d.stories.length ? 'A reply is coming next week' : 'All caught up','messages')]);
  });
  page('decision',(x,d,s) => {
    var receipt = H.frame?.()?.receipt;
    if (receipt && receipt.id === decision && (!receipt.partner || (dating(s) && s.romance.name === receipt.partner)) &&
        (!privateStories.includes(decision) || adultCouple(x)))
      return {...panel(receipt.title,receipt.reply,[link('MESSAGES','See other conversations','messages')]),receipt,sender:receipt.partner};
    var q = due(d).find(v => v.id === decision) || due(d)[0];
    if (!q) return panel('MESSAGES','CAUGHT UP',[link('OPEN CALENDAR','Make plans','calendar')]);
    var event = stories[q.id];
    var items = event[2].map(([label,detail,e,reply,next,time=0]) => {
      const row = action(x,'event-' + q.id,label,detail,time,e.money < 0 ? -e.money : 0,() => {
        d.stories = d.stories.filter(v => v !== q);
        effect(x,e.money < 0 ? Object.assign({},e,{money:0}) : e,label);
        if (e.team) {
          var friends = active(d);
          var friend = friends.length && pick(friends,q.id + q.due);
          if (friend) {
            friend.bond = clamp(friend.bond + e.team);
            friend.memory = event[0] + ' / ' + label;
            friend.last = d.tick;
            note(d,friend.name,e.team > 0 ? 'Appreciate you showing up.' : 'We should talk.');
          }
        }
        if (next) queue(d,next,1);
        if (!privateStories.includes(q.id)) {
          d.arcs[q.id] = label;
          if (q.partner) {
            const c = d.crush[q.partner] || (d.crush[q.partner] = {bond:0,cool:0});
            remember(d,c,q.partner,{at:d.tick,prompt:event[1],sent:label,reply,partner:true,event:true,detail});
          } else note(d,event[0],label + ' / ' + detail,true);
        }
        var frame = H.frame?.();
        decision = q.id;
        if (frame) frame.receipt = {id:q.id,title:event[0],partner:q.partner,prompt:event[1],sent:label,reply,detail:detail+(next?' / More next week':''),at:d.tick};
      });
      return {...row,go:() => {
        checkStories(x,d);
        if (d.stories.includes(q)) row.go();
      }};
    });
    return {...panel(event[0],event[1],items),sender:q.partner};
  });
  page('messages',(x,d,s) => panel('MESSAGES',due(d).length + ' DECISIONS / NEWEST FIRST',
    decisions(d).concat(d.journal.map(v => reading(v.title,v.text,v.text,v))).concat([link('TEXT A FRIEND','Catch up with someone','contacts')])));
  var photo;
  page('memories',(x,d,s) => panel('PHOTO ALBUM','CAREER MEMORIES',
    d.journal.filter(v => v.photo).map(v => item(v.title,'W' + (v.at+1) + ' / ' + v.text,() => {
      photo = v;
      H.open('photo');
    }))
      .concat([link('HOME','Choose your story or call home','family')])));
  page('photo',(x,d,s) => {
    var entry = d.journal.includes(photo) ? photo : d.journal.find(v => v.photo);
    if (!entry) return panel('PHOTO ALBUM','NO MEMORIES YET',[link('HOME','Choose a background','family')]);
    return {title:entry.title,body:entry.text,entry};
  });
  page('calendar',(x,d,s) => {
    var plans = [
      link('INVITATIONS',due(d).length + ' open / quick replies free','socialEvents'),
      x.setup ? link('RELATIONSHIPS','Check your messages','romance') :
        link('SPONSOR JOBS',d.contracts.filter(c => !c.done).length + ' due this week','nil'),
      act(x,'self','PERSONAL TIME','1 TIME / stress -14, energy +6',{stress:-14,joy:6,energy:6}),
      act(x,'study',x.pro ? 'STUDY FILM' : 'STUDY',x.pro ? '1 TIME / focus +9' : '1 TIME / GPA +0.15, focus +9',{gpa:.15,focus:9,stress:2}),
      link('FRIENDS','Hang out or train together','contacts')
    ];
    if (dating(s)) plans.unshift(link(s.romance.name,(d.tick + hash(s.romance.name)) % 12 === 0 ? 'Birthday this week!' : 'Plan a date','romance'));
    if (d.inventory.console) plans.push(act(x,'games','GAME NIGHT','1 TIME / team +7, joy +4',{team:7,joy:4}));
    if (d.inventory.car || d.inventory.coupe) plans.push(act(x,'trip','ROAD TRIP','1 TIME / $25 / joy +12',{joy:12,family:6},25));
    if (d.inventory.dog) plans.push(act(x,'walk','WALK THE DOG','1 TIME / stress -10',{stress:-10,joy:4}));
    if (d.inventory.gym) plans.push(act(x,'gym','HOME WORKOUT','1 TIME / drive +9, focus +4',{drive:9,focus:4}));
    return panel('CALENDAR',x.time + ' FREE BLOCKS / ' + Object.keys(d.used).length + ' ACTIVITIES DONE',plans);
  });

  function performance(x,d) {
    var update;
    var s = x.s, stats = x.pro?.player?.stats || s.season || {};
    var games = Number(stats.g || stats.games || 0), total = Number(stats.rating || 0);
    var key = d.club + ':' + (stats.year || x.m?.gmlyear) + ':' + games;
    if (games && key !== d.lastGame) {
      var grade = games === 1 ? total : total - d.lastScore;
      if (grade > 10) grade = total / games;
      var good = grade >= 7, poor = grade > 0 && grade < 5;
      if (good || poor) update = good ? 'bigGame' : 'roughGame';
      effect(x,{belief:good ? 8 : poor ? -7 : 2,stress:poor ? 7 : -2,team:good ? 3 : poor ? -2 : 1,
        fans:good ? 150 : poor ? -25 : 35,joy:good ? 6 : poor ? -4 : 2},'GAME DAY');
      if (good) d.timers.hot = d.tick + 2;
      post(d,good ? '@NORTHEND' : poor ? '@FILMROOM' : '@THEBEAT',
        good ? 'Save that tape for draft night.' : poor ? 'Rough one. Back to the film room.' : 'Quietly putting in the work.');
      if (good) {
        note(d,'BIG GAME','A new clip made the local news.',true);
        if (H.news) H.news(x,'HIGHLIGHT REEL','A big game adds 150 new followers on SnapGram.');
      }
    }
    if ((stats.benched || 0) > (d.benched || 0)) {
      update = 'bench';
      d.timers.chip = d.tick + 2;
      effect(x,{belief:-3,drive:5}); queue(d,'bench',0);
    }
    d.benched = stats.benched || 0; d.lastGame = key; d.lastScore = total;
    return update;
  }
  // One incoming relationship prompt at a time. A promised follow-up
  // comes before a random story. The ordinary inbox still gets its turn.
  function partnerWeek(x,d,game) {
    retireText(d);
    if (!dating(x.s)) return;
    const p = x.s.romance;
    p.weeks = (p.weeks || 0) + 1;
    if (due(d).some(q => q.partner === p.name)) return;
    const birthday = (d.tick + hash(p.name)) % 12 === 0;
    const missedMove = d.away && !p.calledAway;
    const occasion = birthday ? 'birthday' : missedMove ? 'move' :
      p.weeks % 12 === 0 ? 'anniversary' : null;
    if (occasion === 'move') p.calledAway = true;
    if (!occasion && p.weeks % 3 === 2) {
      const choices = d.away ? love.openers : [...love.openers,'photo','distance','tickets'];
      const turn = p.storyTurn || 0;
      const id = choices[(hash(p.name) + turn) % choices.length];
      p.storyTurn = turn + 1;
      queue(d,id,0);
      return;
    }
    const reason = occasion || (p.harmony < 35 ? 'repair' : d.stress >= 70 ? 'stress' : game);
    const incoming = love.incoming(p,reason,d.away);
    note(d,p.name,love.scene(incoming)[0]);
    Object.assign(d.journal[0],{incoming,read:false,birthday});
  }
  function rollover(x) {
    var s = x.s, d = bind(x);
    if (d.rolled === x.key) return;
    d.rolled = x.key;
    sync(x,d);
    reconcile(s,d);
    var busy = Object.keys(d.used).length;
    if (dating(s)) {
      if (d.partner !== s.romance.name) { d.partner = s.romance.name; d.away = false; }
      if ((d.tick + hash(d.partner)) % 12 === 0 && !d.used.present && !d.used.date && !d.used.birthday) {
        effect(x,{harmony:-8}); note(d,'MISSED BIRTHDAY','A quick call would have meant a lot.');
      }
      if (s.romance.harmony <= 10) signoff(s,d);
    } else if (d.partner) signoff(s,d);
    d.tick++; d.used = {};
    d.contracts = d.contracts.filter(c => {
      var name = brand(c)[0];
      if (!c.done) {
        c.misses++; effect(x,{rep:-7,stress:5});
        note(d,name,'Missed appearance. No pay and -7 reputation.');
      }
      c.left--; c.done = false;
      if (c.misses >= 2 || !c.left) {
        note(d,name,c.misses >= 2 ? 'Deal cancelled after two misses.' : 'Contract ended. Open to renewing.');
        return false;
      }
      return true;
    });
    owned(d).forEach(k => {
      var b = products[k];
      if (b[3] > (s.money || 0)) {
        delete d.inventory[k]; bank(s,d,resale(k),'SOLD ' + b[0],false);
        note(d,b[0],'Sold to avoid overdue bills.'); return;
      }
      if (b[3]) bank(s,d,-b[3],b[0] + ' UPKEEP',false);
      effect(x,b[5]);
    });
    checkStories(x,d);
    var missedCall = false;
    d.stories = d.stories.filter(v => {
      if (v.id === 'private' && v.due === d.tick) effect(x,{stress:24},'CAN WE TALK?');
      if (d.tick - v.due < 2) return true;
      if (privateStories.includes(v.id) && v.id !== 'relief') missedCall = true;
      else if (v.id === 'relief') effect(x,{stress:-10},'CHECKING IN');
      else note(d,stories[v.id][0],'Invite expired.');
      return false;
    });
    if (missedCall) queue(d,'relief',0);
    partnerWeek(x,d,performance(x,d));
    var options = ['invite','film','home','haircut','mic','mascot','laundry'];
    if (!x.pro) options.push('classmate');
    if (d.contracts.length) options.push('sponsor');
    if (due(d).length < 2) queue(d,options[d.tick % options.length],0);
    effect(x,{family:d.tick - d.lastCall > 2 && d.family > 55 ? -1 : 0,stress:busy >= 6 ? 6 : -2,drive:d.drive > 65 ? -2 : 0,
      joy:d.joy > 65 ? -2 : d.joy < 50 ? 2 : 0});
    if (mood(s).state === 'HOMESICK') effect(x,{stress:5,joy:-3});
  }
  H.week('social',rollover);

  H.mockDate = (x,name='MAYA',away=false) => {
    if (!x.preview) return;
    const d = social(x.s);
    retireText(d);
    d.stories = d.stories.filter(v => !partnerStories.includes(v.id));
    for (const id of ['date','present','opener']) delete d.used[id];
    d.partner = name; d.away = away;
    x.s.romance = {status:'dating',name,harmony:away?15:70};
  };
  function sandbox(x) {
    if (x.preview) return null;
    return panel('TEST ONLY','OPEN A SEPARATE DEBUG PLAYER',[
      item('TELEPORT','Keep your save unchanged',() => H.teleport())
    ]);
  }
  page('storyLab',(x,d,s) => sandbox(x) || panel('STORY TEST','TRIGGER A DECISION',Object.keys(stories).filter(id => !privateStories.includes(id)).map(id =>
    item(stories[id][0],stories[id][1],() => {
      if (partnerStories.includes(id) && !dating(s)) {
        d.partner = 'MAYA'; s.romance = {status:'dating',name:d.partner,harmony:65};
      }
      delete d.used['event-' + id];
      d.stories = d.stories.filter(v => v.id !== id);
      queue(d,id,0); decision = id; x.j.time = 7; H.open('decision');
    }))));
  page('socialLab',(x,d,s) => sandbox(x) || panel('SOCIAL TEST','DEBUG PLAYER ONLY',[
    link('STORY SELECT','Test any decision and follow-up','storyLab'),
    item('NEXT WEEK','Roll all social consequences',() => {
      x.m.gmlweek++;
      if (x.pro) x.pro.week++;
      H.refresh();
    }),
    item('FREE TIME','Restore blocks and actions',() => { x.j.time = 7; d.used = {}; done('7 time'); }),
    item('BIG SPONSOR','Unlock deals and add $50,000',() => {
      d.rep = 95; d.fans = 40000; s.clout = 95; effect(x,{money:50000},'TEST DEPOSIT'); H.open('nil');
    }),
    item('FIRST DATE','Start dating Maya',() => {
      H.mockDate(x); H.open('romance');
    }),
    item('LONG DISTANCE','Test a strained relationship',() => {
      H.mockDate(x,'JULES',true); H.open('romance');
    }),
    ...profiles.map(([name,job]) => item('TEXT FROM ' + name,job,() => {
      H.mockDate(x,name);
      partnerWeek(x,d);
      openPartner(x,d,currentText(d));
    })),
    item('TEAM CAPTAIN','Trust and chemistry at 100',() => {
      d.hc = d.coord = d.team = d.family = 100;
      active(d).forEach(p => { p.bond = p.chem = 100; }); H.open('contacts');
    }),
    item('LOW MORALE','Pressure and burnout',() => {
      d.stress = 100; d.drive = d.belief = d.joy = d.family = d.team = s.focus = 5; H.open('mood');
    }),
    item('PEAK MORALE','Test the mental boost',() => {
      d.stress = 0; d.drive = d.belief = d.joy = d.family = d.team = d.hc = d.coord = s.focus = 100;
      if (dating(s)) s.romance.harmony = 100;
      H.open('mood');
    })
  ]));
})(typeof window !== 'undefined' ? window : null);
