/*
 * RBC27 career events: what happens to you between games. The writers' file.
 *
 * No code to learn: copy an entry and change the words and numbers.
 *
 * EVENTS show as the native two-button dilemma card before a game (in place
 * of a native QB dilemma, crEventChance of the time). Each one:
 *   id      unique, never reuse one (saves remember which you have seen)
 *   title   card title, short
 *   text    the situation, under ~180 characters. Tokens below.
 *   weight  how often it comes up next to the others (1 = normal)
 *   when    who it can happen to (all optional):
 *             year: [1, 4], week: [lo, hi]   college year / week range
 *             single / dating                relationship status
 *             minClout / maxClout            fame 0-100
 *             minGpa / maxGpa                grades 0.0-4.0
 *             minFocus / maxFocus            focus 0-100
 *             minCoach / maxCoach            coach meter 0-100
 *             hurt                           playing through an injury
 *             flag / noFlag                  a flag an earlier choice set (or didn't)
 *             deals / noDeals                has NIL deals running (or none)
 *             rival                          this week's opponent is a rival
 *             romanceWeek                    not before week crRomanceWeek of year 1
 *             once                           only ever once
 *             chance                         extra roll, 0-1
 *   a, b    the two buttons: label (10 letters max), fx (effects), result
 *           (the follow-up line). Effects, all optional:
 *             coach, team, fans     native meters, about -15..+15
 *             energy                your condition, about -25..+25
 *             xp                    XP toward your next level-up, 0..60
 *             focus                 -30..+20 (under 60 = shakier throws)
 *             gpa                   -0.5..+0.3 (under 2.0 at midterms/finals = suspended)
 *             clout                 fame, -10..+15 (drives NIL offers)
 *             money                 dollars
 *             harmony               your relationship, -30..+20
 *             hurt                  weeks playing through an injury
 *             suspend               games you sit out
 *             romance: 'start' | 'end'
 *             flag: 'name'          remembered; a later event can check it
 *
 * Tokens: $name $last (you), $school, $opp (this week), $coach (head coach),
 * $gf (who you're dating), $brand, $pay, $gpa.
 *
 * LINES are one-off texts (news, radio, quips); each key picks one at random.
 * BRANDS are NIL sponsors (tier 1 local, 2 regional, 3 national). Every
 * brand and person here is made up.
 */
(function (root) {
  'use strict';

  var EVENTS = [
    // ---- Campus life ----------------------------------------------------
    {id: 'party_frat', title: 'Frat Party', weight: 3, when: {week: [2, 13]},
      text: 'Sigma Sigma Sigma is throwing "the party of the semester" tonight. Your O-line is going. Your 8 AM film session is also going.',
      a: {label: 'Go', fx: {team: 8, focus: -18, energy: -10, clout: 3, flag: 'partied'}, result: 'Legendary night. Somebody has a video of you on a table. Nobody can find your left shoe.'},
      b: {label: 'Film', fx: {coach: 5, focus: 6, team: -4}, result: 'Coach $coach catches you in the film room at midnight and nods. That nod is worth more than the party. Probably.'}},
    {id: 'party_callback', title: 'The Video', weight: 4, when: {flag: 'partied', week: [3, 14]},
      text: 'Remember the table? The video hit 2 million views. Coach $coach has seen it. Coach $coach\'s mom has seen it.',
      a: {label: 'Own it', fx: {clout: 10, coach: -8, fans: 4, unflag: 'partied'}, result: 'You post "Table Dancing Champion 2026". The student section chants it. Coach does not.'},
      b: {label: 'Apologize', fx: {coach: 4, clout: -3, unflag: 'partied'}, result: 'A sincere notes-app apology. The comments call you a "hostage". Coach calls you mature.'}},
    {id: 'exam_week', title: 'Midterms', weight: 4, when: {week: [5, 6]},
      text: 'Your Intro to Statistics midterm is Friday. So is the travel day for $opp. Professor Halvorsen "does not care about football."',
      a: {label: 'Study', fx: {gpa: 0.3, focus: -6, coach: -3}, result: 'You cram on the team bus and ace it. You also have no idea what the snap count is.'},
      b: {label: 'Wing it', fx: {gpa: -0.5, focus: 4}, result: 'Question 1 is about standard deviation. You write "go deep". Partial credit, maybe.'}},
    {id: 'finals_week', title: 'Finals Week', weight: 4, when: {week: [11, 12]},
      text: 'Finals are here. Your academic advisor has used the word "concerning" four times in one email.',
      a: {label: 'Library', fx: {gpa: 0.3, energy: -12, focus: -4}, result: 'Three all-nighters, two energy drinks named after weather events, one decent transcript.'},
      b: {label: 'Practice', fx: {gpa: -0.4, xp: 30, coach: 4}, result: 'Your footwork is perfect. Your essay on the French Revolution says it was "pretty intense".'}},
    {id: 'tutor', title: 'The Tutor', weight: 2, when: {maxGpa: 2.6},
      text: 'The athletic department offers you a tutor. The tutor is a grad student named Priya who has already called your study habits "a crime scene".',
      a: {label: 'Sign up', fx: {gpa: 0.4, energy: -6, focus: 3}, result: 'Priya is terrifying and correct about everything. Your grades go up out of fear.'},
      b: {label: 'I\'m fine', fx: {focus: 2, gpa: -0.1}, result: 'You are not fine. But you are free.'}},
    {id: 'skip_class', title: '8 AM Lecture', weight: 2, when: {week: [1, 14]},
      text: 'It is 7:52 AM. Your bed is warm. Your phone says Art History. Your body says no.',
      a: {label: 'Get up', fx: {gpa: 0.1, energy: -4}, result: 'You learn about the Renaissance. Michelangelo also had a great arm.'},
      b: {label: 'Sleep', fx: {gpa: -0.2, energy: 8, focus: 2}, result: 'Best sleep of your life. Attendance was graded. Of course it was.'}},
    {id: 'dining_hall', title: 'Dining Hall', weight: 1, when: {},
      text: 'The dining hall named a sandwich after you: "The $last". It is mostly mayonnaise.',
      a: {label: 'Eat it', fx: {clout: 3, energy: -4, fans: 3}, result: 'You eat it on camera. Your nutritionist resigns. Students love it.'},
      b: {label: 'Pass', fx: {focus: 2, fans: -2}, result: 'You order a salad. The dining hall quietly renames it "The Backup QB".'}},

    // ---- Team and coach -----------------------------------------------------
    {id: 'extra_reps', title: 'Extra Reps', weight: 3, when: {},
      text: 'The QB coach wants you in at 6 AM for extra reps on your progressions. You were up until 2 watching cooking videos.',
      a: {label: '6 AM', fx: {xp: 40, energy: -12, coach: 5}, result: 'Your reads are sharper. Your eyes are bloodshot. Coach respects both.'},
      b: {label: 'Sleep in', fx: {energy: 10, coach: -6}, result: 'You feel great. Coach writes something on a clipboard. It is about you.'}},
    {id: 'wr_beef', title: 'WR Beef', weight: 2, when: {year: [1, 4]},
      text: 'Your top receiver posted "some QBs can\'t see open players" with eight eye emojis. Everyone knows who he means.',
      a: {label: 'Call him', fx: {team: 6, focus: 3}, result: 'You talk it out over wings. He now calls you "my QB" in interviews. Crisis averted.'},
      b: {label: 'Clap back', fx: {team: -8, clout: 5, focus: -5}, result: 'You post his drop compilation. Set to sad violin music. Locker room temperature: arctic.'}},
    {id: 'captain_vote', title: 'Captains', weight: 3, when: {week: [1, 2], year: [2, 4], once: false, minCoach: 45},
      text: 'Team captain votes are in. You won. You get a "C" on your jersey and a speech to give in ten minutes.',
      a: {label: 'Fire up', fx: {team: 10, energy: -5, focus: 4}, result: 'You quote a movie you\'ve never seen. It works. Linemen are crying.'},
      b: {label: 'Short one', fx: {team: 4, coach: 3}, result: '"Let\'s go win." Six words. Coach $coach calls it the best speech he\'s heard in years.'}},
    {id: 'coach_doghouse', title: 'The Doghouse', weight: 3, when: {maxCoach: 40},
      text: 'Coach $coach has stopped making eye contact with you. Today he called you "the quarterback" instead of your name.',
      a: {label: 'Meet him', fx: {coach: 8, focus: -4, energy: -4}, result: 'A long talk in his office. He wants you to "own the huddle". You own the huddle. It\'s a start.'},
      b: {label: 'Prove it', fx: {xp: 30, coach: 2, focus: 5}, result: 'You don\'t say a word. You just throw. A lot. Your arm is a noodle but your point is made.'}},
    {id: 'playbook', title: 'The Playbook', weight: 2, when: {year: [1, 2]},
      text: 'The playbook is 400 pages. You have read 31 of them. One of those was the cover.',
      a: {label: 'Grind it', fx: {xp: 35, energy: -8, gpa: -0.1}, result: 'You know the playbook better than the offensive coordinator. He is not thrilled.'},
      b: {label: 'Vibes', fx: {focus: -6, coach: -3, energy: 4}, result: 'You call "Spider 2 Y Banana" in the huddle. That is not a play here.'}},
    {id: 'backup_qb', title: 'QB Battle', weight: 3, when: {maxCoach: 45, year: [1, 4]},
      text: 'The backup QB is "making things interesting" in practice according to a beat writer who has never seen practice.',
      a: {label: 'Compete', fx: {xp: 30, energy: -10, coach: 6}, result: 'You throw the best practice of your life. The beat writer moves on to kickers.'},
      b: {label: 'Ignore', fx: {focus: 4, coach: -4}, result: 'You stay calm. Too calm. Coach wonders if you care.'}},

    // ---- Health ---------------------------------------------------------------
    {id: 'ankle', title: 'Tweaked Ankle', weight: 2, when: {week: [2, 13]},
      text: 'You rolled your ankle in practice. The trainer says rest a week. Coach $coach says "we need you Saturday."',
      a: {label: 'Play hurt', fx: {coach: 8, team: 4, hurt: 3, focus: -4}, result: 'Taped up like a mummy. You\'ll play, but you won\'t be you, and one bad hit could make it worse.'},
      b: {label: 'Rest', fx: {coach: -10, energy: 20, suspend: 1}, result: 'You sit this one out. The backup gets his shot. You get a lot of ice.'}},
    {id: 'shoulder', title: 'Sore Shoulder', weight: 2, when: {week: [4, 14], year: [1, 4]},
      text: 'Your throwing shoulder is barking after last week. The team doctor offers a cortisone shot. Your mom offers to drive up.',
      a: {label: 'The shot', fx: {energy: 15, hurt: 2}, result: 'You feel nothing. That\'s the problem. You\'ll play, numbly.'},
      b: {label: 'Ice + rest', fx: {energy: 10, xp: -10, focus: 3}, result: 'Light practice all week. Your mom brings lasagna. Your shoulder and your soul heal.'}},
    {id: 'hurt_flare', title: 'It\'s Getting Worse', weight: 5, when: {hurt: true},
      text: 'That injury you\'ve been playing through is getting worse. The trainer is giving you the look.',
      a: {label: 'Push on', fx: {hurt: 2, team: 4, coach: 3}, result: 'Tough. Maybe too tough. You can feel it every snap.'},
      b: {label: 'Shut down', fx: {hurt: -10, suspend: 1, coach: -4, energy: 15}, result: 'You sit a game and let it heal. Smart. Boring, but smart.'}},
    {id: 'sleep_debt', title: 'Running on Empty', weight: 3, when: {maxFocus: 45},
      text: 'You fell asleep in the cold tub. Again. Your roommate set up a camera to see if you\'ll do it a third time.',
      a: {label: 'Sleep', fx: {focus: 15, energy: 12, team: -2}, result: 'Nine hours of sleep. You feel like a new quarterback.'},
      b: {label: 'Push on', fx: {xp: 20, focus: -8, energy: -8}, result: 'You run on caffeine and spite. Your hands shake a little at practice.'}},

    // ---- Romance (PG-13: you're 18-22) ------------------------------------------
    {id: 'meet_cute', title: 'Library Encounter', weight: 3, when: {single: true, romanceWeek: true, year: [1, 4]},
      text: '$gf from your Statistics class asks if you want to study together. $gf does not seem to know you play football. That\'s refreshing.',
      a: {label: 'Study date', fx: {romance: 'start', focus: 4, gpa: 0.1}, result: 'Three hours pass like ten minutes. You and $gf are a thing now. The O-line wants details.'},
      b: {label: 'Too busy', fx: {focus: 2}, result: 'You say you\'re busy. You go home and watch film. Alone. Like a professional.'}},
    {id: 'date_vs_film', title: 'Date Night', weight: 3, when: {dating: true},
      text: '$gf got tickets to the concert Friday night. Friday night is also the team film session before $opp.',
      a: {label: 'Concert', fx: {harmony: 15, coach: -6, focus: -4}, result: 'Best night of the semester. Coach asks where you were. You say "film". You were not at film.'},
      b: {label: 'Film', fx: {harmony: -15, coach: 4, focus: 3}, result: '$gf texts "k". Just "k". You know exactly what "k" means.'}},
    {id: 'gf_gameday', title: 'Game Day Visit', weight: 2, when: {dating: true, minClout: 20},
      text: '$gf wants you to meet the family after the game. $gf\'s dad played D3 safety and "has thoughts on your footwork".',
      a: {label: 'Meet them', fx: {harmony: 12, focus: -6, energy: -4}, result: 'The dad diagrams your mechanics on a napkin. He\'s... not wrong, actually.'},
      b: {label: 'Next time', fx: {harmony: -10, focus: 2}, result: '"Next time" is a phrase that has started arguments since the dawn of time.'}},
    {id: 'gf_fight', title: 'The Argument', weight: 3, when: {dating: true, maxFocus: 70},
      text: '$gf says you care more about football than about the two of you. It is the week of $opp. You have no good answer.',
      a: {label: 'Make time', fx: {harmony: 18, energy: -8, focus: -6}, result: 'A long walk and a longer talk. You\'re okay. Your playbook is untouched.'},
      b: {label: 'After game', fx: {harmony: -18, focus: 6}, result: 'You lock in. $gf locks the phone. You\'ll deal with it Sunday.'}},
    {id: 'gf_social', title: 'Soft Launch', weight: 2, when: {dating: true, minClout: 30},
      text: '$gf wants to post a photo of you two. Your NIL agent says "relationships hurt engagement". Your agent is 22.',
      a: {label: 'Post it', fx: {harmony: 15, clout: 4}, result: 'The comments are 40% hearts, 60% "who is she". You both enjoy the chaos.'},
      b: {label: 'Keep low', fx: {harmony: -12, clout: -1}, result: '$gf posts a photo of a sunset instead. The sunset feels pointed.'}},

    {id: 'captain_film', title: 'Captain’s Call', weight: 4, when: {starter: true, minCoach: 65, year: [2, 99]},
      text: 'A freshman asks you to help the position group with film before facing $opp. You already promised yourself a night off.',
      a: {label: 'Lead film', fx: {coach: 4, team: 4, energy: -8}, result: 'You stay late and let the freshman call out the reads. By the end, the whole room is talking.'},
      b: {label: 'Rest up', fx: {energy: 6, focus: 3, coach: -2}, result: 'You send the freshman your notes and head home. Tomorrow you’ll have to lead on the field.'}},
    // ---- Media and fame ------------------------------------------------------------
    {id: 'reporter', title: 'Press Room', weight: 2, when: {minClout: 15},
      text: 'A reporter asks if $opp is "a must-win for your Heisman campaign". You do not have a Heisman campaign. You think.',
      a: {label: 'Confident', fx: {clout: 6, coach: -3, focus: -3}, result: '"We\'re gonna win by 30." Bulletin board material, delivered fresh.'},
      b: {label: 'Cliches', fx: {coach: 4, clout: -1}, result: '"We just gotta take it one game at a time." Coach loves it. Twitter falls asleep.'}},
    {id: 'podcast', title: 'Podcast Invite', weight: 2, when: {minClout: 35},
      text: '"Bro Science with Chad and Brad" wants you on the pod. It has 4 million listeners and zero fact-checkers.',
      a: {label: 'Go on', fx: {clout: 10, focus: -6, coach: -4, money: 300}, result: 'You talk for 3 hours. You don\'t remember saying the thing about the moon landing, but you did.'},
      b: {label: 'Decline', fx: {focus: 3, coach: 2}, result: 'Chad and Brad call you "scared" for 20 minutes. Free publicity, honestly.'}},
    {id: 'heisman_hype', title: 'Heisman Hype', weight: 4, when: {minClout: 70, week: [6, 14]},
      text: 'ESPN-ish just put your face on the Heisman watch graphic. Your phone has not stopped buzzing for two days.',
      a: {label: 'Embrace it', fx: {clout: 8, focus: -10, fans: 6}, result: 'You do every interview. You start talking about yourself in third person. "$last appreciates the support."'},
      b: {label: 'Phone off', fx: {focus: 10, clout: -2, team: 4}, result: 'You throw your phone in a drawer. Teammates notice. "He\'s locked in," they whisper.'}},
    {id: 'rival_trash', title: 'Rivalry Week', weight: 6, when: {rival: true},
      text: 'It\'s $opp week. Their linebacker said you "throw like a baby giraffe". Every camera wants your response.',
      a: {label: 'Respond', fx: {clout: 8, fans: 6, focus: -8}, result: '"Giraffes are tall. I can see over his whole defense." The internet loses its mind.'},
      b: {label: 'Silent', fx: {focus: 8, coach: 5}, result: 'No comment. Just a photo of a scoreboard. Cold.'}},
    {id: 'fan_mail', title: 'Fan Mail', weight: 1, when: {minClout: 25},
      text: 'A kid from the children\'s hospital sent you a drawing of you throwing a touchdown. You have four arms in it.',
      a: {label: 'Visit', fx: {fans: 8, clout: 4, energy: -6, focus: 6}, result: 'You spend the afternoon at the hospital. Best part of your week, by a mile.'},
      b: {label: 'Sign it', fx: {fans: 3, focus: 2}, result: 'You sign it and send it back. Four arms, signed twice.'}},

    // ---- Money ------------------------------------------------------------------------
    {id: 'agent_runner', title: 'Shady Agent', weight: 2, when: {minClout: 45, year: [2, 4]},
      text: 'A guy in a very shiny suit says he can "make things happen" for your draft stock. He hands you a card. It just says "DREW".',
      a: {label: 'Hear him', fx: {money: 1500, coach: -10, clout: -4, flag: 'drew'}, result: 'Drew buys you dinner and talks about "synergy". You feel like you need a shower.'},
      b: {label: 'Walk away', fx: {coach: 4, focus: 2}, result: 'You hand the card back. Drew winks. Drew will be back.'}},
    {id: 'drew_back', title: 'Drew Is Back', weight: 4, when: {flag: 'drew', week: [4, 14]},
      text: 'Compliance wants to "chat" about a dinner with someone named Drew. They have photos. Drew is in all of them, giving a thumbs up.',
      a: {label: 'Come clean', fx: {suspend: 1, coach: -4, unflag: 'drew'}, result: 'One-game suspension. Lesson learned. Drew sends a fruit basket.'},
      b: {label: 'Deny it', fx: {clout: -8, coach: -8, focus: -10, unflag: 'drew'}, result: 'You deny it. Compliance sighs and opens a second folder.'}},
    {id: 'car_dealer', title: 'Free Truck', weight: 2, when: {minClout: 40},
      text: 'Big Earl\'s Trucks wants to give you a lifted pickup "for appearances". It has your number on the doors. And on the hood. And on the mudflaps.',
      a: {label: 'Take it', fx: {money: 800, clout: 5, team: -3, energy: -6}, result: 'You arrive at practice like a parade float. The O-line wants rides. All of them. Every day.'},
      b: {label: 'Pass', fx: {team: 3}, result: 'You keep your 2009 sedan. The O-line respects the humility. And the bench seat.'}}
  ];

  var LINES = {
    // High school grade quips, by stars.
    hsGrade1: ['Your recruiting profile now reads "has a pulse". It\'s a start.', 'Scouts described you as "available".'],
    hsGrade2: ['One scout wrote "decent". He underlined it. Twice.', 'A recruiting site gave you two stars and called your throwing motion "unique". That is not a compliment.'],
    hsGrade3: ['Three stars. Solid. Your uncle is already telling people you\'re going pro.', 'A recruiting site calls you "a sleeper with upside". You don\'t know what that means but you like it.'],
    hsGrade4: ['Four stars. Your local news station ran a segment. Your mom has watched it 47 times.', 'Recruiters are calling your landline. You didn\'t know you had a landline.'],
    hsGrade5: ['Five stars. Grown men with clipboards are sitting in your driveway.', 'A five-star prospect. Somewhere, a booster just bought a boat in your honor.'],
    commitQuip1: ['The press release was a tweet from the equipment manager.'],
    commitQuip2: ['A small but enthusiastic group of fans gathered. Six of them. Seven if you count the dog.'],
    commitQuip3: ['The commitment video has a drone shot. The drone hit a tree.'],
    commitQuip4: ['The commitment ceremony had three hats on the table. You picked the right one. You think.'],
    commitQuip5: ['The commitment was carried live. Rival fans have already started a petition to have it reviewed.'],
    // After games (radio host Big Tony Marino, "The Tailgate", AM 1490).
    radioGreat: ['BIG TONY: "$last is the best thing to happen to $school since the stadium got cupholders. I\'M NOT CRYING, YOU\'RE CRYING."',
      'BIG TONY: "I said in August $last was overrated. I was wrong. I\'ve never been wrong before. This is new for me."',
      'BIG TONY: "Somebody get $last a statue. Two statues. One of him throwing, one of him eating a sandwich. Iconic."'],
    radioGood: ['BIG TONY: "Solid day for $last. Not spectacular. Solid. Like a good meatloaf."',
      'BIG TONY: "$last did what he had to do. Caller, you\'re on the air. No, Gary, we are not talking about the kicker again."'],
    radioBad: ['BIG TONY: "What was THAT? My nephew throws better and he\'s nine. And he throws left-handed. And he\'s not left-handed."',
      'BIG TONY: "Bench $last. Bench him. Put him in the stands. Make him sell programs."',
      'BIG TONY: "I\'ve seen better quarterbacking at a church picnic. A small church. Poorly attended."'],
    radioBenched: ['BIG TONY: "$last watched from the sideline today. Great view. Terrible for his career."'],
    lostJob: ['Coach $coach names $rival the starter. $last gets a clipboard and a lot of time to think.',
      'Depth chart update: $rival is QB1. $last is "still very much in the plans," which is what coaches say right before they aren\'t.'],
    coachHappy: ['"Keep doing what you are doing. And stop smiling at the press, it makes the defense nervous."',
      '"You run this offense like you wrote it. Don\'t get a big head. Get a big playbook."'],
    coachOk: ['"Read the safety, not the receiver. And stop hanging out with the kicker."',
      '"You are fine. Fine is not a compliment in this building."'],
    coachWarn: ['"There is a kid behind you who watches film at 6 AM. What time do you wake up?"',
      '"The depth chart is written in pencil, son."'],
    coachBenched: ['"Earn it back. The clipboard is not a punishment, it is a teaching tool. It is also a punishment."',
      '"Practice like a starter and maybe you will be one again."'],
    wonJob: ['$last is QB1 again. $rival is back to holding the clipboard, which he says he "really respects."'],
    // Week news.
    nilEnds: ['Your deal with $brand has ended. They thank you for your "valuable contributions to the brand narrative".'],
    breakup: ['$gf and $name have split up. Sources say it was "a football thing". Sources are your roommate.'],
    suspended: ['$name has been ruled academically ineligible for this week\'s game after posting a $gpa GPA. Professor Halvorsen declined to comment, but was seen smiling.'],
    deansList: ['$name made the Dean\'s List with a $gpa GPA. His teammates have demanded a recount.'],
    gradesOk: ['Grades check: $name is eligible with a $gpa GPA. Compliance breathes a sigh of relief.'],
    nilSigned: ['$name has signed an NIL deal with $brand. The commercial, in which he says "Mmm, that\'s good $brand" eleven times, airs this week.'],
    injured: ['$name left today\'s game hurt. Trainers say he\'ll miss time. Big Tony says "this is fine."'],
    portalOpen: ['Sources: $name is "exploring his options". Several programs are reportedly "very interested". One is reportedly "concerningly interested".'],
    transferred: ['$name has transferred to $school. His old jersey is already on clearance.'],
    draftFirst: ['First round. Your mom is crying. Your agent is crying. Big Tony is crying on air and refuses to stop.'],
    draftDay2: ['Day two of the draft. Not the green room, but nobody remembers that by training camp.'],
    draftLate: ['A late-round pick. Every great underdog story starts somewhere. This is somewhere.'],
    draftUndrafted: ['Your phone buzzes ten minutes later: a tryout invite. The dream isn\'t dead. It\'s just wearing a visitor badge.'],
    seasonEnd: ['Season over. $name finished with $yds yards and $td touchdowns. Big Tony calls it "a season that happened".']
  };

  var BRANDS = [
    {name: 'Dale\'s Discount Mattresses', tier: 1, pitch: 'Dale wants you to jump on a mattress in a cape. "Sleep like a champion!"'},
    {name: 'Taco Barn', tier: 1, pitch: 'Taco Barn wants you holding a burrito "like a football" in their window.'},
    {name: 'Grandma Rose\'s Pies', tier: 1, pitch: 'Grandma Rose needs a "young, handsome spokesman" for her pie shop. She\'s very insistent.'},
    {name: 'Lube Champs Oil Change', tier: 1, pitch: 'Lube Champs wants a photo of you "passing" a quart of oil.'},
    {name: 'Gridiron Grind Coffee', tier: 2, pitch: 'Gridiron Grind wants you sipping a "Blitz Brew" in a series of very intense close-ups.'},
    {name: 'Big Earl\'s Trucks', tier: 2, pitch: 'Big Earl wants you yelling "EARL\'S GOT DEALS" while standing on a truck.'},
    {name: 'ThunderFuel Energy', tier: 2, pitch: 'ThunderFuel wants you to drink a can and "feel the lightning". Legal says don\'t drink more than one.'},
    {name: 'CampusCash App', tier: 2, pitch: 'CampusCash wants you to explain "financial literacy" in 15 seconds while dancing.'},
    {name: 'Velocity Athletic', tier: 3, pitch: 'Velocity Athletic wants your face on a billboard. A national one. With your own logo.'},
    {name: 'MegaBurger', tier: 3, pitch: 'MegaBurger wants a national ad: you, a burger, slow motion, an explosion for some reason.'},
    {name: 'Prism Wireless', tier: 3, pitch: 'Prism Wireless wants you in a commercial with a celebrity you\'ve never heard of.'}
  ];

  // Made-up pro teams for draft night.
  var PRO_TEAMS = ['Portland Lumberjacks', 'San Antonio Stallions', 'Columbus Comets', 'Sacramento Gold', 'Memphis Thunder',
    'Omaha Ironmen', 'Orlando Sharks', 'Salt Lake Summit', 'Louisville Colonels', 'Oklahoma City Outlaws', 'Raleigh Rapids',
    'Albuquerque Aces'];

  var GF_NAMES = ['Taylor', 'Jordan', 'Alexis', 'Morgan', 'Riley', 'Sam', 'Casey', 'Avery', 'Maya', 'Sofia', 'Kayla', 'Brooke'];

  // ---- Postgame press conference (career-week.js, after a game you played) ----
  // In place of the coach's press interview. Picked by how the game went:
  // good (game rating 7+), bad (under 4), win, loss. $score = "28-14".
  var PRESS = [
    {id: 'press_good1', title: 'Press Conference', when: 'good',
      text: '$score. You were the best player on the field and everyone in the room knows it. "What was working for you out there?"',
      a: {label: 'My line', fx: {team: 6, coach: 2}, result: '"Those big guys up front. I had all day." The offensive line orders a 40-piece wing platter in your honor.'},
      b: {label: 'Me, mostly', fx: {clout: 6, team: -4}, result: '"Honestly? Me." The clip does numbers. The locker room does not laugh.'}},
    {id: 'press_good2', title: 'Press Conference', when: 'good',
      text: 'A reporter holds up your stat line like it\'s evidence. "Are you the best quarterback in the conference?"',
      a: {label: 'Not yet', fx: {coach: 4, focus: 3}, result: '"Not yet. Still a lot to clean up." Coach $coach nods so hard he pulls something.'},
      b: {label: 'Yes', fx: {clout: 7, coach: -2, fans: 3}, result: '"Yeah. Write it down." They write it down. Every defensive coordinator in the conference prints it out.'}},
    {id: 'press_bad1', title: 'Press Conference', when: 'bad',
      text: '$score. That was rough, and the first question is "What happened out there?" The room goes quiet.',
      a: {label: 'On me', fx: {team: 5, coach: 3, clout: -2}, result: '"That\'s on me. I\'ve got to be better." Your receivers stop avoiding eye contact.'},
      b: {label: 'Bad calls', fx: {coach: -8, clout: 2}, result: '"Ask the play caller." Coach $coach hears about it before you reach the bus.'}},
    {id: 'press_bad2', title: 'Press Conference', when: 'bad',
      text: 'A columnist asks if it\'s time to "look at the depth chart." He asks it while looking directly at you.',
      a: {label: 'Stay calm', fx: {focus: 4, coach: 2}, result: '"Coach makes those calls. I just have to play better." Boring. Correct. Coach approves.'},
      b: {label: 'Fire back', fx: {clout: 4, coach: -4, focus: -4}, result: '"You ever thrown a football?" The columnist has not. The internet loves it. Coach does not.'}},
    {id: 'press_win', title: 'Press Conference', when: 'win',
      text: '$score win. Somebody asks what this one means for the season.',
      a: {label: 'One at a time', fx: {coach: 3}, result: '"We just go 1-0 again next week." Coach $coach mouths along to every word.'},
      b: {label: 'Big goals', fx: {clout: 4, fans: 4, focus: -2}, result: '"We\'re coming for the whole thing." The student section makes a banner by Tuesday.'}},
    {id: 'press_loss', title: 'Press Conference', when: 'loss',
      text: '$score loss. "How do you bounce back from this one?"',
      a: {label: 'Film room', fx: {focus: 5, xp: 10}, result: '"We watch it, we fix it." You\'re in the film room at 6 AM. The janitor is surprised. So are you.'},
      b: {label: 'Short answer', fx: {clout: -2, team: -2}, result: '"We\'ll be fine." You leave after one question. The clip runs all week with sad piano music.'}}
  ];

  function fill(text, vars) {
    return String(text || '').replace(/\$([a-z]+)/g, function (m, k) { return vars && vars[k] != null ? String(vars[k]) : m; });
  }
  function line(key, vars, rnd) {
    var list = LINES[key];
    if (!list || !list.length) return '';
    return fill(list[Math.floor((rnd || Math.random)() * list.length)], vars);
  }

  var api = {EVENTS: EVENTS, PRESS: PRESS, LINES: LINES, BRANDS: BRANDS, GF_NAMES: GF_NAMES, PRO_TEAMS: PRO_TEAMS, fill: fill, line: line};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root && !root.RBC27CareerEvents) root.RBC27CareerEvents = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
