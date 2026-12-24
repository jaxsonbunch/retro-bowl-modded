/* Career phone content. Owned by Journey's existing Career debug gate.
 * No native hooks. Only stable keys and completed exchanges enter a save. */
(function (root) {
  'use strict';
  const H = root?.RBC27Journey;
  if (!H) return;

  // Each text has a prompt and three [player line, harmony, partner line] choices.
  const checkIns = {
    bigGame:[
      ['You just made my dad yell "THAT IS MY GUY" in a restaurant.',
        ['Tell him I heard.',4,'So did the table behind us. They clapped.'],
        ['Did you yell too?',5,'My voice is gone. What do you think?'],
        ['Save me the replay.',3,'I got the play AND him spilling the gravy.']],
      ['We need to discuss the little dance after that play.',
        ['Too much?',3,'The second spin was a choice.'],
        ['You taught me that.',5,'And you somehow did it in the wrong direction.'],
        ['Encore next week?',4,'Let me clear some storage first.']]],
    roughGame:[
      ["Do you want to talk about it or should I tell you what my dog did?",
        ['Dog. Immediately.',4,'He barked himself awake and then blamed the lamp.'],
        ['I keep replaying it.',6,'I know. Want some company while you cool off?'],
        ['I need a little space.',3,"Okay. I'll be around when you want to talk."]],
      ['Hey. You can take the long way home. I have time.',
        ['Stay on the phone?',5,"Of course. Tell me what happened when you're ready."],
        ['I let everyone down.',4,"Hey, nobody out there did it all by themselves."],
        ['Can we just be quiet?',6,"Yeah. You might hear me doing dishes though."]]],
    bench:[
      ['I know you wanted more snaps. How are you holding up?',
        ['Honestly? Frustrated.',6,'Fair. You worked all week for that shot.'],
        ["I'll get the next one.",4,"I know. That's why I still bring my sign."],
        ['I owe you a refund.',3,'My ticket was free. I will take a pretzel.']]],
    stress:[
      ['Your last three texts just said "yeah". Are you okay?',
        ["I'm stretched thin.",6,'Want to tell me which part is the worst?'],
        ['Can I call later?',4,"Yes. No rush, I'm around."],
        ['Yeah.',1,'Incredible commitment to the bit.']],
      ['You went quiet halfway through a story. Want a minute?',
        ['A few, actually.',4,"Take your time. I'll save your place."],
        ["It's been a lot.",6,"You don't have to make it funny for me. I'm here."],
        ['I forgot the ending.',3,'Me too. Something about an extremely tall duck?']]],
    repair:[
      ["I miss when we talked because we wanted to, not just to check in.",
        ['I miss it too.',5,'Can we do a whole call without multitasking?'],
        ['I have been distant.',6,'Thanks for saying that. I thought it was just me.'],
        ['We talk all the time.',-2,'We send each other the same two words every night.']],
      ["I had news and I didn't know if you had time to hear it.",
        ['You have me now.',5,'Okay. I got the spot I tried out for!'],
        ['I owe you an apology.',6,'Thank you. I really wanted to tell you first.'],
        ['Is this about practice?',-2,"For once, it has absolutely nothing to do with practice."]]],
    birthday:[
      ['I have accepted my first birthday gift. A coupon for one tire.',
        ['Happy birthday!!',5,'Thank you! Three more birthdays and I have a set.'],
        ['Cake for breakfast?',6,'Already on my second slice. You know me too well.'],
        ['Was it from my uncle?',4,'Yes. He also signed the envelope twice.']]],
    anniversary:[
      ['Remember how nervous we were on our first date?',
        ['I rehearsed saying hi.',6,'You said "good morning" at 7 PM. I loved it.'],
        ['I was very smooth.',4,'You tried to shake my hand. Twice.'],
        ["I'd do it all again.",5,"Me too. Even the painfully long goodbye."]]],
    move:[
      ['It just hit me that I have to check the clock before calling you.',
        ['Set a regular time?',6,'Yes. Something we can both look forward to.'],
        ['I miss you already.',5,'Same. I kept the goofy note from your bag.'],
        ['Voice notes for now?',4,'Good. I have a very long story about the bus.']]]
  };

  // One free outgoing text per week, independent of answering messages.
  const starters = [
    ['CHECK IN', [
      ['How did today go?', "I did the thing I was scared of. I wish you could've seen it."],
      ['Best part of your day?', 'A little kid said I look like a superhero. Yours?'],
      ['Anything on your mind?', 'Yeah. Can I tell you the entire story in the wrong order?']
    ], {harmony:4,stress:-2}],
    ['MAKE HER LAUGH', [
      ['I pulled a muscle waving.', 'Did you at least make the wave back to the bench?'],
      ['Coach said to work on us.', 'I bet he said "your routes" and you heard what you wanted.'],
      ['Are we film official?', 'Yes. I circled you in red and drew several little hearts.']
    ], {harmony:2,joy:5}],
    ['SAY SOMETHING SWEET', [
      ['I like your real laugh.', 'The one where I sound like a car trying to start?'],
      ['I saved you the window seat.', 'You remembered. That just made my whole day.'],
      ['I still get butterflies.', 'Good. I changed outfits three times for a video call.']
    ], {harmony:5,joy:2}],
    ['ASK FOR SUPPORT', [
      ['Could use a pep talk.', 'Feet under you. Eyes up. You earned this. How was my coach voice?'],
      ['Can I vent for a sec?', 'Go for it. Do you want ideas or just someone on your side?'],
      ['My head is really loud.', "I'm here. Start anywhere. We have time."]
    ], {harmony:2,stress:-6}],
    ['WOULD YOU RATHER', [
      ['Fight one giant goose?', 'No. I have met a normal goose and that was plenty.'],
      ['Read minds or fly?', 'Fly. Your face already tells me what you are thinking.'],
      ['Sing or dance forever?', 'Sing. You have seen me try to dance. People got hurt.']
    ], {harmony:3,belief:3}]
  ];

  // Plan, price, effects, photo caption and the follow-up she sends.
  const dates = [
    ['MINI GOLF',18,{harmony:8,joy:6},'She banked the winner off your shoe.','gfPutt'],
    ['ARCADE NIGHT',25,{harmony:7,stress:-8},'Two hours, 600 tickets and one tiny frog.','gfFrog'],
    ['PICNIC',12,{harmony:9,focus:4},'You got the good bench. The ducks got lunch.','gfDucks'],
    ['DANCE LESSON',20,{harmony:7,belief:6},'You got the steps right once. Nobody filmed it.','gfDance'],
    ['SUNSET WALK',0,{harmony:6,stress:-9},'You took the long route back.','gfSunset'],
    ['MEET THE FAMILY',0,{harmony:8,family:6},'She found the family tape of your first touchdown.','gfFamily'],
    ['MOVIE SYNC',0,{harmony:6,joy:5},'You hit play together. Almost.','gfMovie',true],
    ['CO-OP NIGHT',0,{harmony:7,stress:-5},'One puzzle left and both controllers survived.','gfGame',true],
    ['PLAYLIST SWAP',0,{harmony:7,focus:4},'Two playlists, one suspiciously identical love song.','gfSongs',true],
    ['TWO KITCHENS',14,{harmony:9,joy:4},'Same recipe on a call. Two wildly different results.','gfRecipe',true]
  ];
  const gestures = [
    ['WRITE A NOTE',0,{harmony:4,joy:2},'I folded it back up and put it inside my phone case.'],
    ['SEND A VOICE NOTE',0,{harmony:3,stress:-4},'The singing was brave. The last part was really sweet.'],
    ['GOOD LUCK TEXT',0,{harmony:3,belief:3},'I needed that today. Good luck to you too!'],
    ['PRINT A PHOTO',6,{harmony:5,joy:3},'We look ridiculous. It is going on my wall immediately.'],
    ['FAVORITE SNACKS',12,{harmony:6,stress:-3},'You remembered the sour ones! I am hiding these.'],
    ['CARE PACKAGE',35,{harmony:8,joy:4},'You packed everything except yourself. Next time?'],
    ['SEND A HOODIE',45,{harmony:9,joy:4},'Thank you. This is a permanent transfer. No portal.']
  ];
  const dateStories = {
    gfPutt:['OFFICIAL REVIEW','The mini golf place wants a ruling. Is your shoe part of the course?',[
      ['COUNT THE SHOT','Harmony +4',{harmony:4},'A gracious loser. I have updated the trophy.'],
      ['I WANT A REMATCH','Joy +5',{joy:5},"Wear smaller shoes this time."]]],
    gfFrog:['NAME OUR FROG','That arcade frog needs a name before I can put him on my desk.',[
      ['COACH HOPS','Harmony +4',{harmony:4},'He already looks disappointed in me. Perfect.'],
      ['SIX HUNDRED','Joy +5',{joy:5},'In memory of every ticket we lost. Beautiful.']]],
    gfDucks:['PICNIC REPORT','The ducks were waiting on our bench today. They remember us.',[
      ['WE HAVE FANS','Belief +4',{belief:4},'You do. I have a loaf of bread to replace.'],
      ['WE OWE THEM RENT','Harmony +4',{harmony:4},'Payable in peas, apparently.']]],
    gfDance:['EIGHT COUNT','I think I figured out why we kept turning in opposite directions.',[
      ['TWO LEFT FEET?','Joy +4',{joy:4},'Between the two of us? At least three.'],
      ['TEACH ME AGAIN','Harmony +5',{harmony:5},'Deal. This time we start facing each other.']]],
    gfSunset:['THE LONG WAY','I went back to our spot. It gets even better after sunset.',[
      ['SAVE ME A SEAT','Harmony +4',{harmony:4},'Always. The nicer side of the bench is yours.'],
      ['SEND ME THE VIEW','Stress -5',{stress:-5},'Sending it now. That little dot is the moon, I swear.']]],
    gfFamily:['FAMILY FILM','Your family sent the rest of that video. You ran the wrong way!',[
      ['I WAS FOUR','Joy +5',{joy:5},'And already arguing with the ref.'],
      ['THEY LIKE YOU','Family +5',{family:5},'I think so too. I got invited back without you.']]],
    gfMovie:['NO SPOILERS','I was eleven minutes ahead. Did I ruin the ending on our call?',[
      ['I FELL ASLEEP','Stress -4',{stress:-4},'That explains the very loud breathing during the chase.'],
      ['I LIKED YOUR VERSION','Harmony +4',{harmony:4},'Next time I will do all the voices.']]],
    gfGame:['FINAL BOSS','The last puzzle needs both of us to stand still for ten seconds.',[
      ['CUT ME SOME SLACK','Joy +4',{joy:4},'You jumped off the platform nine times.'],
      ['I TRUST YOU','Harmony +5',{harmony:5},'Thank you. Now please take your thumb off the stick.']]],
    gfSongs:['TRACK SEVEN','That song we both picked came on in a store and I grinned like an idiot.',[
      ['THAT IS OUR SONG','Harmony +5',{harmony:5},'Officially? Okay. I am grinning again.'],
      ['ON REPEAT HERE TOO','Stress -5',{stress:-5},'Good. We can both ruin our year in music.']]],
    gfRecipe:['DINNER UPDATE','I figured out the recipe. One clove of garlic is not the entire bulb.',[
      ['I HAD A FEELING','Joy +4',{joy:4},'You could have said something while I was peeling it.'],
      ['WE CAN TRY AGAIN','Harmony +4',{harmony:4},'Tomorrow. I need to air out this room.']]]
  };

  var girlfriendTalk = {
    MAYA:[
      ["Got a great shot of you midair. Your mouthguard is midair too.",
        ["Separate flight plans.",6,"Yours landed first. By a lot."],
        ["How's the lighting?",4,"Gorgeous. Even the spit caught a little sun."],
        ["Delete it please.",3,"Done. The grass shot after it was pretty good too."]],
      ["They picked my photo for the front page. My hands are shaking.",
        ["That's my girl!",5,"My mom bought eleven copies. Eleven."],
        ["Which one won?",6,"The empty stands in the rain. You noticed that one first."],
        ["You famous now?",3,"My name is in six point type. I'm staying humble."]],
      ["I set a ten second timer and still missed our group photo.",
        ["How far did you run?",4,"The long way. There was a very small fence."],
        ["Any part of you in it?",5,"One elbow. Pretty sure it's mine."],
        ["Let's frame the elbow.",6,"Finally somebody gets my work."]],
      ["I took 400 pictures today and don't like a single one.",
        ["Can I see your fave?",3,"Maybe tomorrow. My eyes need the night off."],
        ["Camera down. You okay?",6,"Yeah. It helps hearing I can call it a day."],
        ["Even the dog ones?",4,"Okay, the one with his head out the window can stay."]],
      ["You know when I can tell you're actually smiling in a photo?",
        ["When we win?",3,"Sometimes. You've got a pretty convincing win face."],
        ["When you're in it?",6,"Yeah. And now I've got the same stupid grin."],
        ["When there's food?",5,"Close. Pizza gets a very specific eyebrow raise."]]
    ],
    JULES:[
      ["I need a quote. Something besides 'one game at a time.'",
        ["One play at a time.",3,"My delete key just sighed."],
        ["Our line deserves ink.",6,"Now we're talking. I've got a whole page for them."],
        ["I love the editor.",5,"Source appears biased. Editor agrees."]],
      ["I nearly printed 'Coach calls team meeting' as 'team melting'.",
        ["How hot was practice?",6,"Hot enough that three people thought it was accurate."],
        ["How close was it?",4,"My finger was ON the button."],
        ["I saw nothing.",5,"And that is why you're my favorite witness."]],
      ["Trivia asked who won the title the year I was born. I froze.",
        ["What'd you write?",5,"I wrote 'a very good team' and drew a little trophy."],
        ["You're still my pick.",6,"Good. We need someone who knows every stadium snack."],
        ["Sports editor, huh?",2,"Careful. You missed the question about your own mascot."]],
      ["My first column got a mean comment. Why did I read it twice?",
        ["I read it twice too.",3,"The column or the comment? Please say the column."],
        ["Want me to read it?",4,"The column, yeah. I could use a second opinion."],
        ["That ending stuck.",6,"The line about the empty bus? I rewrote that eight times."]],
      ["Settle this. Is it okay to eat chips during an interview?",
        ["Who was eating?",6,"Me. The recording is all crunch with a little defense."],
        ["Depends on the chips.",4,"Kettle cooked. Yeah, I hear it now."],
        ["Absolutely not.",3,"Tough but fair. I miss the person I was before lunch."]]
    ],
    SAM:[
      ["I snapped a drumstick and the other half landed in a tuba.",
        ["Did you get it back?",4,"Yeah. He tipped it over and two pencils came out too."],
        ["New sound unlocked.",6,"We're calling it the clonk. Very expensive to repeat."],
        ["Was he mad?",5,"He laughed so hard we both missed the next eight bars."]],
      ["I have to count us in tonight. Last time I went 1, 2, 3, 5.",
        ["Four's overrated.",5,"That's what I've been telling the bass player."],
        ["Want to practice?",6,"Okay. You hold up fingers. I'll try not to laugh."],
        ["At least you went up.",3,"The bar is on the floor and I am grateful."]],
      ["Our singer wrote a song about her ex. It's nine minutes long.",
        ["How long'd they date?",6,"Eight minutes, according to our guitarist."],
        ["Any good?",4,"The first breakup is great. There's a second breakup."],
        ["Drum solo?",5,"Two. One for each side of the argument."]],
      ["Finally nailed that fill I kept messing up. Nobody was there.",
        ["I know how hard it was.",6,"You heard it through the wall so many times. Thank you."],
        ["Even the neighbors?",4,"Somebody tapped back. I'm counting that as applause."],
        ["Encore!",5,"Let me stretch first. My arms are cooked."]],
      ["You tap the beat on my hand when we walk. Did you know that?",
        ["Oh no. Am I in time?",5,"Surprisingly, yes. Unless we pass a bakery."],
        ["Does it bug you?",4,"No. I'm the one who started it."],
        ["Learned it from you.",6,"I was hoping you'd say that. That's our song."]]
    ],
    RILEY:[
      ["My watch says my fastest mile was on the bus. Do I keep it?",
        ["How fast was it?",4,"Two minutes. We even stopped for a light."],
        ["Put the bus on relay.",6,"Great straightaway speed. Awful handoffs."],
        ["I need that workout.",5,"Three sets of sitting down. Rest between sets."]],
      ["Some kid yelled 'go, lady!' on my last lap. I found another gear.",
        ["Go, lady!",6,"Weirdly, it works over text too."],
        ["How'd you finish?",5,"Passed two people. Almost went back for a high five."],
        ["Lady?",3,"Yeah. I aged about twelve years on the turn."]],
      ["I hate how one bad split can ruin a whole good day.",
        ["What went right?",6,"My start. Best one all month. I forgot about that."],
        ["Tomorrow's a new one.",3,"Yeah. Can I be annoyed for ten more minutes first?"],
        ["Been there. It stings.",5,"It does. Thanks for not trying to coach me out of it."]],
      ["I stopped on my run to help a turtle cross the path.",
        ["Which way was he going?",5,"Back where I found him, apparently."],
        ["Did he beat you?",4,"On adjusted time, yes."],
        ["Was he a good sport?",6,"Zero eye contact. Ice cold competitor."]],
      ["I found a trail with a little bench at the top. You'd love it.",
        ["How far up is 'up'?",4,"Don't look at the map. It looks worse on paper."],
        ["Room for two?",6,"Yeah. I sat on one end to see what your view would be."],
        ["I'm bringing snacks.",5,"Good. I ate mine before I got to the trail."]]
    ],
    SKYE:[
      ["I found your exact jacket at the thrift store. Check your closet.",
        ["Still here. We're safe.",4,"Okay good. I was about to negotiate quite aggressively."],
        ["Check the left pocket.",6,"There's a tiny plastic dinosaur. Please explain."],
        ["Buy it. We can match.",5,"Already did. I was hoping you'd say that."]],
      ["My outfit post has 80 comments. All about the dog in the back.",
        ["What's he wearing?",5,"One sock. Apparently he's a genius."],
        ["I liked the green coat.",6,"You noticed the coat! You get to stay."],
        ["Tag him.",3,"He's got twice my followers. He can tag me."]],
      ["I tried to hem my jeans. One ankle is getting a lot more sun.",
        ["Call it a limited run.",6,"One pair ever made. For everyone's sake."],
        ["Can you fix it?",4,"Yes, if I'm emotionally ready to own shorts."],
        ["Show me.",5,"Only if you promise to look at both legs equally."]],
      ["A shop asked to feature my designs. I thought it was spam.",
        ["How'd you find out?",4,"They called. I had them blocked. Twice."],
        ["Which piece goes first?",6,"The patchwork bag. You held the pins for that one."],
        ["You're going big time.",5,"I just called my grandma and she cried. Now I'm crying."]],
      ["Be honest. Did you pick your shoes in the dark this morning?",
        ["They're both blue.",3,"One is green and it knows it."],
        ["I missed your advice.",5,"My first tip is to turn the light on."],
        ["I dressed for chaos.",6,"You know what? The confidence is pulling it together."]]
    ]
  };
  var everydayTalk = [
    ["My mom asked if you're eating enough. I said I've seen you try.",
      ["What'd she say?",5,"She asked what size pan. I said both."],
      ["Please defend me.",4,"I did. I told her you leave the decorative fruit alone."],
      ["Tell her I miss her.",6,"She said 'him too' and put a heart by your name."]],
    ["I keep thinking about our first date. Were you nervous?",
      ["I read the menu twice.",6,"I read the fire exit plan. Twice."],
      ["Could you tell?",4,"You thanked me for letting you sit in your own chair."],
      ["Honestly? Terrified.",5,"Same. I practiced saying hi in the mirror."]],
    ["I need a second opinion. Can a pancake be too big?",
      ["Define 'big'.",6,"I had to flip it with a second pan."],
      ["Never.",5,"I knew I could count on you. The kitchen disagrees."],
      ["Is it still round?",4,"At this point it's a map of Florida."]],
    ["Somebody asked what you do for fun and I said 'nap'.",
      ["I'm a two-way sleeper.",5,"Couch AND bed. Scouts love the versatility."],
      ["I also eat.",3,"True. Sometimes halfway through a nap."],
      ["You forgot bugging you.",6,"That's my favorite thing you do. Don't tell anyone."]],
    ["Sometimes I feel like everyone asks about you before me.",
      ["How are YOU doing?",5,"A little tired. I needed somebody to ask."],
      ["I didn't realize.",4,"I know. I just wanted you to hear it from me."],
      ["You deserve better.",6,"Thanks. I like being us. I still like being me too."]],
    ["My grandma just asked when you're coming over to fix the TV.",
      ["Is it on input two?",5,"Please never let her find out how easy this is."],
      ["She just misses me.",6,"She unplugged it herself last time. You're onto her."],
      ["What's my hourly rate?",3,"Two cookies. Three if you stay for the whole story."]],
    ["I dreamed you traded me for a vending machine.",
      ["What kind of snacks?",2,"You're asking some disappointing questions."],
      ["I reject the trade.",6,"Good. Dream you owes me a serious apology."],
      ["That's a terrible deal.",5,"Thank you. It didn't even take cards."]],
    ["You always walk on the road side of the sidewalk. I noticed.",
      ["Did my dad tell you?",4,"No, but now I know where you got it."],
      ["You notice everything.",5,"Only the stuff I like. So, a lot."],
      ["I like looking out.",6,"I know. That's why I take the side with the sprinklers."]],
    ["Do we have to tell people how long it took us to park?",
      ["We were sightseeing.",6,"Beautiful view of the same shopping cart six times."],
      ["Only if they ask.",4,"The guy who waved us in knows too much."],
      ["Blame me.",5,"Deal. But I'll leave out the part with the cone."]],
    ["I found that little note you left in my bag. Keeping it.",
      ["Even with the typo?",5,"Especially the typo. I love you 'a latte' too."],
      ["I meant every word.",6,"I know. I read it again before I went in."],
      ["My pen barely worked.",4,"The last line was basically engraved."]],
    ["I put your number on my nails. Just realized they're backwards.",
      ["Hold up a mirror.",5,"You just saved me forty minutes and a lot of cotton balls."],
      ["New number for me?",4,"I admire your commitment to making this work."],
      ["Still my biggest fan.",6,"With my hands crossed, yes."]],
    ["I got good news and reached for my phone before I even sat down.",
      ["Wait, what happened?",5,"I got the spot! I had to check the list three times."],
      ["I get to hear it first?",6,"Always. I got picked! I wish you could see my face."],
      ["Should I sit down too?",4,"Yes. I got picked and I'm about to tell the long version."]]
  ];
  var distanceTalk = [
    ["I paused our show when you called. You were watching it too?",
      ["What minute are you on?",6,"Twelve. I rewound so we'd be at the same part."],
      ["No spoilers.",4,"My face on the next call might be a problem."],
      ["I miss our couch.",5,"Me too. Even the part with the spring."]],
    ["I typed 'come look at this' and remembered you're miles away.",
      ["Tell me everything.",6,"A guy is walking a rabbit. It's wearing a tiny backpack."],
      ["Send a picture?",4,"It's too far away now. Imagine a very busy rabbit."],
      ["I do that too.",5,"Makes me feel a little less silly."]],
    ["We fell asleep on the phone. You were arguing with your alarm.",
      ["Who won?",6,"The alarm. Split decision after three snoozes."],
      ["Did I wake you?",5,"A little. Hearing you made it easier to get up."],
      ["I don't remember that.",4,"You called it 'sir' and asked for five more minutes."]],
    ["I made a list of things I want to do when I see you.",
      ["What's first?",6,"A hug long enough for somebody to say excuse me."],
      ["Please say tacos.",4,"Number two. You're very consistent."],
      ["Can we do nothing too?",5,"I left a whole afternoon blank for exactly that."]],
    ["Everybody's going out in pairs tonight. I miss having you here.",
      ["I miss that too.",6,"Even the part where we spend an hour picking a place?"],
      ["Want some company?",5,"Yeah. Even just hearing about your day would be nice."],
      ["Go have fun for me.",3,"I'll try. I just needed to say it out loud."]],
    ["I mailed you something. The guy at the counter shook it twice.",
      ["Should I be scared?",4,"Only if you fear crumbs."],
      ["You remembered!",6,"Of course. They only make that flavor once a year."],
      ["Is it fragile?",5,"It started out as cookies. It may arrive as cereal."]]
  ];

  var coupleOpeners = ['gfVoice','gfToast','gfQuiet','gfBooth','gfSketch','gfGeese','gfFolder','gfPuzzle'];
  var coupleStories = {
    gfVoice:['WRONG CHAT','I just sent Dad a voice note about your smile. Meant it for my friend.',[
      ['DID HE AGREE?','Confidence +4, joy +3',{belief:4,joy:3},"All he said was 'send tape.' I'm getting the close-ups.",'gfTape'],
      ['NEED A DISTRACTION?','Harmony +4, stress +2',{harmony:4,stress:2},'He likes fishing. Quick, ask him about the lake.','gfLake']]],
    gfTape:['FILM REVIEW','Dad graded your smile an 8. Says you look down too early.',[
      ['I WAS LOOKING AT YOU.','Harmony +6, confidence +2',{harmony:6,belief:2},"Oh. Okay. I'm keeping that line to myself."],
      ['REQUEST A RECOUNT.','Drive +4, joy +2',{drive:4,joy:2},"I challenged it. We're down a timeout but you got a 9."]]],
    gfLake:['GONE FISHING','You asked Dad about the lake. He just sent chapter 4.',[
      ["I'M TAKING NOTES.",'Focus +4, harmony +3',{focus:4,harmony:3},'His favorite part is coming up. The day he almost saw a bass.'],
      ['RESCUE ME THIS TIME.','Stress -4, joy +2',{stress:-4,joy:2},'Told him your phone fell in the lake. He knows a guy.']]],
    gfToast:['THE TOAST','My aunt wants me to give a toast at her wedding. How do I start?',[
      ['HOW DID THEY MEET?','Harmony +4, focus +2',{harmony:4,focus:2},'She hit his parked car. Wait, that could actually work.','gfDent'],
      ['GO FOR A LAUGH.','Joy +4, drive +2',{joy:4,drive:2},"I'm testing material on my little cousin. He's a tough crowd.",'gfHeckle']]],
    gfDent:['FIRST IMPRESSIONS','I used the story about their first dent. My aunt got all teary.',[
      ['YOU NAILED IT.','Harmony +5, confidence +2',{harmony:5,belief:2},'She asked me to write it down for their album.'],
      ["HOW'S THE CAR?",'Joy +5, harmony +1',{joy:5,harmony:1},"Still dented. He says it's where she left her number."]]],
    gfHeckle:['TOUGH CROWD',"My cousin yelled 'wrap it up' at the wedding. He's six.",[
      ["HOW'D YOU HANDLE IT?",'Harmony +5, stress -2',{harmony:5,stress:-2},'I handed him the mic. Suddenly a very shy little guy.'],
      ['HIRE HIM FOR FILM.','Joy +5, focus +2',{joy:5,focus:2},"He'll do it for a juice box and the remote."]]],
    gfQuiet:['THE RIDE HOME','After a game you go quiet. I never know if you want me to call.',[
      ['SEND ME A DOT.','Harmony +4, focus +3',{harmony:4,focus:3},"One dot means I'm here. Two dots back if you want a call?",'gfDots'],
      ['CALL. WE CAN BE QUIET.','Harmony +6, stress -2',{harmony:6,stress:-2},"I'd like that. You can listen to me get ready for bed.",'gfSilence']]],
    gfDots:['MORSE CODE','I sent a dot. You sent two. Then your pocket sent 43.',[
      ['MY POCKET MISSED YOU.','Joy +4, harmony +3',{joy:4,harmony:3},'Tell it I miss it too. And the guy who carries it around.'],
      ['IT HELPED. THANK YOU.','Harmony +5, stress -4',{harmony:5,stress:-4},'Good. No need to explain a whole game on the ride back.']]],
    gfSilence:['STILL THERE?','That quiet call was nice. Did you hear me drop my toothbrush?',[
      ['TWICE.','Joy +4, harmony +2',{joy:4,harmony:2},'Three times. I put down a towel.'],
      ['I FELL ASLEEP.','Stress -5, focus +2',{stress:-5,focus:2},'I figured. The bus hit a bump and you apologized to it.']]],
    gfBooth:['ON THE AIR','I got a tryout at the radio station! They need a 20-second intro.',[
      ["LET'S DO A TAKE.",'Focus +4, harmony +3',{focus:4,harmony:3},"Okay, hit record. If I say 'um' just hold up a finger.",'gfRecord'],
      ['BE MY GUEST DJ.','Joy +4, drive +2',{joy:4,drive:2},"You're my entire audience. Better make it count.",'gfRequest']]],
    gfRecord:['TAKE TWO','I sent the intro we recorded. They want me back for a second round!',[
      ['KNEW YOU HAD IT.','Confidence +3, harmony +4',{belief:3,harmony:4},'You were more nervous than me. I could hear you holding your breath.'],
      ['SAME TIME TOMORROW?','Harmony +6, focus +2',{harmony:6,focus:2},'Yes please. We might need more fingers for the ums.']]],
    gfRequest:['FIRST REQUEST','They played my demo on air! Did you hear the little dedication?',[
      ["WAS I 'SWEET FEET'?",'Confidence +4, joy +3',{belief:4,joy:3},'I panicked. It was that or your entire legal name.'],
      ['I MISSED IT. REPLAY?','Harmony +3, stress -3',{harmony:3,stress:-3},'Sending it now. Mom recorded it right next to the blender.']]],
    gfSketch:['NO PEEKING','Draw each other from memory? One minute. No looking at my profile.',[
      ['PENCIL READY.','Focus +3, joy +4',{focus:3,joy:4},"You'll know which one is you because I'm labeling it.",'gfDrawing'],
      ['CAN WE USE EMOJIS?','Joy +5, focus -2',{joy:5,focus:-2},'Fine. You get five. Choose carefully.','gfEmoji']]],
    gfDrawing:['THE PORTRAIT','I put your drawing of me on my wall. Is that a crown or my hair?',[
      ["YOU'RE ROYALTY.",'Harmony +5, confidence +2',{harmony:5,belief:2},'Then by royal decree you need to work on noses.'],
      ['IT STARTED AS HAIR.','Joy +5, stress -2',{joy:5,stress:-2},'I love it. You even got the weird little bit that sticks out.']]],
    gfEmoji:['FIVE LITTLE ICONS','You picked a sun, a heart, a star, a flower and a TRACTOR?',[
      ['YOU PULL ME IN.','Joy +5, harmony +3',{joy:5,harmony:3},'I walked right into that one. Out loud groan in a quiet room.'],
      ['I MEANT THE TAXI.','Stress -3, harmony +1',{stress:-3,harmony:1},'Oh good. That clears up absolutely nothing.']]],
    gfGeese:['THE STANDOFF',"A goose is guarding the parking lot. He's reading my every move.",[
      ['SEND ME THE FILM.','Joy +5, focus +2',{joy:5,focus:2},'Look closely. See the second one hiding behind the van?','gfCoverage'],
      ['TAKE THE LONG WAY.','Harmony +4, stress -2',{harmony:4,stress:-2},"Going around the block. If he follows me I'm changing my name.",'gfBakery']]],
    gfCoverage:['DOUBLE COVERAGE','The rec center wants a caption for my shot of the two geese.',[
      ['TWO DEEP. NO FLY ZONE.','Joy +4, drive +2',{joy:4,drive:2},"Perfect. I'm adding a little depth chart. Beak, wingspan, attitude."],
      ["HONK IF YOU'RE OPEN.",'Harmony +3, joy +4',{harmony:3,joy:4},'I told them you wrote it. I have a reputation to protect.']]],
    gfBakery:['THE DETOUR','That long way around the geese took me past a tiny bakery.',[
      ['WHAT DID YOU GET?','Harmony +4, joy +3',{harmony:4,joy:3},'A peach pie the size of a quarter. I inhaled it by accident.'],
      ['SAVE THE SPOT FOR US.','Harmony +6, stress -2',{harmony:6,stress:-2},'Pinned it. The route with zero geese adds six minutes. Worth it.']]],
    gfFolder:['RAINY DAY FOLDER',"I'm making a folder for rough days. Can you send me something?",[
      ['MY WORST OUTTAKES.','Joy +4, confidence -1',{joy:4,belief:-1},'If this is the one with the sliding door, I already have it.','gfBloopers'],
      ['A NOTE FOR FUTURE YOU.','Harmony +5, focus +2',{harmony:5,focus:2},"Okay. I'll wait to open it until I really need it.",'gfLetter']]],
    gfBloopers:['EMERGENCY LAUGHS','Bad morning. Then I watched you lose a footrace to a shopping cart.',[
      ['THAT CART JUMPED.','Joy +5, drive +2',{joy:5,drive:2},'It had one bad wheel and you had a head start.'],
      ['WHAT HAPPENED TODAY?','Harmony +6, stress +1',{harmony:6,stress:1},'A friend bailed on me again. Can I tell you about it?']]],
    gfLetter:['FUTURE ME',"I read your note today. I didn't know you noticed those little things.",[
      ['MY TURN. WRITE BACK?','Harmony +4, confidence +4',{harmony:4,belief:4},"Already started. I'm on the part where you wait up for me."],
      ['WANT TO TALK ABOUT IT?','Harmony +6, stress -2',{harmony:6,stress:-2},"Yeah. I don't need advice. I just want to hear your voice."]]],
    gfPuzzle:['ONE CLUE LEFT',"Crossword help. Four letters. 'Something a player might drop.'",[
      ['BALL.','Focus +4, confidence -1',{focus:4,belief:-1},"Painful but fair. I'm writing it in pen.",'gfBall'],
      ['HINT.','Harmony +4, joy +2',{harmony:4,joy:2},'Interesting. Are you dropping one right now?','gfHint']]],
    gfBall:['IN INK','The answer was PASS. I drew a football over the entire corner.',[
      ['PARTIAL CREDIT?','Joy +5, drive +2',{joy:5,drive:2},'My grandma does these with me. She said absolutely not.'],
      ["NEXT ONE'S ON ME.",'Harmony +4, focus +3',{harmony:4,focus:3},'Grandma wants to know how you are with ancient rivers.']]],
    gfHint:['MESSAGE RECEIVED',"I made you a crossword about us. First clue. What's our song?",[
      ['THE ONE YOU HUM.','Harmony +6, joy +2',{harmony:6,joy:2},'You recognized it? I only know four notes.'],
      ['HOW MANY LETTERS?','Focus +4, harmony -2',{focus:4,harmony:-2},'You are dangerously close to getting a puzzle about my dog.']]]
  };
  // Keep inbox and on-demand rotations separate. A weekly prompt is an
  // index into its own pool, so reopening the phone can't change the text.
  const inbox = {...checkIns, ...girlfriendTalk, away:distanceTalk, any:everydayTalk};
  function incoming(p,reason,away) {
    const n = p.inboxTurn || 0;
    const fallback = away && n % 2 === 0 ? 'away' :
      girlfriendTalk[p.name] && n % 2 === 0 ? p.name : 'any';
    const seen = p.seen || (p.seen = {});
    const key = reason && checkIns[reason] && p.lastTopic !== reason ? reason : fallback;
    if (key === fallback) p.inboxTurn = n + 1;
    const i = (seen[key] || 0) % inbox[key].length;
    seen[key] = i + 1;
    p.lastTopic = key;
    return {key,i};
  }
  function scene(id) { return inbox[id?.key]?.[id?.i]; }
  function conversation(name,turn,away,classic,history) {
    if (turn < 2) return classic[turn];
    const personal = girlfriendTalk[name] || [];
    const topics = [];
    for (let i=0; i<everydayTalk.length; i++) {
      if (personal[i]) topics.push(personal[i]);
      topics.push(everydayTalk[i]);
      if (classic[i+2]) topics.push(classic[i+2]);
      if (away && distanceTalk[i]) topics.push(distanceTalk[i]);
    }
    const start = (turn-2) % topics.length;
    for (let i=0; i<topics.length; i++) {
      const row = topics[(start+i)%topics.length];
      if (!history.some(line => line.prompt === row[0])) return row;
    }
    return topics[start];
  }
  H.relationships = {starters, dates, gestures, incoming, scene, conversation,
    openers:coupleOpeners, stories:{...coupleStories,...dateStories}};
})(typeof window !== 'undefined' ? window : null);
