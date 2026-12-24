/* High School Dynasty playoff rules, 2026 season.
 * Pure bracket and qualification primitives consumed by the native
 * playoff owner (playoff-format.js). Never substitute a different state or
 * association when a rule or required source data is missing.
 * The published bracket field is separate from how its teams qualify.
 */
var RBC27HighSchoolPlayoffCore=(function(){
  'use strict';
  const RULES={
    SC:{SCISA:{
      season:2026,source:'https://southcarolinaprepfootball.com/news/2026-south-carolina-high-school-football-playoff-brackets-matchups/',
      classes:Object.fromEntries(['1A','2A','3A','4A'].map(c=>[c,{
        fields:[8],qualifier:'scisa-eight',approximate:true
      }]))
    },SCHSL:{
      season:2026,source:'https://schsl.org/archives/20291',
      bracketSource:'https://www.hssr.com/schsl-state-football-playoff-brackets',
      alignmentSource:'https://schsl.org/archives/17912',
      finalsSite:'Oliver C. Dawson Stadium, Orangeburg, SC',
      classes:{
        '5A':{fields:[12,12],sides:['Upper State','Lower State'],qualifier:'schsl-side-seeding',host:'higher-seed'},
        '4A':{fields:[12,12],sides:['Upper State','Lower State'],qualifier:'schsl-side-seeding',host:'higher-seed'},
        '3A':{fields:[12,12],sides:['Upper State','Lower State'],qualifier:'schsl-side-seeding',host:'higher-seed'},
        '2A':{fields:[14,14],sides:['Upper State','Lower State'],qualifier:'schsl-side-seeding',host:'higher-seed'},
        // Observed 2026 fields, not an asserted permanent qualification cap.
        '1A DIVISION I':{observedField:18,qualifier:'schsl-1a-division',requires:['division-membership','verified-qualification']},
        '1A DIVISION II':{observedField:22,qualifier:'schsl-1a-division',requires:['division-membership','verified-qualification']}
      }
    }},
    NC:{NCHSAA:{
      season:2026,source:'https://www.nchsaa.org/contest-limitations-playoff-and-seeding-format/',
      classes:Object.fromEntries(Array.from({length:8},(_,i)=>[(i+1)+'A',{
        fields:i===7?[12,12]:[24,24],sides:['West','East'],qualifier:'rpi-then-longitude',
        rpiWeights:[0.4,0.4,0.2],allowShortField:true
      }]))
    }},
    GA:{GHSA:{
      season:2026,source:'https://www.ghsa.net/2026-ghsa-football-state-playoffs-are-set',
      classes:Object.fromEntries(['1A','2A','3A','4A','5A','6A','7A','PRIVATE'].map(c=>[c,{
        fields:[32],sides:['State'],qualifier:'region-champions-plus-psr',requires:['official-psr-implementation']
      }]))
    }},
    TX:{UIL:{
      season:2026,source:'https://www.uiltexas.org/football/page/football-manual-post-season-information',
      classes:Object.fromEntries([...Array.from({length:5},(_,i)=>i+1).flatMap(n=>['I','II'].map(d=>[n+'A DIVISION '+d,{
        qualifier:'district-finish',districtBids:n===1?2:4,requires:['official-district-bracket'],
        gameFormat:n===1?'six-man':'eleven-man'
      }])),['6A',{
        qualifier:'district-finish-then-enrollment',districtBids:4,divisionBids:2,
        requires:['official-district-bracket','official-enrollment']
      }]])
    }}
  };
  // Additional 2026 association data. Requirements identify unresolved adapters; no automatic fallback.
  Object.assign(RULES,{
  "AL": {
    "AHSAA": {
      "season": 2026,
      "source": "https://update.ahsaa.com/Portals/0/Publications/2026-2027/J010976%20Football.pdf",
      "classes": {
        "A": {"fields":[16],"qualifier":"ahsaa-region"},
        "AA": {"fields":[16],"qualifier":"ahsaa-region"},
        "1A": {
          "fields": [
            32
          ],
          "qualifier": "ahsaa-region",
          "requires": [
            "official-region-bids",
            "official-cross-bracket",
            "2026-public-private-alignment"
          ]
        },
        "2A": {
          "fields": [
            32
          ],
          "qualifier": "ahsaa-region",
          "requires": [
            "official-region-bids",
            "official-cross-bracket",
            "2026-public-private-alignment"
          ]
        },
        "3A": {
          "fields": [
            32
          ],
          "qualifier": "ahsaa-region",
          "requires": [
            "official-region-bids",
            "official-cross-bracket",
            "2026-public-private-alignment"
          ]
        },
        "4A": {
          "fields": [
            32
          ],
          "qualifier": "ahsaa-region",
          "requires": [
            "official-region-bids",
            "official-cross-bracket",
            "2026-public-private-alignment"
          ]
        },
        "5A": {
          "fields": [
            32
          ],
          "qualifier": "ahsaa-region",
          "requires": [
            "official-region-bids",
            "official-cross-bracket",
            "2026-public-private-alignment"
          ]
        },
        "6A": {
          "fields": [
            24
          ],
          "qualifier": "ahsaa-region",
          "requires": [
            "official-region-bids",
            "official-cross-bracket",
            "2026-public-private-alignment"
          ]
        }
      }
    }
  },
  "OH": {
    "OHSAA": {
      "season": 2026,
      "source": "https://www.ohsaa.org/Sports/News/ohsaa-football-regional-first-round-playoff-pairings",
      "classes": {
        "DIVISION I": {
          "fields": [
            12,
            12,
            12,
            12
          ],
          "regionBids": 12,
          "regionByes": 4,
          "qualifier": "ohsaa-computer-ratings",
          "host": "higher-seed-first-three-rounds",
          "reseedAt": [
            5
          ],
          "requires": [
            "official-playoff-region-membership",
            "harbin-computer-ratings",
            "state-semifinal-pairing"
          ]
        },
        "DIVISION II": {
          "fields": [
            12,
            12,
            12,
            12
          ],
          "regionBids": 12,
          "regionByes": 4,
          "qualifier": "ohsaa-computer-ratings",
          "host": "higher-seed-first-three-rounds",
          "reseedAt": [
            5
          ],
          "requires": [
            "official-playoff-region-membership",
            "harbin-computer-ratings",
            "state-semifinal-pairing"
          ]
        },
        "DIVISION III": {
          "fields": [
            12,
            12,
            12,
            12
          ],
          "regionBids": 12,
          "regionByes": 4,
          "qualifier": "ohsaa-computer-ratings",
          "host": "higher-seed-first-three-rounds",
          "reseedAt": [
            5
          ],
          "requires": [
            "official-playoff-region-membership",
            "harbin-computer-ratings",
            "state-semifinal-pairing"
          ]
        },
        "DIVISION IV": {
          "fields": [
            12,
            12,
            12,
            12
          ],
          "regionBids": 12,
          "regionByes": 4,
          "qualifier": "ohsaa-computer-ratings",
          "host": "higher-seed-first-three-rounds",
          "reseedAt": [
            5
          ],
          "requires": [
            "official-playoff-region-membership",
            "harbin-computer-ratings",
            "state-semifinal-pairing"
          ]
        },
        "DIVISION V": {
          "fields": [
            12,
            12,
            12,
            12
          ],
          "regionBids": 12,
          "regionByes": 4,
          "qualifier": "ohsaa-computer-ratings",
          "host": "higher-seed-first-three-rounds",
          "reseedAt": [
            5
          ],
          "requires": [
            "official-playoff-region-membership",
            "harbin-computer-ratings",
            "state-semifinal-pairing"
          ]
        },
        "DIVISION VI": {
          "fields": [
            12,
            12,
            12,
            12
          ],
          "regionBids": 12,
          "regionByes": 4,
          "qualifier": "ohsaa-computer-ratings",
          "host": "higher-seed-first-three-rounds",
          "reseedAt": [
            5
          ],
          "requires": [
            "official-playoff-region-membership",
            "harbin-computer-ratings",
            "state-semifinal-pairing"
          ]
        },
        "DIVISION VII": {
          "fields": [
            12,
            12,
            12,
            12
          ],
          "regionBids": 12,
          "regionByes": 4,
          "qualifier": "ohsaa-computer-ratings",
          "host": "higher-seed-first-three-rounds",
          "reseedAt": [
            5
          ],
          "requires": [
            "official-playoff-region-membership",
            "harbin-computer-ratings",
            "state-semifinal-pairing"
          ]
        }
      }
    }
  },
  "MI": {
    "MHSAA": {
      "season": 2026,
      "source": "https://www.mhsaa.com/media/press-releases/2026-mhsaa-football-playoff-pairings",
      "classes": {
        "DIVISION 1": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "qualifier": "playoff-point-average",
          "geographicGroups": 4,
          "host": "higher-playoff-point-average-first-three-rounds",
          "finalsSite": "Ford Field, Detroit",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment"
          ]
        },
        "DIVISION 2": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "qualifier": "playoff-point-average",
          "geographicGroups": 4,
          "host": "higher-playoff-point-average-first-three-rounds",
          "finalsSite": "Ford Field, Detroit",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment"
          ]
        },
        "DIVISION 3": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "qualifier": "playoff-point-average",
          "geographicGroups": 4,
          "host": "higher-playoff-point-average-first-three-rounds",
          "finalsSite": "Ford Field, Detroit",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment"
          ]
        },
        "DIVISION 4": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "qualifier": "playoff-point-average",
          "geographicGroups": 4,
          "host": "higher-playoff-point-average-first-three-rounds",
          "finalsSite": "Ford Field, Detroit",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment"
          ]
        },
        "DIVISION 5": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "qualifier": "playoff-point-average",
          "geographicGroups": 4,
          "host": "higher-playoff-point-average-first-three-rounds",
          "finalsSite": "Ford Field, Detroit",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment"
          ]
        },
        "DIVISION 6": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "qualifier": "playoff-point-average",
          "geographicGroups": 4,
          "host": "higher-playoff-point-average-first-three-rounds",
          "finalsSite": "Ford Field, Detroit",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment"
          ]
        },
        "DIVISION 7": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "qualifier": "playoff-point-average",
          "geographicGroups": 4,
          "host": "higher-playoff-point-average-first-three-rounds",
          "finalsSite": "Ford Field, Detroit",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment"
          ]
        },
        "DIVISION 8": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "qualifier": "playoff-point-average",
          "geographicGroups": 4,
          "host": "higher-playoff-point-average-first-three-rounds",
          "finalsSite": "Ford Field, Detroit",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment"
          ]
        },
        "8-PLAYER DIVISION 1": {
          "fields": [
            4,
            4,
            4,
            4
          ],
          "qualifier": "playoff-point-average",
          "gameFormat": "eight-man",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment",
            "eight-player-support"
          ]
        },
        "8-PLAYER DIVISION 2": {
          "fields": [
            4,
            4,
            4,
            4
          ],
          "qualifier": "playoff-point-average",
          "gameFormat": "eight-man",
          "requires": [
            "mhsaa-playoff-points",
            "geographic-assignment",
            "eight-player-support"
          ]
        }
      }
    }
  },
  "IA": {
    "IHSAA": {
      "season": 2026,
      "source": "https://www.iahsaa.org/football-2026-rankings-standings/",
      "classes": {
        "5A": {
          "fields": [
            4,
            4,
            4,
            4
          ],
          "qualifier": "iowa-rpi",
          "regularSeasonGames": 9,
          "requires": [
            "iowa-rpi",
            "official-pod-assignment"
          ]
        },
        "4A": {
          "fields": [
            4,
            4,
            4,
            4
          ],
          "districtBids": 2,
          "atLarge": 4,
          "qualifier": "district-finish-plus-rpi",
          "regularSeasonGames": 9,
          "requires": [
            "district-tiebreakers",
            "iowa-rpi",
            "official-pod-assignment"
          ]
        },
        "3A": {
          "fields": [
            4,
            4,
            4,
            4
          ],
          "districtBids": 2,
          "atLarge": 4,
          "qualifier": "district-finish-plus-rpi",
          "regularSeasonGames": 9,
          "requires": [
            "district-tiebreakers",
            "iowa-rpi",
            "official-pod-assignment"
          ]
        },
        "2A": {
          "fields": [
            32
          ],
          "districtBids": 4,
          "regularSeasonGames": 8,
          "qualifier": "district-finish",
          "marginCap": 17,
          "overtimeMargin": 1,
          "requires": [
            "district-tiebreakers",
            "official-pod-assignment"
          ]
        },
        "1A": {
          "fields": [
            32
          ],
          "districtBids": 4,
          "regularSeasonGames": 8,
          "qualifier": "district-finish",
          "marginCap": 17,
          "overtimeMargin": 1,
          "requires": [
            "district-tiebreakers",
            "official-pod-assignment"
          ]
        },
        "A": {
          "fields": [
            32
          ],
          "districtBids": 4,
          "regularSeasonGames": 8,
          "qualifier": "district-finish",
          "marginCap": 17,
          "overtimeMargin": 1,
          "requires": [
            "district-tiebreakers",
            "official-pod-assignment"
          ]
        },
        "8P": {
          "fields": [
            32
          ],
          "districtBids": 3,
          "atLarge": 2,
          "regularSeasonGames": 8,
          "gameFormat": "eight-man",
          "qualifier": "district-finish-plus-capped-margin",
          "marginCap": 17,
          "requires": [
            "district-tiebreakers",
            "official-pod-assignment",
            "eight-player-support"
          ]
        }
      }
    }
  },
  "IL": {
    "IHSA": {
      "season": 2026,
      "source": "https://beta.ihsa.org/sports/football/state-series/pairings-guide",
      "classes": {
        "1A": {
          "fields": [
            24,
            24
          ],
          "qualifier": "ihsa-statewide-qualification-then-enrollment",
          "firstRoundByes": 16,
          "regularSeasonGames": 9,
          "requires": [
            "official-adjusted-enrollment",
            "ihsa-qualification-tiebreakers",
            "official-geographic-halves"
          ]
        },
        "2A": {
          "fields": [
            24,
            24
          ],
          "qualifier": "ihsa-statewide-qualification-then-enrollment",
          "firstRoundByes": 16,
          "regularSeasonGames": 9,
          "requires": [
            "official-adjusted-enrollment",
            "ihsa-qualification-tiebreakers",
            "official-geographic-halves"
          ]
        },
        "3A": {
          "fields": [
            24,
            24
          ],
          "qualifier": "ihsa-statewide-qualification-then-enrollment",
          "firstRoundByes": 16,
          "regularSeasonGames": 9,
          "requires": [
            "official-adjusted-enrollment",
            "ihsa-qualification-tiebreakers",
            "official-geographic-halves"
          ]
        },
        "4A": {
          "fields": [
            24,
            24
          ],
          "qualifier": "ihsa-statewide-qualification-then-enrollment",
          "firstRoundByes": 16,
          "regularSeasonGames": 9,
          "requires": [
            "official-adjusted-enrollment",
            "ihsa-qualification-tiebreakers",
            "official-geographic-halves"
          ]
        },
        "5A": {
          "fields": [
            24,
            24
          ],
          "qualifier": "ihsa-statewide-qualification-then-enrollment",
          "firstRoundByes": 16,
          "regularSeasonGames": 9,
          "requires": [
            "official-adjusted-enrollment",
            "ihsa-qualification-tiebreakers",
            "official-geographic-halves"
          ]
        },
        "6A": {
          "fields": [
            24,
            24
          ],
          "qualifier": "ihsa-statewide-qualification-then-enrollment",
          "firstRoundByes": 16,
          "regularSeasonGames": 9,
          "requires": [
            "official-adjusted-enrollment",
            "ihsa-qualification-tiebreakers",
            "official-geographic-halves"
          ]
        },
        "7A": {
          "fields": [
            48
          ],
          "qualifier": "ihsa-statewide-qualification-then-enrollment",
          "firstRoundByes": 16,
          "regularSeasonGames": 9,
          "requires": [
            "official-adjusted-enrollment",
            "ihsa-qualification-tiebreakers"
          ]
        },
        "8A": {
          "fields": [
            48
          ],
          "qualifier": "ihsa-statewide-qualification-then-enrollment",
          "firstRoundByes": 16,
          "regularSeasonGames": 9,
          "requires": [
            "official-adjusted-enrollment",
            "ihsa-qualification-tiebreakers"
          ]
        }
      }
    }
  },
  "MD": {
    "MPSSAA": {
      "season": 2026,
      "source": "https://www.mpssaa.org/sports/football/state-championships/mpssaa-football-state-championships-central/",
      "classes": {
        "1A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "qualifier": "mpssaa-point-system",
          "reseedAt": [
            3
          ],
          "requires": [
            "official-class-label-and-region-assignment",
            "mpssaa-point-system",
            "state-quarterfinal-reseeding"
          ]
        },
        "2A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "qualifier": "mpssaa-point-system",
          "reseedAt": [
            3
          ],
          "requires": [
            "official-class-label-and-region-assignment",
            "mpssaa-point-system",
            "state-quarterfinal-reseeding"
          ]
        },
        "2A/1A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "qualifier": "mpssaa-point-system",
          "reseedAt": [
            3
          ],
          "requires": [
            "official-class-label-and-region-assignment",
            "mpssaa-point-system",
            "state-quarterfinal-reseeding"
          ]
        },
        "3A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "qualifier": "mpssaa-point-system",
          "reseedAt": [
            3
          ],
          "requires": [
            "official-class-label-and-region-assignment",
            "mpssaa-point-system",
            "state-quarterfinal-reseeding"
          ]
        },
        "4A/3A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "qualifier": "mpssaa-point-system",
          "reseedAt": [
            3
          ],
          "requires": [
            "official-class-label-and-region-assignment",
            "mpssaa-point-system",
            "state-quarterfinal-reseeding"
          ]
        },
        "4A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "qualifier": "mpssaa-point-system",
          "reseedAt": [
            3
          ],
          "requires": [
            "official-class-label-and-region-assignment",
            "mpssaa-point-system",
            "state-quarterfinal-reseeding"
          ]
        }
      }
    }
  },
  "IN": {
    "IHSAA": {
      "season": 2026,
      "source": "https://www.ihsaa.org/sports/boys/football/2026-27-tournament?round=sectionals",
      "classes": {
        "1A": {
          "qualifier": "sectional-blind-draw",
          "allEligible": true,
          "sectionalRounds": 3,
          "rounds": [
            "Sectionals",
            "Regionals",
            "Semi-States",
            "State Final"
          ],
          "host": "sectional-draw-and-prior-host-history",
          "finalsSite": "Lucas Oil Stadium, Indianapolis",
          "requires": [
            "official-sectional-membership",
            "sectional-draw",
            "host-history"
          ]
        },
        "2A": {
          "qualifier": "sectional-blind-draw",
          "allEligible": true,
          "sectionalRounds": 3,
          "rounds": [
            "Sectionals",
            "Regionals",
            "Semi-States",
            "State Final"
          ],
          "host": "sectional-draw-and-prior-host-history",
          "finalsSite": "Lucas Oil Stadium, Indianapolis",
          "requires": [
            "official-sectional-membership",
            "sectional-draw",
            "host-history"
          ]
        },
        "3A": {
          "qualifier": "sectional-blind-draw",
          "allEligible": true,
          "sectionalRounds": 3,
          "rounds": [
            "Sectionals",
            "Regionals",
            "Semi-States",
            "State Final"
          ],
          "host": "sectional-draw-and-prior-host-history",
          "finalsSite": "Lucas Oil Stadium, Indianapolis",
          "requires": [
            "official-sectional-membership",
            "sectional-draw",
            "host-history"
          ]
        },
        "4A": {
          "qualifier": "sectional-blind-draw",
          "allEligible": true,
          "sectionalRounds": 3,
          "rounds": [
            "Sectionals",
            "Regionals",
            "Semi-States",
            "State Final"
          ],
          "host": "sectional-draw-and-prior-host-history",
          "finalsSite": "Lucas Oil Stadium, Indianapolis",
          "requires": [
            "official-sectional-membership",
            "sectional-draw",
            "host-history"
          ]
        },
        "5A": {
          "qualifier": "sectional-blind-draw",
          "allEligible": true,
          "sectionalRounds": 3,
          "rounds": [
            "Sectionals",
            "Regionals",
            "Semi-States",
            "State Final"
          ],
          "host": "sectional-draw-and-prior-host-history",
          "finalsSite": "Lucas Oil Stadium, Indianapolis",
          "requires": [
            "official-sectional-membership",
            "sectional-draw",
            "host-history"
          ]
        },
        "6A": {
          "qualifier": "sectional-blind-draw",
          "allEligible": true,
          "sectionalRounds": 2,
          "rounds": [
            "Sectionals",
            "Regionals",
            "Semi-States",
            "State Final"
          ],
          "host": "sectional-draw-and-prior-host-history",
          "finalsSite": "Lucas Oil Stadium, Indianapolis",
          "requires": [
            "official-sectional-membership",
            "sectional-draw",
            "host-history"
          ]
        }
      }
    }
  },
  "KY": {
    "KHSAA": {
      "season": 2026,
      "source": "https://khsaa.org/football/2026/postseasoninstructions.pdf",
      "classes": {
        "1A": {
          "fields": [
            32
          ],
          "districtBids": 4,
          "qualifier": "district-finish-cross-bracket",
          "crossPairs": [
            [
              1,
              2
            ],
            [
              3,
              4
            ],
            [
              5,
              6
            ],
            [
              7,
              8
            ]
          ],
          "districtTransfer": {
            "fromDistrict": 7,
            "finish": 5,
            "toDistrict": 8,
            "asFinish": 4
          },
          "reseedAt": [
            3,
            4
          ],
          "requires": [
            "certified-district-standings",
            "official-first-round-slot-order",
            "khsaa-rpi",
            "dynamic-reseeding"
          ]
        },
        "2A": {
          "fields": [
            32
          ],
          "districtBids": 4,
          "qualifier": "district-finish-cross-bracket",
          "crossPairs": [
            [
              1,
              2
            ],
            [
              3,
              4
            ],
            [
              5,
              6
            ],
            [
              7,
              8
            ]
          ],
          "districtTransfer": null,
          "reseedAt": [
            3,
            4
          ],
          "requires": [
            "certified-district-standings",
            "official-first-round-slot-order",
            "khsaa-rpi",
            "dynamic-reseeding"
          ]
        },
        "3A": {
          "fields": [
            32
          ],
          "districtBids": 4,
          "qualifier": "district-finish-cross-bracket",
          "crossPairs": [
            [
              1,
              2
            ],
            [
              3,
              4
            ],
            [
              5,
              6
            ],
            [
              7,
              8
            ]
          ],
          "districtTransfer": null,
          "reseedAt": [
            3,
            4
          ],
          "requires": [
            "certified-district-standings",
            "official-first-round-slot-order",
            "khsaa-rpi",
            "dynamic-reseeding"
          ]
        },
        "4A": {
          "fields": [
            32
          ],
          "districtBids": 4,
          "qualifier": "district-finish-cross-bracket",
          "crossPairs": [
            [
              1,
              2
            ],
            [
              3,
              4
            ],
            [
              5,
              6
            ],
            [
              7,
              8
            ]
          ],
          "districtTransfer": null,
          "reseedAt": [
            3,
            4
          ],
          "requires": [
            "certified-district-standings",
            "official-first-round-slot-order",
            "khsaa-rpi",
            "dynamic-reseeding"
          ]
        },
        "5A": {
          "fields": [
            32
          ],
          "districtBids": 4,
          "qualifier": "district-finish-cross-bracket",
          "crossPairs": [
            [
              1,
              2
            ],
            [
              3,
              4
            ],
            [
              5,
              6
            ],
            [
              7,
              8
            ]
          ],
          "districtTransfer": null,
          "reseedAt": [
            3,
            4
          ],
          "requires": [
            "certified-district-standings",
            "official-first-round-slot-order",
            "khsaa-rpi",
            "dynamic-reseeding"
          ]
        },
        "6A": {
          "fields": [
            32
          ],
          "districtBids": 4,
          "qualifier": "district-finish-cross-bracket",
          "crossPairs": [
            [
              1,
              2
            ],
            [
              3,
              5
            ],
            [
              4,
              6
            ],
            [
              7,
              8
            ]
          ],
          "districtTransfer": null,
          "reseedAt": [
            3,
            4
          ],
          "requires": [
            "certified-district-standings",
            "official-first-round-slot-order",
            "khsaa-rpi",
            "dynamic-reseeding"
          ]
        }
      }
    }
  },
  "FL": {
    "FHSAA": {
      "season": 2026,
      "source": "https://s3.amazonaws.com/fhsaa.org/documents/2026/7/29/2627_Football_Manual.pdf",
      "classes": {
        "1A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "regionAutoBids": 4,
          "regionAtLarge": 4,
          "qualifier": "district-champions-plus-maxpreps",
          "reseedAt": [
            4
          ],
          "host": "higher-seed-except-first-round-district-champion",
          "requires": [
            "official-district-regions",
            "maxpreps-rating-equivalent",
            "open-division-exclusion",
            "state-semifinal-reseeding"
          ]
        },
        "2A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "regionAutoBids": 4,
          "regionAtLarge": 4,
          "qualifier": "district-champions-plus-maxpreps",
          "reseedAt": [
            4
          ],
          "host": "higher-seed-except-first-round-district-champion",
          "requires": [
            "official-district-regions",
            "maxpreps-rating-equivalent",
            "open-division-exclusion",
            "state-semifinal-reseeding"
          ]
        },
        "3A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "regionAutoBids": 4,
          "regionAtLarge": 4,
          "qualifier": "district-champions-plus-maxpreps",
          "reseedAt": [
            4
          ],
          "host": "higher-seed-except-first-round-district-champion",
          "requires": [
            "official-district-regions",
            "maxpreps-rating-equivalent",
            "open-division-exclusion",
            "state-semifinal-reseeding"
          ]
        },
        "4A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "regionAutoBids": 4,
          "regionAtLarge": 4,
          "qualifier": "district-champions-plus-maxpreps",
          "reseedAt": [
            4
          ],
          "host": "higher-seed-except-first-round-district-champion",
          "requires": [
            "official-district-regions",
            "maxpreps-rating-equivalent",
            "open-division-exclusion",
            "state-semifinal-reseeding"
          ]
        },
        "5A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "regionAutoBids": 4,
          "regionAtLarge": 4,
          "qualifier": "district-champions-plus-maxpreps",
          "reseedAt": [
            4
          ],
          "host": "higher-seed-except-first-round-district-champion",
          "requires": [
            "official-district-regions",
            "maxpreps-rating-equivalent",
            "open-division-exclusion",
            "state-semifinal-reseeding"
          ]
        },
        "6A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "regionBids": 8,
          "regionAutoBids": 4,
          "regionAtLarge": 4,
          "qualifier": "district-champions-plus-maxpreps",
          "reseedAt": [
            4
          ],
          "host": "higher-seed-except-first-round-district-champion",
          "requires": [
            "official-district-regions",
            "maxpreps-rating-equivalent",
            "open-division-exclusion",
            "state-semifinal-reseeding"
          ]
        },
        "OPEN": {
          "fields": [
            8
          ],
          "qualifier": "top-statewide-maxpreps",
          "requires": [
            "maxpreps-rating-equivalent",
            "open-eligibility"
          ]
        },
        "RURAL": {
          "fields": [
            16
          ],
          "qualifier": "top-maxpreps",
          "requires": [
            "rural-membership",
            "maxpreps-rating-equivalent"
          ]
        },
        "INDEPENDENT A": {
          "fields": [
            8,
            8
          ],
          "qualifier": "regional-maxpreps",
          "requires": [
            "independent-region-membership",
            "maxpreps-rating-equivalent"
          ]
        },
        "INDEPENDENT B": {
          "fields": [
            8,
            8
          ],
          "qualifier": "regional-maxpreps",
          "requires": [
            "independent-region-membership",
            "maxpreps-rating-equivalent"
          ]
        }
      }
    }
  },
  "KS": {
    "KSHSAA": {
      "season": 2026,
      "source": "https://www.kshsaa.org/Publications/Football.pdf",
      "classes": {
        "6A": {
          "fields": [
            16,
            16
          ],
          "sides": [
            "East",
            "West"
          ],
          "qualifier": "all-eligible-by-half",
          "regularSeasonGames": 8,
          "marginCap": 13,
          "overtimeMargin": 1,
          "requires": [
            "official-east-west-assignment",
            "official-seeding-tiebreakers"
          ]
        },
        "5A": {
          "fields": [
            16,
            16
          ],
          "sides": [
            "East",
            "West"
          ],
          "qualifier": "all-eligible-by-half",
          "regularSeasonGames": 8,
          "marginCap": 13,
          "overtimeMargin": 1,
          "requires": [
            "official-east-west-assignment",
            "official-seeding-tiebreakers"
          ]
        },
        "4A": {
          "fields": [
            16,
            16
          ],
          "sides": [
            "East",
            "West"
          ],
          "qualifier": "all-eligible-by-half",
          "regularSeasonGames": 8,
          "marginCap": 13,
          "overtimeMargin": 1,
          "requires": [
            "official-east-west-assignment",
            "official-seeding-tiebreakers"
          ]
        },
        "3A": {
          "qualifier": "district-finish",
          "requires": [
            "official-district-bracket",
            "district-bid-count",
            "district-tiebreakers"
          ]
        },
        "2A": {
          "qualifier": "district-finish",
          "requires": [
            "official-district-bracket",
            "district-bid-count",
            "district-tiebreakers"
          ]
        },
        "1A": {
          "qualifier": "district-finish",
          "requires": [
            "official-district-bracket",
            "district-bid-count",
            "district-tiebreakers"
          ]
        },
        "8-PLAYER DI": {
          "qualifier": "district-finish",
          "requires": [
            "official-district-bracket",
            "district-bid-count",
            "district-tiebreakers",
            "small-sided-football-support"
          ]
        },
        "8-PLAYER DII": {
          "qualifier": "district-finish",
          "requires": [
            "official-district-bracket",
            "district-bid-count",
            "district-tiebreakers",
            "small-sided-football-support"
          ]
        },
        "6-PLAYER": {
          "qualifier": "district-finish",
          "requires": [
            "official-district-bracket",
            "district-bid-count",
            "district-tiebreakers",
            "small-sided-football-support"
          ]
        }
      }
    }
  },
  "DE": {
    "DIAA": {
      "season": 2026,
      "source": "https://education.delaware.gov/diaa/2026/11/15/diaa-2026-3a-2a-1a-football-state-tournament-brackets-released/",
      "classes": {
        "1A": {
          "observedField": 8,
          "qualifier": "diaa-tournament-manual",
          "requires": [
            "verified-qualification-and-tiebreakers"
          ]
        },
        "2A": {
          "observedField": 8,
          "qualifier": "diaa-tournament-manual",
          "requires": [
            "verified-qualification-and-tiebreakers"
          ]
        },
        "3A": {
          "observedField": 8,
          "qualifier": "diaa-tournament-manual",
          "requires": [
            "verified-qualification-and-tiebreakers"
          ]
        }
      }
    }
  },
  "WI": {
    "WIAA": {
      "season": 2026,
      "source": "https://www.wiaawi.org/about-wiaa/news/wiaa-11-player-football-playoff-reveal-show-airs-saturday",
      "rankingSource": "https://assets.wiaawi.org/seeding/fb/2026/footballPQS-2026-Wk9-Final.html",
      "classes": {
        "DIVISION 1": {
          "fields": [
            32
          ],
          "qualifier": "wiaa-playoff-qualification-system",
          "requires": [
            "official-pqs-formula",
            "official-division-assignment",
            "official-seeding-groups"
          ]
        },
        "DIVISION 2": {
          "fields": [
            32
          ],
          "qualifier": "wiaa-playoff-qualification-system",
          "requires": [
            "official-pqs-formula",
            "official-division-assignment",
            "official-seeding-groups"
          ]
        },
        "DIVISION 3": {
          "fields": [
            32
          ],
          "qualifier": "wiaa-playoff-qualification-system",
          "requires": [
            "official-pqs-formula",
            "official-division-assignment",
            "official-seeding-groups"
          ]
        },
        "DIVISION 4": {
          "fields": [
            32
          ],
          "qualifier": "wiaa-playoff-qualification-system",
          "requires": [
            "official-pqs-formula",
            "official-division-assignment",
            "official-seeding-groups"
          ]
        },
        "DIVISION 5": {
          "fields": [
            32
          ],
          "qualifier": "wiaa-playoff-qualification-system",
          "requires": [
            "official-pqs-formula",
            "official-division-assignment",
            "official-seeding-groups"
          ]
        },
        "DIVISION 6": {
          "fields": [
            32
          ],
          "qualifier": "wiaa-playoff-qualification-system",
          "requires": [
            "official-pqs-formula",
            "official-division-assignment",
            "official-seeding-groups"
          ]
        },
        "DIVISION 7": {
          "fields": [
            32
          ],
          "qualifier": "wiaa-playoff-qualification-system",
          "requires": [
            "official-pqs-formula",
            "official-division-assignment",
            "official-seeding-groups"
          ]
        }
      }
    }
  },
  "OR": {
    "OSAA": {
      "season": 2026,
      "source": "https://www.osaa.org/activities/fbl/qualifications",
      "classes": {
        "6A": {
          "fields": [
            16
          ],
          "consolationField": 8,
          "totalQualified": 24,
          "autoBids": 15,
          "atLarge": 9,
          "qualifier": "league-bids-plus-osaa-rankings",
          "requires": [
            "official-special-district-bids",
            "osaa-rpi-colley-and-adjusted-seeding",
            "championship-cup-split"
          ]
        },
        "3A": {
          "qualifier": "special-district-bids-plus-osaa-rankings",
          "atLarge": 2,
          "requires": [
            "official-special-district-bids",
            "verified-field-size",
            "osaa-rpi-colley-and-adjusted-seeding"
          ],
          "source": "https://www.osaa.org/activities/fbl/qualifications?div=3A"
        }
      }
    }
  },
  "TN": {
    "TSSAA": {
      "season": 2026,
      "source": "https://tssaasports.com/sports/football/",
      "bracketSource": "https://tssaasports.com/event/bracket.cfm?id=20260106",
      "classes": {
        "DIVISION I CLASS 1A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "qualifier": "region-finish-cross-bracket",
          "host": "tssaa-round-and-year-formula",
          "requires": [
            "official-region-membership",
            "region-tiebreakers",
            "official-cross-bracket",
            "round-and-year-host-formula"
          ]
        },
        "DIVISION I CLASS 2A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "qualifier": "region-finish-cross-bracket",
          "host": "tssaa-round-and-year-formula",
          "requires": [
            "official-region-membership",
            "region-tiebreakers",
            "official-cross-bracket",
            "round-and-year-host-formula"
          ]
        },
        "DIVISION I CLASS 3A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "qualifier": "region-finish-cross-bracket",
          "host": "tssaa-round-and-year-formula",
          "requires": [
            "official-region-membership",
            "region-tiebreakers",
            "official-cross-bracket",
            "round-and-year-host-formula"
          ]
        },
        "DIVISION I CLASS 4A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "qualifier": "region-finish-cross-bracket",
          "host": "tssaa-round-and-year-formula",
          "requires": [
            "official-region-membership",
            "region-tiebreakers",
            "official-cross-bracket",
            "round-and-year-host-formula"
          ]
        },
        "DIVISION I CLASS 5A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "qualifier": "region-finish-cross-bracket",
          "host": "tssaa-round-and-year-formula",
          "requires": [
            "official-region-membership",
            "region-tiebreakers",
            "official-cross-bracket",
            "round-and-year-host-formula"
          ]
        },
        "DIVISION I CLASS 6A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "qualifier": "region-finish-cross-bracket",
          "host": "tssaa-round-and-year-formula",
          "requires": [
            "official-region-membership",
            "region-tiebreakers",
            "official-cross-bracket",
            "round-and-year-host-formula"
          ]
        }
      }
    }
  }
});
  // Additional records are intentionally incomplete where the association's rules or input data are missing.
  Object.assign(RULES,{
  "AK": {
    "ASAA": {
      "season": 2026,
      "source": "https://asaa.org/activities/football/",
      "classes": {
        "DIVISION I": {
          "fields": [
            8
          ],
          "host": "higher-seed",
          "qualifier": "asaa-division-qualification",
          "requires": [
            "official-conference-bids",
            "official-tiebreakers"
          ]
        },
        "DIVISION II": {
          "fields": [
            4
          ],
          "host": "higher-seed",
          "qualifier": "asaa-division-qualification",
          "requires": [
            "official-conference-bids",
            "official-tiebreakers"
          ]
        },
        "DIVISION III": {
          "fields": [
            4
          ],
          "host": "higher-seed",
          "qualifier": "asaa-division-qualification",
          "requires": [
            "official-conference-bids",
            "official-tiebreakers"
          ]
        }
      }
    }
  },
  "LA": {
    "LHSAA": {
      "season": 2026,
      "source": "https://www.lhsaa.org/handbook/football",
      "classes": {
        "SELECT DIVISION I": {
          "fields": [
            24
          ],
          "qualifier": "district-champions-plus-power-rating",
          "host": "lhsaa-playoff-host-policy",
          "requires": [
            "certified-select-status",
            "certified-playoff-division",
            "district-champions",
            "official-rating-exceptions-and-tiebreakers"
          ]
        },
        "SELECT DIVISION II": {
          "fields": [
            24
          ],
          "qualifier": "district-champions-plus-power-rating",
          "host": "lhsaa-playoff-host-policy",
          "requires": [
            "certified-select-status",
            "certified-playoff-division",
            "district-champions",
            "official-rating-exceptions-and-tiebreakers"
          ]
        },
        "SELECT DIVISION III": {
          "fields": [
            24
          ],
          "qualifier": "district-champions-plus-power-rating",
          "host": "lhsaa-playoff-host-policy",
          "requires": [
            "certified-select-status",
            "certified-playoff-division",
            "district-champions",
            "official-rating-exceptions-and-tiebreakers"
          ]
        },
        "SELECT DIVISION IV": {
          "fields": [
            24
          ],
          "qualifier": "district-champions-plus-power-rating",
          "host": "lhsaa-playoff-host-policy",
          "requires": [
            "certified-select-status",
            "certified-playoff-division",
            "district-champions",
            "official-rating-exceptions-and-tiebreakers"
          ]
        },
        "NON-SELECT DIVISION I": {
          "fields": [
            28
          ],
          "qualifier": "district-champions-plus-power-rating",
          "host": "lhsaa-playoff-host-policy",
          "requires": [
            "certified-select-status",
            "certified-playoff-division",
            "district-champions",
            "official-rating-exceptions-and-tiebreakers"
          ]
        },
        "NON-SELECT DIVISION II": {
          "fields": [
            28
          ],
          "qualifier": "district-champions-plus-power-rating",
          "host": "lhsaa-playoff-host-policy",
          "requires": [
            "certified-select-status",
            "certified-playoff-division",
            "district-champions",
            "official-rating-exceptions-and-tiebreakers"
          ]
        },
        "NON-SELECT DIVISION III": {
          "fields": [
            28
          ],
          "qualifier": "district-champions-plus-power-rating",
          "host": "lhsaa-playoff-host-policy",
          "requires": [
            "certified-select-status",
            "certified-playoff-division",
            "district-champions",
            "official-rating-exceptions-and-tiebreakers"
          ]
        },
        "NON-SELECT DIVISION IV": {
          "fields": [
            28
          ],
          "qualifier": "district-champions-plus-power-rating",
          "host": "lhsaa-playoff-host-policy",
          "requires": [
            "certified-select-status",
            "certified-playoff-division",
            "district-champions",
            "official-rating-exceptions-and-tiebreakers"
          ]
        }
      },
      "formulaSource": "https://www.prep-rank.com/explainers/lhsaa-football-power-ratings"
    }
  },
  "OK": {
    "OSSAA": {
      "season": 2026,
      "source": "https://www.maxpreps.com/ok/football/playoffs/",
      "classes": {
        "6A-I": {
          "districtBids": 6,
          "fields": [
            12
          ],
          "districtByes": 2,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers"
          ]
        },
        "6A-II": {
          "districtBids": 6,
          "fields": [
            12
          ],
          "districtByes": 2,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers"
          ]
        },
        "5A": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers"
          ]
        },
        "4A": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers"
          ]
        },
        "3A": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers"
          ]
        },
        "2A-I": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers"
          ]
        },
        "2A-II": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers"
          ]
        },
        "A-I": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers"
          ]
        },
        "A-II": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers"
          ]
        },
        "B-I": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers",
            "small-sided-football-support"
          ]
        },
        "B-II": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers",
            "small-sided-football-support"
          ]
        },
        "C": {
          "districtBids": 4,
          "qualifier": "district-finish",
          "requires": [
            "official-district-count-and-slot-order",
            "district-tiebreakers",
            "small-sided-football-support"
          ]
        }
      },
      "qualificationSource": "https://sports.yahoo.com/articles/oklahomans-2026-high-school-football-234245835.html"
    }
  },
  "CT": {
    "CIAC": {
      "season": 2026,
      "source": "https://www.ctinsider.com/gametimect/football/article/connecticut-football-playoff-picture-scenarios-22545097.php/",
      "classes": {
        "LL": {
          "fields": [
            8
          ],
          "qualifier": "ciac-points",
          "requires": [
            "league-and-alliance-game-designation",
            "official-points-and-tiebreakers"
          ]
        },
        "L": {
          "fields": [
            8
          ],
          "qualifier": "ciac-points",
          "requires": [
            "league-and-alliance-game-designation",
            "official-points-and-tiebreakers"
          ]
        },
        "MM": {
          "fields": [
            8
          ],
          "qualifier": "ciac-points",
          "requires": [
            "league-and-alliance-game-designation",
            "official-points-and-tiebreakers"
          ]
        },
        "M": {
          "fields": [
            8
          ],
          "qualifier": "ciac-points",
          "requires": [
            "league-and-alliance-game-designation",
            "official-points-and-tiebreakers"
          ]
        },
        "SS": {
          "fields": [
            8
          ],
          "qualifier": "ciac-points",
          "requires": [
            "league-and-alliance-game-designation",
            "official-points-and-tiebreakers"
          ]
        },
        "S": {
          "fields": [
            8
          ],
          "qualifier": "ciac-points",
          "requires": [
            "league-and-alliance-game-designation",
            "official-points-and-tiebreakers"
          ]
        }
      }
    }
  },
  "WY": {
    "WHSAA": {
      "season": 2026,
      "source": "https://www.whsaa.org/football/statefootball.html",
      "classes": {
        "4A": {
          "fields": [
            8
          ],
          "qualifier": "conference-finish",
          "conferenceBids": 8,
          "requires": [
            "official-conference-bracket-and-tiebreakers"
          ]
        },
        "3A": {
          "fields": [
            8
          ],
          "qualifier": "conference-finish",
          "conferenceBids": 4,
          "requires": [
            "official-conference-bracket-and-tiebreakers"
          ]
        },
        "2A": {
          "fields": [
            8
          ],
          "qualifier": "conference-finish",
          "conferenceBids": 4,
          "requires": [
            "official-conference-bracket-and-tiebreakers"
          ]
        },
        "1A - 9 MAN": {
          "fields": [
            8
          ],
          "qualifier": "conference-finish",
          "conferenceBids": 4,
          "requires": [
            "official-conference-bracket-and-tiebreakers",
            "small-sided-football-support"
          ]
        },
        "1A - 6 MAN": {
          "fields": [
            8
          ],
          "qualifier": "conference-finish",
          "conferenceBids": 4,
          "requires": [
            "official-conference-bracket-and-tiebreakers",
            "small-sided-football-support"
          ]
        }
      },
      "qualificationSource": "https://k2radio.com/ixp/420/p/football-changes-season-2026-wyoming/"
    }
  },
  "SD": {
    "SDHSAA": {
      "season": 2026,
      "source": "https://sdhsaa.com/football-sd-changes/",
      "classes": {
        "11AAA": {
          "qualifier": "sdhsaa-seed-points",
          "requires": [
            "official-field-size-and-qualification",
            "official-seed-point-averaging-and-tiebreakers"
          ]
        },
        "11AA": {
          "qualifier": "sdhsaa-seed-points",
          "requires": [
            "official-field-size-and-qualification",
            "official-seed-point-averaging-and-tiebreakers"
          ]
        },
        "11A": {
          "qualifier": "sdhsaa-seed-points",
          "requires": [
            "official-field-size-and-qualification",
            "official-seed-point-averaging-and-tiebreakers"
          ]
        },
        "11B": {
          "qualifier": "sdhsaa-seed-points",
          "seedPointsFormula": "sdSmallSeedPoints",
          "requires": [
            "official-field-size-and-qualification",
            "official-seed-point-averaging-and-tiebreakers"
          ]
        },
        "9AA": {
          "qualifier": "sdhsaa-seed-points",
          "seedPointsFormula": "sdSmallSeedPoints",
          "requires": [
            "official-field-size-and-qualification",
            "official-seed-point-averaging-and-tiebreakers",
            "small-sided-football-support"
          ]
        },
        "9A": {
          "qualifier": "sdhsaa-seed-points",
          "seedPointsFormula": "sdSmallSeedPoints",
          "requires": [
            "official-field-size-and-qualification",
            "official-seed-point-averaging-and-tiebreakers",
            "small-sided-football-support"
          ]
        },
        "9B": {
          "qualifier": "sdhsaa-seed-points",
          "seedPointsFormula": "sdSmallSeedPoints",
          "requires": [
            "official-field-size-and-qualification",
            "official-seed-point-averaging-and-tiebreakers",
            "small-sided-football-support"
          ]
        }
      }
    }
  },
  "ND": {
    "NDHSAA": {
      "season": 2026,
      "source": "https://ndhsaa.com/athletics/football",
      "classes": {
        "AAA": {
          "qualifier": "ndhsaa-performance-points",
          "fields": [
            8
          ],
          "requires": [
            "official-regional-qualification",
            "performance-points-formula",
            "official-tiebreakers"
          ]
        },
        "AA": {
          "qualifier": "ndhsaa-performance-points",
          "fields": [
            8
          ],
          "requires": [
            "official-regional-qualification",
            "performance-points-formula",
            "official-tiebreakers"
          ]
        },
        "A": {
          "qualifier": "ndhsaa-performance-points",
          "requires": [
            "official-regional-qualification",
            "performance-points-formula",
            "official-tiebreakers"
          ]
        },
        "9-MAN": {
          "qualifier": "ndhsaa-performance-points",
          "requires": [
            "official-regional-qualification",
            "performance-points-formula",
            "official-tiebreakers",
            "small-sided-football-support"
          ]
        }
      }
    }
  },
  "CO": {
    "CHSAA": {
      "season": 2026,
      "source": "https://chsaanow.com/sports/football",
      "classes": {
        "5A": {
          "qualifier": "chsaa-maxpreps-index",
          "regularSeasonGames": 10,
          "requires": [
            "official-qualification-and-bracket-size",
            "maxpreps-rating-equivalent"
          ]
        },
        "4A": {
          "qualifier": "chsaa-maxpreps-index",
          "regularSeasonGames": 10,
          "requires": [
            "official-qualification-and-bracket-size",
            "maxpreps-rating-equivalent"
          ]
        },
        "3A": {
          "qualifier": "chsaa-maxpreps-index",
          "regularSeasonGames": 10,
          "requires": [
            "official-qualification-and-bracket-size",
            "maxpreps-rating-equivalent"
          ]
        },
        "2A": {
          "qualifier": "chsaa-maxpreps-index",
          "regularSeasonGames": 9,
          "requires": [
            "official-qualification-and-bracket-size",
            "maxpreps-rating-equivalent"
          ]
        },
        "1A": {
          "qualifier": "chsaa-maxpreps-index",
          "regularSeasonGames": 9,
          "requires": [
            "official-qualification-and-bracket-size",
            "maxpreps-rating-equivalent"
          ]
        },
        "8-MAN": {
          "qualifier": "chsaa-maxpreps-index",
          "regularSeasonGames": 9,
          "requires": [
            "official-qualification-and-bracket-size",
            "maxpreps-rating-equivalent",
            "small-sided-football-support"
          ]
        },
        "6-MAN": {
          "qualifier": "chsaa-maxpreps-index",
          "regularSeasonGames": 10,
          "requires": [
            "official-qualification-and-bracket-size",
            "maxpreps-rating-equivalent",
            "small-sided-football-support"
          ]
        }
      },
      "rankingSource": "https://sports.yahoo.com/articles/colorado-high-school-sports-method-103053347.html"
    }
  },
  "WA": {
    "WIAA": {
      "season": 2026,
      "source": "https://www.wiaa.com/rpi-football/",
      "classes": {
        "4A": {
          "qualifier": "district-qualification-and-seeding-committee",
          "rpiWeights": [
            0.4,
            0.4,
            0.2
          ],
          "requires": [
            "official-district-allocation",
            "committee-seeding",
            "official-bracket-size"
          ]
        },
        "3A": {
          "qualifier": "district-qualification-and-seeding-committee",
          "rpiWeights": [
            0.4,
            0.4,
            0.2
          ],
          "requires": [
            "official-district-allocation",
            "committee-seeding",
            "official-bracket-size"
          ]
        },
        "2A": {
          "qualifier": "district-qualification-and-seeding-committee",
          "rpiWeights": [
            0.4,
            0.4,
            0.2
          ],
          "requires": [
            "official-district-allocation",
            "committee-seeding",
            "official-bracket-size"
          ]
        },
        "1A": {
          "qualifier": "district-qualification-and-seeding-committee",
          "rpiWeights": [
            0.4,
            0.4,
            0.2
          ],
          "requires": [
            "official-district-allocation",
            "committee-seeding",
            "official-bracket-size"
          ]
        },
        "2B": {
          "qualifier": "district-qualification-and-seeding-committee",
          "rpiWeights": [
            0.4,
            0.4,
            0.2
          ],
          "requires": [
            "official-district-allocation",
            "committee-seeding",
            "official-bracket-size"
          ]
        },
        "1B": {
          "qualifier": "district-qualification-and-seeding-committee",
          "rpiWeights": [
            0.4,
            0.4,
            0.2
          ],
          "requires": [
            "official-district-allocation",
            "committee-seeding",
            "official-bracket-size",
            "small-sided-football-support"
          ]
        }
      }
    }
  }
});
  // Remaining state associations: source inventory and verified components only.
  // 'observedField' is a historical field, not an assumed permanent rule.
  Object.assign(RULES,{
  "AZ": {
    "AIA": {
      "season": 2026,
      "source": "https://azpreps365.com/championships/football",
      "classes": {
        "OPEN": {
          "fields": [
            12
          ],
          "minGames": 8,
          "firstRoundByes": 4,
          "qualifier": "top-twelve-6a",
          "transferLosersTo": "6A",
          "requires": [
            "certified-aia-maxpreps-ranks",
            "cross-bracket-transfer"
          ]
        },
        "6A": {
          "fields": [
            12
          ],
          "minGames": 8,
          "qualifier": "6a-ranks-13-20-plus-open-losers",
          "reseedAt": [
            2
          ],
          "requires": [
            "certified-aia-maxpreps-ranks",
            "cross-bracket-transfer"
          ]
        },
        "5A": {
          "fields": [
            24
          ],
          "firstRoundByes": 8,
          "minGames": 8,
          "qualifier": "aia-ranking",
          "requires": [
            "certified-aia-maxpreps-ranks"
          ]
        },
        "4A": {
          "fields": [
            24
          ],
          "firstRoundByes": 8,
          "minGames": 8,
          "qualifier": "aia-ranking",
          "requires": [
            "certified-aia-maxpreps-ranks"
          ]
        },
        "3A": {
          "fields": [
            16
          ],
          "minGames": 8,
          "autoBids": 5,
          "atLarge": 11,
          "qualifier": "region-winners-plus-ranking",
          "requires": [
            "certified-region-winners",
            "certified-aia-maxpreps-ranks"
          ]
        },
        "2A": {
          "fields": [
            24
          ],
          "minGames": 8,
          "firstRoundByes": 8,
          "autoBids": 5,
          "atLarge": 19,
          "qualifier": "week-ten-region-crossover-plus-ranking",
          "requires": [
            "official-crossover-pairings",
            "certified-aia-maxpreps-ranks"
          ]
        },
        "1A": {
          "fields": [
            12
          ],
          "minGames": 6,
          "firstRoundByes": 4,
          "autoBids": 4,
          "atLarge": 8,
          "gameFormat": "eight-man",
          "qualifier": "region-winners-plus-ranking",
          "requires": [
            "certified-region-winners",
            "certified-aia-maxpreps-ranks",
            "eight-player-support"
          ]
        }
      }
    }
  },
  "AR": {
    "AAA": {
      "season": 2026,
      "source": "https://www.ahsaa.org/live-feed?page_no=1",
      "classes": {
        "7A": {
          "qualifier": "conference-seeds",
          "conferenceByeSeeds": [
            1,
            2
          ],
          "host": "higher-seed-then-top-bracket-line",
          "requires": [
            "official-conference-bid-count",
            "official-cross-bracket",
            "conference-tiebreakers"
          ]
        },
        "6A": {
          "qualifier": "conference-seeds",
          "conferenceByeSeeds": [
            1,
            2
          ],
          "host": "higher-seed-then-top-bracket-line",
          "requires": [
            "official-conference-bid-count",
            "official-cross-bracket",
            "conference-tiebreakers"
          ]
        },
        "5A": {
          "qualifier": "conference-seeds",
          "requires": [
            "official-conference-bid-count",
            "official-cross-bracket",
            "conference-tiebreakers"
          ]
        },
        "4A": {
          "qualifier": "conference-seeds",
          "rotatingConferenceChampionByes": 2,
          "host": "higher-seed-then-top-bracket-line",
          "requires": [
            "official-conference-bid-count",
            "official-year-rotation",
            "official-cross-bracket",
            "conference-tiebreakers"
          ]
        },
        "3A": {
          "qualifier": "conference-seeds",
          "rotatingConferenceChampionByes": 2,
          "host": "higher-seed-then-top-bracket-line",
          "requires": [
            "official-conference-bid-count",
            "official-year-rotation",
            "official-cross-bracket",
            "conference-tiebreakers"
          ]
        },
        "2A": {
          "qualifier": "conference-seeds",
          "requires": [
            "official-conference-bid-count",
            "official-cross-bracket",
            "conference-tiebreakers"
          ]
        },
        "8-MAN": {
          "fields": [
            12
          ],
          "firstRoundByes": 4,
          "conferenceByeSeeds": [
            1
          ],
          "rotatingSecondSeedBye": 1,
          "qualifier": "conference-seeds",
          "gameFormat": "eight-man",
          "requires": [
            "official-year-rotation",
            "official-cross-bracket",
            "conference-tiebreakers",
            "eight-player-support"
          ]
        }
      }
    }
  },
  "CA": {
    "CIF": {
      "season": 2026,
      "source": "https://www.maxpreps.com/news/zJtJquLIbkafjzKYGAmWEw/california-high-school-football-cif-regional-bowl-pairing-announced.htm",
      "classes": {
        "OPEN": {
          "observedField": 2,
          "qualifier": "committee-selects-top-north-and-south-section-champions",
          "requires": [
            "section-playoffs",
            "committee-selection"
          ]
        },
        "1AA": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "1A": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "2AA": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "2A": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "3AA": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "3A": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "4AA": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "4A": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "5AA": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "5A": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "6AA": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "6A": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "7AA": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        },
        "7A": {
          "observedField": 4,
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "section-champions-committee-bowl-assignment",
          "requires": [
            "section-playoff-formats",
            "committee-division-assignment",
            "committee-regional-pairing"
          ]
        }
      },
      "observedSectionChampions": 56,
      "coverage": "state bowl layer only; ten section tournaments separate"
    }
  },
  "HI": {
    "HHSAA": {
      "season": 2026,
      "source": "https://hhsaa.org/sports/football/tournament/2026/d1-open-bracket",
      "classes": {
        "DIVISION I-OPEN": {
          "observedField": 4,
          "qualifier": "league-berths",
          "requires": [
            "certified-league-berth-allocation",
            "league-playoff-results",
            "official-seeding"
          ]
        },
        "DIVISION I": {
          "observedField": 6,
          "qualifier": "league-berths",
          "requires": [
            "certified-league-berth-allocation",
            "league-playoff-results",
            "official-seeding"
          ],
          "source": "https://hhsaa.org/sports/football/tournament/2026/d1-bracket"
        },
        "DIVISION II": {
          "observedField": 6,
          "qualifier": "league-berths",
          "requires": [
            "certified-league-berth-allocation",
            "league-playoff-results",
            "official-seeding"
          ],
          "source": "https://hhsaa.org/sports/football/tournament/2026/d2-bracket"
        }
      }
    }
  },
  "ID": {
    "IHSAA": {
      "season": 2026,
      "source": "https://idhsaa.org/football",
      "classes": {
        "1A": {
          "qualifier": "idaho-district-berths-and-play-ins",
          "requires": [
            "official-class-specific-bid-allocation",
            "official-play-in-rules",
            "certified-idaho-maxpreps-ranks"
          ]
        },
        "2A": {
          "qualifier": "idaho-district-berths-and-play-ins",
          "requires": [
            "official-class-specific-bid-allocation",
            "official-play-in-rules",
            "certified-idaho-maxpreps-ranks"
          ]
        },
        "3A": {
          "qualifier": "idaho-district-berths-and-play-ins",
          "requires": [
            "official-class-specific-bid-allocation",
            "official-play-in-rules",
            "certified-idaho-maxpreps-ranks"
          ]
        },
        "4A": {
          "qualifier": "idaho-district-berths-and-play-ins",
          "requires": [
            "official-class-specific-bid-allocation",
            "official-play-in-rules",
            "certified-idaho-maxpreps-ranks"
          ]
        },
        "5A": {
          "qualifier": "idaho-district-berths-and-play-ins",
          "requires": [
            "official-class-specific-bid-allocation",
            "official-play-in-rules",
            "certified-idaho-maxpreps-ranks"
          ]
        },
        "6A": {
          "qualifier": "idaho-district-berths-and-play-ins",
          "requires": [
            "official-class-specific-bid-allocation",
            "official-play-in-rules",
            "certified-idaho-maxpreps-ranks"
          ]
        }
      },
      "coverage": "official bracket index; qualification details pending"
    }
  },
  "ME": {
    "MPA": {
      "season": 2026,
      "source": "https://niftisports.com/maine/football/crabtree/",
      "classes": {
        "A": {
          "fields": [
            4,
            4
          ],
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "crabtree-index",
          "tiebreakers": [
            "head-to-head",
            "division-record",
            "overall-record",
            "heal-points",
            "association-decision"
          ],
          "requires": [
            "official-region-membership",
            "heal-points-and-tie-resolution"
          ]
        },
        "B": {
          "fields": [
            6,
            6
          ],
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "crabtree-index",
          "tiebreakers": [
            "head-to-head",
            "division-record",
            "overall-record",
            "heal-points",
            "association-decision"
          ],
          "requires": [
            "official-region-membership",
            "heal-points-and-tie-resolution"
          ]
        },
        "D": {
          "fields": [
            6,
            6
          ],
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "crabtree-index",
          "tiebreakers": [
            "head-to-head",
            "division-record",
            "overall-record",
            "heal-points",
            "association-decision"
          ],
          "requires": [
            "official-region-membership",
            "heal-points-and-tie-resolution"
          ]
        },
        "8-MAN LARGE": {
          "fields": [
            4,
            4
          ],
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "crabtree-index",
          "tiebreakers": [
            "head-to-head",
            "division-record",
            "overall-record",
            "heal-points",
            "association-decision"
          ],
          "requires": [
            "official-region-membership",
            "heal-points-and-tie-resolution",
            "eight-player-support"
          ]
        },
        "8-MAN SMALL": {
          "fields": [
            4,
            4
          ],
          "sides": [
            "North",
            "South"
          ],
          "qualifier": "crabtree-index",
          "tiebreakers": [
            "head-to-head",
            "division-record",
            "overall-record",
            "heal-points",
            "association-decision"
          ],
          "requires": [
            "official-region-membership",
            "heal-points-and-tie-resolution",
            "eight-player-support"
          ]
        },
        "C": {
          "fields": [
            8
          ],
          "qualifier": "crabtree-index",
          "requires": [
            "heal-points-and-tie-resolution"
          ]
        }
      },
      "officialSource": "https://www.mpa.cc/SportPages/SportPageInfo.aspx?L=1&SeasonRoster=0&TournamentID=3"
    }
  },
  "MA": {
    "MIAA": {
      "season": 2026,
      "source": "https://www.miaa.net/news/fall-2026-football-tournament-brackets-released",
      "classes": {
        "DIVISION 1": {
          "fields": [
            16
          ],
          "minWins": 3,
          "minGames": 7,
          "marginCap": 14,
          "qualifier": "miaa-power-rating",
          "host": "higher-seed-first-two-rounds",
          "requires": [
            "certified-eligibility-and-cutoff-tiebreakers",
            "official-post-forfeit-adjustment"
          ]
        },
        "DIVISION 2": {
          "fields": [
            16
          ],
          "minWins": 3,
          "minGames": 7,
          "marginCap": 14,
          "qualifier": "miaa-power-rating",
          "host": "higher-seed-first-two-rounds",
          "requires": [
            "certified-eligibility-and-cutoff-tiebreakers",
            "official-post-forfeit-adjustment"
          ]
        },
        "DIVISION 3": {
          "fields": [
            16
          ],
          "minWins": 3,
          "minGames": 7,
          "marginCap": 14,
          "qualifier": "miaa-power-rating",
          "host": "higher-seed-first-two-rounds",
          "requires": [
            "certified-eligibility-and-cutoff-tiebreakers",
            "official-post-forfeit-adjustment"
          ]
        },
        "DIVISION 4": {
          "fields": [
            16
          ],
          "minWins": 3,
          "minGames": 7,
          "marginCap": 14,
          "qualifier": "miaa-power-rating",
          "host": "higher-seed-first-two-rounds",
          "requires": [
            "certified-eligibility-and-cutoff-tiebreakers",
            "official-post-forfeit-adjustment"
          ]
        },
        "DIVISION 5": {
          "fields": [
            16
          ],
          "minWins": 3,
          "minGames": 7,
          "marginCap": 14,
          "qualifier": "miaa-power-rating",
          "host": "higher-seed-first-two-rounds",
          "requires": [
            "certified-eligibility-and-cutoff-tiebreakers",
            "official-post-forfeit-adjustment"
          ]
        },
        "DIVISION 6": {
          "fields": [
            16
          ],
          "minWins": 3,
          "minGames": 7,
          "marginCap": 14,
          "qualifier": "miaa-power-rating",
          "host": "higher-seed-first-two-rounds",
          "requires": [
            "certified-eligibility-and-cutoff-tiebreakers",
            "official-post-forfeit-adjustment"
          ]
        },
        "DIVISION 7": {
          "fields": [
            16
          ],
          "minWins": 3,
          "minGames": 7,
          "marginCap": 14,
          "qualifier": "miaa-power-rating",
          "host": "higher-seed-first-two-rounds",
          "requires": [
            "certified-eligibility-and-cutoff-tiebreakers",
            "official-post-forfeit-adjustment"
          ]
        },
        "DIVISION 8": {
          "fields": [
            16
          ],
          "minWins": 3,
          "minGames": 7,
          "marginCap": 14,
          "qualifier": "miaa-power-rating",
          "host": "higher-seed-first-two-rounds",
          "requires": [
            "certified-eligibility-and-cutoff-tiebreakers",
            "official-post-forfeit-adjustment"
          ]
        }
      },
      "formulaSource": "https://www.miaa.net/about-power-ratings"
    }
  },
  "MN": {
    "MSHSL": {
      "season": 2026,
      "source": "https://sidelinemn.com/football/how-playoffs-work",
      "classes": {
        "6A": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "qualifier": "section-pods-32-team-state-bracket",
          "requires": [
            "official-section-pod-seeding",
            "official-cross-pod-wiring"
          ]
        },
        "1A": {
          "qualifier": "section-champions",
          "stateField": 8,
          "requires": [
            "official-section-membership",
            "section-seeding",
            "state-bracket-wiring"
          ]
        },
        "2A": {
          "qualifier": "section-champions",
          "stateField": 8,
          "requires": [
            "official-section-membership",
            "section-seeding",
            "state-bracket-wiring"
          ]
        },
        "3A": {
          "qualifier": "section-champions",
          "stateField": 8,
          "requires": [
            "official-section-membership",
            "section-seeding",
            "state-bracket-wiring"
          ]
        },
        "4A": {
          "qualifier": "section-champions",
          "stateField": 8,
          "requires": [
            "official-section-membership",
            "section-seeding",
            "state-bracket-wiring"
          ]
        },
        "5A": {
          "qualifier": "section-champions",
          "stateField": 8,
          "requires": [
            "official-section-membership",
            "section-seeding",
            "state-bracket-wiring"
          ]
        },
        "9-PLAYER": {
          "qualifier": "section-champions",
          "stateField": 8,
          "requires": [
            "official-section-membership",
            "section-seeding",
            "state-bracket-wiring",
            "small-sided-football-support"
          ]
        }
      }
    }
  },
  "MS": {
    "MHSAA": {
      "season": 2026,
      "source": "https://www.misshsaa.com/category/brackets/football-brackets/",
      "classes": {
        "1A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "regionCount": 8,
          "qualifier": "region-finish-fixed-cross-bracket",
          "host": "mhsaa-region-seed-and-host-history",
          "requires": [
            "certified-region-standings",
            "region-tiebreakers",
            "official-home-site-edge-cases"
          ]
        },
        "2A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "regionCount": 8,
          "qualifier": "region-finish-fixed-cross-bracket",
          "host": "mhsaa-region-seed-and-host-history",
          "requires": [
            "certified-region-standings",
            "region-tiebreakers",
            "official-home-site-edge-cases"
          ]
        },
        "3A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "regionCount": 8,
          "qualifier": "region-finish-fixed-cross-bracket",
          "host": "mhsaa-region-seed-and-host-history",
          "requires": [
            "certified-region-standings",
            "region-tiebreakers",
            "official-home-site-edge-cases"
          ]
        },
        "4A": {
          "fields": [
            32
          ],
          "regionBids": 4,
          "regionCount": 8,
          "qualifier": "region-finish-fixed-cross-bracket",
          "host": "mhsaa-region-seed-and-host-history",
          "requires": [
            "certified-region-standings",
            "region-tiebreakers",
            "official-home-site-edge-cases"
          ]
        },
        "5A": {
          "fields": [
            16
          ],
          "regionBids": 4,
          "regionCount": 4,
          "qualifier": "region-finish-fixed-cross-bracket",
          "host": "mhsaa-region-seed-and-host-history",
          "requires": [
            "certified-region-standings",
            "region-tiebreakers",
            "official-home-site-edge-cases"
          ]
        },
        "6A": {
          "fields": [
            16
          ],
          "regionBids": 4,
          "regionCount": 4,
          "qualifier": "region-finish-fixed-cross-bracket",
          "host": "mhsaa-region-seed-and-host-history",
          "requires": [
            "certified-region-standings",
            "region-tiebreakers",
            "official-home-site-edge-cases"
          ]
        },
        "7A": {
          "fields": [
            16
          ],
          "regionBids": 4,
          "regionCount": 4,
          "qualifier": "region-finish-fixed-cross-bracket",
          "host": "mhsaa-region-seed-and-host-history",
          "requires": [
            "certified-region-standings",
            "region-tiebreakers",
            "official-home-site-edge-cases"
          ]
        }
      },
      "hostSource": "https://www.misshsaa.com/2026/10/20/football-playoff-home-team-instructions-2/"
    }
  },
  "MO": {
    "MSHSAA": {
      "season": 2026,
      "source": "https://www.si.com/high-school/missouri/missouri-high-school-football-playoff-brackets-2026-mshsaa-first-round-matchups-and-schedule-01m64asspx4q",
      "classes": {
        "CLASS 1": {
          "qualifier": "district-tournament",
          "requires": [
            "2026-district-seed-point-formula",
            "district-membership",
            "state-cross-bracket"
          ]
        },
        "CLASS 2": {
          "qualifier": "district-tournament",
          "requires": [
            "2026-district-seed-point-formula",
            "district-membership",
            "state-cross-bracket"
          ]
        },
        "CLASS 3": {
          "qualifier": "district-tournament",
          "requires": [
            "2026-district-seed-point-formula",
            "district-membership",
            "state-cross-bracket"
          ]
        },
        "CLASS 4": {
          "qualifier": "district-tournament",
          "requires": [
            "2026-district-seed-point-formula",
            "district-membership",
            "state-cross-bracket"
          ]
        },
        "CLASS 5": {
          "qualifier": "district-tournament",
          "requires": [
            "2026-district-seed-point-formula",
            "district-membership",
            "state-cross-bracket"
          ]
        },
        "CLASS 6": {
          "qualifier": "district-tournament",
          "requires": [
            "2026-district-seed-point-formula",
            "district-membership",
            "state-cross-bracket"
          ]
        },
        "8-MAN": {
          "qualifier": "district-tournament",
          "requires": [
            "2026-district-seed-point-formula",
            "district-membership",
            "state-cross-bracket",
            "eight-player-support"
          ]
        }
      }
    }
  },
  "MT": {
    "MHSA": {
      "season": 2026,
      "source": "https://www.mhsa.org/sports-activities/fall/football-postseason-page/",
      "classes": {
        "AA": {
          "qualifier": "conference-and-rotating-bracket",
          "requires": [
            "official-2026-rotation",
            "official-conference-qualifiers",
            "official-tiebreakers"
          ]
        },
        "A": {
          "qualifier": "conference-and-rotating-bracket",
          "requires": [
            "official-2026-rotation",
            "official-conference-qualifiers",
            "official-tiebreakers"
          ]
        },
        "B": {
          "qualifier": "conference-and-rotating-bracket",
          "requires": [
            "official-2026-rotation",
            "official-conference-qualifiers",
            "official-tiebreakers"
          ]
        },
        "8-PLAYER": {
          "qualifier": "conference-and-rotating-bracket",
          "requires": [
            "official-2026-rotation",
            "official-conference-qualifiers",
            "official-tiebreakers",
            "small-sided-football-support"
          ]
        },
        "C 6-PLAYER": {
          "qualifier": "conference-and-rotating-bracket",
          "requires": [
            "official-2026-rotation",
            "official-conference-qualifiers",
            "official-tiebreakers",
            "small-sided-football-support"
          ]
        }
      }
    }
  },
  "NE": {
    "NSAA": {
      "season": 2026,
      "source": "https://nebprepslive.com/playoffs",
      "classes": {
        "A": {
          "fields": [
            16
          ],
          "autoBids": 0,
          "qualifier": "nsaa-wildcard-average",
          "requires": [
            "certified-district-champions-or-b-finishes",
            "official-eight-game-record-bands",
            "official-strength-of-schedule-ties"
          ]
        },
        "B": {
          "fields": [
            16
          ],
          "autoBids": 10,
          "qualifier": "nsaa-wildcard-average",
          "requires": [
            "certified-district-champions-or-b-finishes",
            "official-eight-game-record-bands",
            "official-strength-of-schedule-ties"
          ]
        },
        "C1": {
          "fields": [
            16
          ],
          "autoBids": 6,
          "qualifier": "nsaa-wildcard-average",
          "requires": [
            "certified-district-champions-or-b-finishes",
            "official-eight-game-record-bands",
            "official-strength-of-schedule-ties"
          ]
        },
        "C2": {
          "fields": [
            16
          ],
          "autoBids": 6,
          "qualifier": "nsaa-wildcard-average",
          "requires": [
            "certified-district-champions-or-b-finishes",
            "official-eight-game-record-bands",
            "official-strength-of-schedule-ties"
          ]
        },
        "D1": {
          "fields": [
            16
          ],
          "autoBids": 7,
          "qualifier": "nsaa-wildcard-average",
          "requires": [
            "certified-district-champions-or-b-finishes",
            "official-eight-game-record-bands",
            "official-strength-of-schedule-ties",
            "small-sided-football-support"
          ]
        },
        "D2": {
          "fields": [
            16
          ],
          "autoBids": 6,
          "qualifier": "nsaa-wildcard-average",
          "requires": [
            "certified-district-champions-or-b-finishes",
            "official-eight-game-record-bands",
            "official-strength-of-schedule-ties",
            "small-sided-football-support"
          ]
        },
        "D3": {
          "fields": [
            16
          ],
          "autoBids": 7,
          "qualifier": "nsaa-wildcard-average",
          "requires": [
            "certified-district-champions-or-b-finishes",
            "official-eight-game-record-bands",
            "official-strength-of-schedule-ties",
            "small-sided-football-support"
          ]
        },
        "D6": {
          "fields": [
            16
          ],
          "autoBids": 0,
          "qualifier": "nsaa-wildcard-average",
          "requires": [
            "certified-district-champions-or-b-finishes",
            "official-eight-game-record-bands",
            "official-strength-of-schedule-ties",
            "small-sided-football-support"
          ]
        }
      },
      "officialRankingSource": "https://secure.nsaahome.org/wildcards/points/index.php?class=A&sport=fb&year=2026"
    }
  },
  "NV": {
    "NIAA": {
      "season": 2026,
      "source": "https://highschoolfootballamerica.com/nevada-adjust-high-school-football-playoff-format-after-30-clark-county-schools-refuse-to-play-bishop-gorman/",
      "classes": {
        "OPEN": {
          "observedField": 3,
          "qualifier": "2026-special-open-format",
          "requires": [
            "official-three-team-assignment",
            "custom-playoff-tree"
          ]
        },
        "1A": {
          "qualifier": "2026-regional-qualification",
          "requires": [
            "official-north-south-bid-allocation",
            "official-cross-bracket",
            "independent-school-exclusions"
          ]
        },
        "2A": {
          "qualifier": "2026-regional-qualification",
          "requires": [
            "official-north-south-bid-allocation",
            "official-cross-bracket",
            "independent-school-exclusions"
          ]
        },
        "3A": {
          "qualifier": "2026-regional-qualification",
          "requires": [
            "official-north-south-bid-allocation",
            "official-cross-bracket",
            "independent-school-exclusions"
          ]
        },
        "4A": {
          "qualifier": "2026-regional-qualification",
          "requires": [
            "official-north-south-bid-allocation",
            "official-cross-bracket",
            "independent-school-exclusions"
          ]
        },
        "5A": {
          "qualifier": "2026-regional-qualification",
          "requires": [
            "official-north-south-bid-allocation",
            "official-cross-bracket",
            "independent-school-exclusions"
          ]
        }
      }
    }
  },
  "NH": {
    "NHIAA": {
      "season": 2026,
      "source": "https://www.nh-highschoolsports.com/playoff-picture-football-oct-31-3/",
      "classes": {
        "DIVISION I": {
          "observedField": 13,
          "qualifier": "conference-champion-byes-plus-rating",
          "requires": [
            "official-conference-bid-formula",
            "official-football-rating",
            "tiebreakers"
          ]
        },
        "DIVISION II": {
          "fields": [
            8
          ],
          "autoBids": 2,
          "atLarge": 6,
          "qualifier": "conference-leaders-then-rating",
          "requires": [
            "official-football-rating",
            "tiebreakers"
          ]
        },
        "DIVISION III": {
          "fields": [
            8
          ],
          "qualifier": "football-rating",
          "requires": [
            "official-football-rating",
            "tiebreakers"
          ]
        },
        "DIVISION IV": {
          "fields": [
            4
          ],
          "qualifier": "football-rating",
          "requires": [
            "official-football-rating",
            "tiebreakers"
          ]
        }
      },
      "officialSource": "https://www.nhiaa.org/sports/fall/football/"
    }
  },
  "NJ": {
    "NJSIAA": {
      "season": 2026,
      "source": "https://cjsportsradio.com/2026/10/20/playoff-primer-with-a-few-more-tweaks-this-season-here-are-the-basics-to-know-about-njsiaa-playoff-seeding-in-2026/",
      "classes": {
        "GROUP 1": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "supersections": 2,
          "supersectionBids": 16,
          "minWins": 2,
          "uprWeights": [
            0.4,
            0.6
          ],
          "qualifier": "upr-head-to-head-snake",
          "requires": [
            "certified-week-seven-si",
            "certified-multiplier-status",
            "supersection-membership",
            "official-tiebreakers",
            "cross-section-wiring"
          ]
        },
        "GROUP 2": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "supersections": 2,
          "supersectionBids": 16,
          "minWins": 2,
          "uprWeights": [
            0.4,
            0.6
          ],
          "qualifier": "upr-head-to-head-snake",
          "requires": [
            "certified-week-seven-si",
            "certified-multiplier-status",
            "supersection-membership",
            "official-tiebreakers",
            "cross-section-wiring"
          ]
        },
        "GROUP 3": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "supersections": 2,
          "supersectionBids": 16,
          "minWins": 2,
          "uprWeights": [
            0.4,
            0.6
          ],
          "qualifier": "upr-head-to-head-snake",
          "requires": [
            "certified-week-seven-si",
            "certified-multiplier-status",
            "supersection-membership",
            "official-tiebreakers",
            "cross-section-wiring"
          ]
        },
        "GROUP 4": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "supersections": 2,
          "supersectionBids": 16,
          "minWins": 2,
          "uprWeights": [
            0.4,
            0.6
          ],
          "qualifier": "upr-head-to-head-snake",
          "requires": [
            "certified-week-seven-si",
            "certified-multiplier-status",
            "supersection-membership",
            "official-tiebreakers",
            "cross-section-wiring"
          ]
        },
        "GROUP 5": {
          "fields": [
            8,
            8,
            8,
            8
          ],
          "supersections": 2,
          "supersectionBids": 16,
          "minWins": 2,
          "uprWeights": [
            0.4,
            0.6
          ],
          "qualifier": "upr-head-to-head-snake",
          "requires": [
            "certified-week-seven-si",
            "certified-multiplier-status",
            "supersection-membership",
            "official-tiebreakers",
            "cross-section-wiring"
          ]
        },
        "NON-PUBLIC A": {
          "qualifier": "non-public-seeding",
          "requires": [
            "official-non-public-bracket-and-selection"
          ]
        },
        "NON-PUBLIC B": {
          "qualifier": "non-public-seeding",
          "requires": [
            "official-non-public-bracket-and-selection"
          ]
        }
      },
      "officialSource": "https://www.njsiaa.org/sports/football"
    }
  },
  "NM": {
    "NMAA": {
      "season": 2026,
      "source": "https://nmact.powermediallc.org/seeding-selection/seeding-and-selection-football/",
      "classes": {
        "2A": {
          "qualifier": "nmaa-five-criteria-selection",
          "criteria": [
            "district-finish",
            "head-to-head",
            "overall-record",
            "maxpreps",
            "school-input"
          ],
          "tiebreakers": [
            "head-to-head",
            "maxpreps-sos"
          ],
          "observedField": 12,
          "requires": [
            "official-class-field-size",
            "certified-district-placements",
            "school-input",
            "certified-maxpreps-ranking-and-sos"
          ]
        },
        "3A": {
          "qualifier": "nmaa-five-criteria-selection",
          "criteria": [
            "district-finish",
            "head-to-head",
            "overall-record",
            "maxpreps",
            "school-input"
          ],
          "tiebreakers": [
            "head-to-head",
            "maxpreps-sos"
          ],
          "requires": [
            "official-class-field-size",
            "certified-district-placements",
            "school-input",
            "certified-maxpreps-ranking-and-sos"
          ]
        },
        "4A": {
          "qualifier": "nmaa-five-criteria-selection",
          "criteria": [
            "district-finish",
            "head-to-head",
            "overall-record",
            "maxpreps",
            "school-input"
          ],
          "tiebreakers": [
            "head-to-head",
            "maxpreps-sos"
          ],
          "requires": [
            "official-class-field-size",
            "certified-district-placements",
            "school-input",
            "certified-maxpreps-ranking-and-sos"
          ]
        },
        "5A": {
          "qualifier": "nmaa-five-criteria-selection",
          "criteria": [
            "district-finish",
            "head-to-head",
            "overall-record",
            "maxpreps",
            "school-input"
          ],
          "tiebreakers": [
            "head-to-head",
            "maxpreps-sos"
          ],
          "requires": [
            "official-class-field-size",
            "certified-district-placements",
            "school-input",
            "certified-maxpreps-ranking-and-sos"
          ]
        },
        "6A": {
          "qualifier": "nmaa-five-criteria-selection",
          "criteria": [
            "district-finish",
            "head-to-head",
            "overall-record",
            "maxpreps",
            "school-input"
          ],
          "tiebreakers": [
            "head-to-head",
            "maxpreps-sos"
          ],
          "requires": [
            "official-class-field-size",
            "certified-district-placements",
            "school-input",
            "certified-maxpreps-ranking-and-sos"
          ]
        },
        "6-MAN": {
          "qualifier": "nmaa-five-criteria-selection",
          "criteria": [
            "district-finish",
            "head-to-head",
            "overall-record",
            "maxpreps",
            "school-input"
          ],
          "tiebreakers": [
            "head-to-head",
            "maxpreps-sos"
          ],
          "requires": [
            "official-class-field-size",
            "certified-district-placements",
            "school-input",
            "certified-maxpreps-ranking-and-sos",
            "small-sided-football-support"
          ]
        },
        "8-MAN": {
          "qualifier": "nmaa-five-criteria-selection",
          "criteria": [
            "district-finish",
            "head-to-head",
            "overall-record",
            "maxpreps",
            "school-input"
          ],
          "tiebreakers": [
            "head-to-head",
            "maxpreps-sos"
          ],
          "requires": [
            "official-class-field-size",
            "certified-district-placements",
            "school-input",
            "certified-maxpreps-ranking-and-sos",
            "small-sided-football-support"
          ]
        }
      }
    }
  },
  "NY": {
    "NYSPHSAA": {
      "season": 2026,
      "source": "https://www.maxpreps.com/tournament/list/z41ANN0EWUG5_ZNk8DIP8w/football-26/2026-nysphsaa-football-championships.htm",
      "classes": {
        "AA": {
          "qualifier": "section-champions",
          "requires": [
            "official-section-qualifying-brackets",
            "regional-slot-allocation"
          ]
        },
        "A": {
          "qualifier": "section-champions",
          "requires": [
            "official-section-qualifying-brackets",
            "regional-slot-allocation"
          ]
        },
        "B": {
          "qualifier": "section-champions",
          "requires": [
            "official-section-qualifying-brackets",
            "regional-slot-allocation"
          ]
        },
        "C": {
          "qualifier": "section-champions",
          "requires": [
            "official-section-qualifying-brackets",
            "regional-slot-allocation"
          ]
        },
        "D": {
          "qualifier": "section-champions",
          "requires": [
            "official-section-qualifying-brackets",
            "regional-slot-allocation"
          ]
        },
        "8-MAN": {
          "qualifier": "section-champions",
          "requires": [
            "official-section-qualifying-brackets",
            "regional-slot-allocation",
            "eight-player-support"
          ]
        }
      }
    }
  },
  "PA": {
    "PIAA": {
      "season": 2026,
      "source": "https://www.piaa.org/news/details.aspx?ID=4617",
      "classes": {
        "1A": {
          "qualifier": "district-qualifiers",
          "requires": [
            "official-2026-district-allocations",
            "district-specific-formats",
            "state-bracket-wiring"
          ]
        },
        "2A": {
          "qualifier": "district-qualifiers",
          "requires": [
            "official-2026-district-allocations",
            "district-specific-formats",
            "state-bracket-wiring"
          ]
        },
        "3A": {
          "qualifier": "district-qualifiers",
          "requires": [
            "official-2026-district-allocations",
            "district-specific-formats",
            "state-bracket-wiring"
          ]
        },
        "4A": {
          "qualifier": "district-qualifiers",
          "requires": [
            "official-2026-district-allocations",
            "district-specific-formats",
            "state-bracket-wiring"
          ]
        },
        "5A": {
          "qualifier": "district-qualifiers",
          "requires": [
            "official-2026-district-allocations",
            "district-specific-formats",
            "state-bracket-wiring"
          ]
        },
        "6A": {
          "qualifier": "district-qualifiers",
          "requires": [
            "official-2026-district-allocations",
            "district-specific-formats",
            "state-bracket-wiring"
          ]
        }
      }
    }
  },
  "RI": {
    "RIIL": {
      "season": 2026,
      "source": "https://www.riil.org/SportPages/SportPageInfo.aspx?TournamentID=3",
      "classes": {
        "DIVISION I": {
          "qualifier": "riil-division-playoff",
          "requires": [
            "official-2026-rpi-and-eligibility",
            "division-specific-field-size",
            "official-cross-bracket"
          ]
        },
        "DIVISION II": {
          "qualifier": "riil-division-playoff",
          "requires": [
            "official-2026-rpi-and-eligibility",
            "division-specific-field-size",
            "official-cross-bracket"
          ]
        },
        "DIVISION III": {
          "qualifier": "riil-division-playoff",
          "requires": [
            "official-2026-rpi-and-eligibility",
            "division-specific-field-size",
            "official-cross-bracket"
          ]
        },
        "DIVISION IV": {
          "qualifier": "riil-division-playoff",
          "requires": [
            "official-2026-rpi-and-eligibility",
            "division-specific-field-size",
            "official-cross-bracket"
          ]
        }
      },
      "coverage": "association and championship divisions only"
    }
  },
  "UT": {
    "UHSAA": {
      "season": 2026,
      "source": "https://www.uhsaa.org/rpi/faq.php",
      "classes": {
        "1A": {
          "qualifier": "uhsaa-football-rpi",
          "minGames": 6,
          "rpiWeights": [
            0.45,
            0.45,
            0.1
          ],
          "requires": [
            "official-class-bracket-size",
            "official-owp-exclusion-and-tiebreakers"
          ]
        },
        "2A": {
          "qualifier": "uhsaa-football-rpi",
          "minGames": 6,
          "rpiWeights": [
            0.45,
            0.45,
            0.1
          ],
          "requires": [
            "official-class-bracket-size",
            "official-owp-exclusion-and-tiebreakers"
          ]
        },
        "3A": {
          "qualifier": "uhsaa-football-rpi",
          "minGames": 6,
          "rpiWeights": [
            0.45,
            0.45,
            0.1
          ],
          "requires": [
            "official-class-bracket-size",
            "official-owp-exclusion-and-tiebreakers"
          ]
        },
        "4A": {
          "qualifier": "uhsaa-football-rpi",
          "minGames": 6,
          "rpiWeights": [
            0.45,
            0.45,
            0.1
          ],
          "requires": [
            "official-class-bracket-size",
            "official-owp-exclusion-and-tiebreakers"
          ]
        },
        "5A": {
          "qualifier": "uhsaa-football-rpi",
          "minGames": 6,
          "rpiWeights": [
            0.45,
            0.45,
            0.1
          ],
          "requires": [
            "official-class-bracket-size",
            "official-owp-exclusion-and-tiebreakers"
          ]
        },
        "6A": {
          "qualifier": "uhsaa-football-rpi",
          "minGames": 6,
          "rpiWeights": [
            0.45,
            0.45,
            0.1
          ],
          "requires": [
            "official-class-bracket-size",
            "official-owp-exclusion-and-tiebreakers"
          ]
        },
        "8-PLAYER": {
          "qualifier": "uhsaa-football-rpi",
          "minGames": 6,
          "rpiWeights": [
            0.45,
            0.45,
            0.1
          ],
          "requires": [
            "official-class-bracket-size",
            "official-owp-exclusion-and-tiebreakers",
            "eight-player-support"
          ]
        }
      }
    }
  },
  "VT": {
    "VPA": {
      "season": 2026,
      "source": "https://vfn.nsnsports.net/playoffs.html",
      "classes": {
        "DIVISION I": {
          "qualifier": "vifl-quality-point-rating",
          "observedField": 8,
          "requires": [
            "official-class-field-size",
            "certified-vifl-game-list",
            "multi-team-tiebreakers"
          ]
        },
        "DIVISION II": {
          "qualifier": "vifl-quality-point-rating",
          "requires": [
            "official-class-field-size",
            "certified-vifl-game-list",
            "multi-team-tiebreakers"
          ]
        },
        "DIVISION III": {
          "qualifier": "vifl-quality-point-rating",
          "requires": [
            "official-class-field-size",
            "certified-vifl-game-list",
            "multi-team-tiebreakers"
          ]
        }
      },
      "officialSource": "https://vpaonline.org/athletics/faqs-for-athletics/"
    }
  },
  "VA": {
    "VHSL": {
      "season": 2026,
      "source": "https://www.vhsl.org/football/",
      "classes": {
        "CLASS 1": {
          "qualifier": "region-specific-playoff",
          "finalsSite": "Salem City Stadium",
          "requires": [
            "official-region-format",
            "vhsl-rating-formula",
            "state-semifinal-pairing"
          ]
        },
        "CLASS 2": {
          "qualifier": "region-specific-playoff",
          "finalsSite": "Salem City Stadium",
          "requires": [
            "official-region-format",
            "vhsl-rating-formula",
            "state-semifinal-pairing"
          ]
        },
        "CLASS 3": {
          "qualifier": "region-specific-playoff",
          "finalsSite": "Salem City Stadium",
          "requires": [
            "official-region-format",
            "vhsl-rating-formula",
            "state-semifinal-pairing"
          ]
        },
        "CLASS 4": {
          "qualifier": "region-specific-playoff",
          "finalsSite": "Salem City Stadium",
          "requires": [
            "official-region-format",
            "vhsl-rating-formula",
            "state-semifinal-pairing"
          ]
        },
        "CLASS 5": {
          "qualifier": "region-specific-playoff",
          "finalsSite": "James Madison University",
          "requires": [
            "official-region-format",
            "vhsl-rating-formula",
            "state-semifinal-pairing"
          ]
        },
        "CLASS 6": {
          "qualifier": "region-specific-playoff",
          "finalsSite": "James Madison University",
          "requires": [
            "official-region-format",
            "vhsl-rating-formula",
            "state-semifinal-pairing"
          ]
        }
      }
    }
  },
  "WV": {
    "WVSSAC": {
      "season": 2026,
      "source": "https://www.wvssac.org/final-wvssac-week-football-ratings/",
      "classes": {
        "A": {
          "observedField": 16,
          "qualifier": "wvssac-rating",
          "requires": [
            "official-2026-rating-plan",
            "bonus-points-and-tiebreakers"
          ]
        },
        "AA": {
          "observedField": 16,
          "qualifier": "wvssac-rating",
          "requires": [
            "official-2026-rating-plan",
            "bonus-points-and-tiebreakers"
          ]
        },
        "AAA": {
          "observedField": 16,
          "qualifier": "wvssac-rating",
          "requires": [
            "official-2026-rating-plan",
            "bonus-points-and-tiebreakers"
          ]
        },
        "AAAA": {
          "observedField": 16,
          "qualifier": "wvssac-rating",
          "requires": [
            "official-2026-rating-plan",
            "bonus-points-and-tiebreakers"
          ]
        }
      },
      "bracketSource": "https://www.wvssac.org/2026-football-championship-central/"
    }
  }
});
  function rule(state,association,classification){
    const r=RULES[String(state).toUpperCase()]?.[String(association).toUpperCase()];
    return r?.classes[String(classification).trim().toUpperCase()]||null;
  }
  // Standard fixed seed tree. Missing seeds are structural byes, not phantom
  // games. Each side is independent; winners enter the state rounds. Slots are
  // 1-indexed within their own side, never statewide across both halves.
  function bracket(fields){
    if(!Array.isArray(fields)||!fields.length||![1,2,4].includes(fields.length)||
       fields.some(n=>!Number.isInteger(n)||n<1||n>128))
      throw Error('Invalid bracket field');
    const games=[];let id=0;
    function match(a,b,round,side){
      if(!a)return b;if(!b)return a;
      const key=++id;
      games.push({id:key,round,side,a,b});
      return {winner:key};
    }
    const roots=fields.map((n,side)=>{
      let size=1,rounds=0;
      while(size<n){size*=2;rounds++;}
      let order=[1];
      while(order.length<size){const sum=order.length*2+1;order=order.flatMap(x=>[x,sum-x]);}
      let slots=order.map(seed=>seed<=n?{side,seed}:null);
      for(let round=1;slots.length>1;round++){
        const next=[];
        for(let i=0;i<slots.length;i+=2)next.push(match(slots[i],slots[i+1],round,side));
        slots=next;
      }
      return {root:slots[0],rounds};
    });
    let remaining=roots.map(x=>x.root);
    let round=Math.max(...roots.map(x=>x.rounds))+1;
    while(remaining.length>1){
      const next=[];
      for(let i=0;i<remaining.length;i+=2)next.push(match(remaining[i],remaining[i+1],round,-1));
      remaining=next;round++;
    }
    const champion=remaining[0];
    return {games,champion};
  }
  // NCHSAA published RPI, for an in-association regular-season schedule only.
  // Input games have already been filtered for eligibility, opt-outs and
  // no-contests by the caller. No invented records for missing opponents.
  function ncRpi(games){
    const by=new Map();
    function add(a,b,w){if(!by.has(a))by.set(a,[]);by.get(a).push({opponent:b,w});}
    games.forEach(g=>{
      if(g.noContest||g.postseason||g.eligible===false)return;
      if(g.home===g.away)throw Error('Self-match');
      if(!Number.isFinite(g.homeScore)||!Number.isFinite(g.awayScore)||g.homeScore<0||g.awayScore<0)return;
      const w=g.homeScore===g.awayScore?0.5:g.homeScore>g.awayScore?1:0;
      add(g.home,g.away,w);add(g.away,g.home,1-w);
    });
    const avg=a=>a.length?a.reduce((n,v)=>n+v,0)/a.length:null;
    const wp=(uid,exclude)=>avg((by.get(uid)||[]).filter(g=>g.opponent!==exclude).map(g=>g.w));
    const owp=uid=>avg((by.get(uid)||[]).map(g=>wp(g.opponent,uid)).filter(x=>x!==null));
    const out=new Map();
    by.forEach((rows,uid)=>{
      const w=wp(uid),o=owp(uid),oo=avg(rows.map(g=>owp(g.opponent)).filter(x=>x!==null));
      out.set(uid,o===null||oo===null?null:0.4*w+0.4*o+0.2*oo);
    });
    return out;
  }
  // Texas 6A: caller supplies certified district finish and official
  // realignment enrollment. Reject missing/ambiguous input rather than guess.
  function texas6A(district){
    if(!Array.isArray(district)||district.length<4)throw Error('Missing district standings');
    const ranked=district.slice().sort((a,b)=>a.finish-b.finish).slice(0,4);
    if(ranked.some((t,i)=>t.finish!==i+1||!Number.isFinite(t.enrollment)||t.enrollment<=0))
      throw Error('Missing certified finish or enrollment');
    const enrolled=ranked.slice().sort((a,b)=>b.enrollment-a.enrollment);
    if(enrolled[1].enrollment===enrolled[2].enrollment)throw Error('Enrollment tie requires official resolution');
    const large=new Set(enrolled.slice(0,2).map(t=>t.uid));
    return {I:ranked.filter(t=>large.has(t.uid)),II:ranked.filter(t=>!large.has(t.uid))};
  }

  // All rating functions operate on certified, completed regular-season
  // games only. Unknown scores, canceled games and ineligible games must
  // be omitted; no invented opponent records. Team IDs may be numbers/strings.
  function seasonRecords(games){
    const records=new Map();
    function row(id){if(!records.has(id))records.set(id,[]);return records.get(id);}
    for(const g of games){
      if(g.noContest||g.postseason||g.eligible===false)continue;
      if(g.home===g.away)throw Error('Self-match');
      if(!Number.isFinite(g.homeScore)||!Number.isFinite(g.awayScore)||g.homeScore<0||g.awayScore<0)continue;
      const w=g.homeScore===g.awayScore?.5:g.homeScore>g.awayScore?1:0;
      row(g.home).push({opponent:g.away,w,margin:g.homeScore-g.awayScore,game:g,forfeit:g.forfeitBy===g.home});
      row(g.away).push({opponent:g.home,w:1-w,margin:g.awayScore-g.homeScore,game:g,forfeit:g.forfeitBy===g.away});
    }
    return records;
  }
  const sum=(rows,f)=>rows.reduce((n,x)=>n+f(x),0);
  const mean=xs=>xs.length?sum(xs,x=>x)/xs.length:null;
  const round=(n,d)=>Math.round((n+Number.EPSILON)*10**d)/10**d;
  // Iowa uses COMBINED records, not the NC/GA average of percentages.
  // This adapter covers an entirely in-state season. External opponents
  // require official external records/neutral OOWP and are not guessed.
  function iowaRpi(games){
    const by=seasonRecords(games),out=new Map();
    const composite=ids=>{
      let wins=0,played=0;
      ids.forEach(id=>{const a=by.get(id)||[];wins+=sum(a,x=>x.w);played+=a.length;});
      return played?wins/played:null;
    };
    for(const [uid,rows] of by){
      const opp=rows.map(x=>x.opponent),wp=composite([uid]),owp=composite(opp);
      const oowp=composite(opp.flatMap(id=>(by.get(id)||[]).map(x=>x.opponent)));
      out.set(uid,{wp,owp,oowp,rating:owp===null||oowp===null?null:.375*wp+.375*owp+.25*oowp});
    }
    return out;
  }
  // Iowa's district-margin average, not all-game point differential.
  // Call with games already filtered to official district contests.
  function cappedDistrictMargin(games,cap=17,overtime=1){
    if(!Number.isFinite(cap)||cap<=0||!Number.isFinite(overtime)||overtime<0||overtime>cap)throw Error('Invalid margin rule');
    return new Map([...seasonRecords(games)].map(([uid,rows])=>[uid,mean(rows.map(r=>r.game.overtime?Math.sign(r.margin)*overtime:Math.max(-cap,Math.min(cap,r.margin))))]));
  }
  // Select official automatic bids, then fill remaining field by an already
  // fully ordered rating list. Tiebreaks must be resolved by the caller.
  function selectField(ranked,automatic,size){
    if(!Number.isInteger(size)||size<1||new Set(ranked).size!==ranked.length||new Set(automatic).size!==automatic.length||
       automatic.length>size||automatic.some(id=>!ranked.includes(id)))throw Error('Invalid certified field');
    const picks=new Set(automatic);
    for(const uid of ranked){if(picks.size>=size)break;picks.add(uid);}
    return ranked.filter(uid=>picks.has(uid));
  }
  // OH first-level points, plus defeated/tied opponents' first-level totals
  // divided by the published second-level divisor. At the end of the
  // regular season, open dates are 10 minus games played for each opponent.
  // Earlier snapshots may pass elapsedWeeks (1..10) explicitly.
  function ohioHarbin(games,divisions,elapsedWeeks=10){
    if(!Number.isInteger(elapsedWeeks)||elapsedWeeks<1||elapsedWeeks>10)throw Error('Invalid Ohio week');
    const by=seasonRecords(games),out=new Map(),levels=new Map();
    const value=id=>{const d=divisions.get(id);if(!Number.isInteger(d)||d<1||d>7)throw Error('Missing Ohio division '+id);return 7-.5*d;};
    by.forEach((rows,id)=>{
      if(rows.length>elapsedWeeks)throw Error('Ohio record beyond rating date');
      levels.set(id,sum(rows,r=>r.w*value(r.opponent)));
    });
    by.forEach((rows,id)=>{
      const first=levels.get(id),second=sum(rows,r=>r.w*levels.get(r.opponent));
      const divisor=100-sum(rows,r=>elapsedWeeks-by.get(r.opponent).length);
      if(divisor<=0)throw Error('Invalid Ohio divisor');
      out.set(id,{first,second,divisor,rating:first/rows.length+10*second/divisor});
    });
    return out;
  }
  // Michigan eleven-player strength of schedule. The bonus is the SUM of
  // each opponent's separate bonus average, not the mean of the averages.
  function michiganPoints(games,divisions){
    const by=seasonRecords(games),out=new Map(),bonus=[6,6,5,5,4,4,3,3];
    const div=id=>{const d=divisions.get(id);if(!Number.isInteger(d)||d<1||d>8)throw Error('Missing Michigan division '+id);return d;};
    by.forEach((rows,id)=>{
      if(rows.some(r=>r.w===.5))throw Error('Michigan varsity game needs a winner');
      const wins=sum(rows,r=>r.w*(65-5*div(r.opponent)))/rows.length;
      const sos=sum(rows,r=>{
        if(r.forfeit)return 0;
        const a=by.get(r.opponent);
        return bonus[div(r.opponent)-1]*sum(a,x=>x.w)/a.length;
      });
      out.set(id,{wins,sos,rating:round(wins+sos,3)});
    });
    return out;
  }
  // Louisiana ordinary in-association games. School's class/division value
  // must be supplied from certified LHSAA rating alignment (larger number
  // = larger school). Special forfeit / out-of-state rules are separate.
  function louisianaPower(games,levels){
    const by=seasonRecords(games),out=new Map();
    const level=id=>{const x=levels.get(id);if(!Number.isInteger(x)||x<1)throw Error('Missing LHSAA power class '+id);return x;};
    by.forEach((rows,id)=>{
      if(rows.some(r=>r.w===.5||r.game.doubleForfeit))throw Error('Special LHSAA result requires official adjudication');
      const strength=mean(rows.map(r=>{const a=by.get(r.opponent);return 10*sum(a,x=>x.w)/a.length;}));
      const wins=mean(rows.map(r=>10*r.w));
      const playUp=mean(rows.map(r=>2*Math.max(0,level(r.opponent)-level(id))));
      out.set(id,{strength:round(strength,2),rating:round(strength+wins+playUp,2)});
    });
    return out;
  }
  // GHSA 2026-28 PSR for an all-GHSA schedule. For non-GHSA games,
  // official counted/no-contest status and certified opponent records are
  // required before using this adapter; no implicit 0.9 approximation.
  function georgiaPsr(games){
    if(games.some(g=>g.nonMember&&!g.noContest))throw Error('GHSA external opponent adjustment required');
    const by=seasonRecords(games),out=new Map();
    const wp=(id,exclude)=>mean((by.get(id)||[]).filter(r=>r.opponent!==exclude).map(r=>r.w));
    const ow=id=>mean((by.get(id)||[]).map(r=>wp(r.opponent,id)).filter(x=>x!==null));
    by.forEach((rows,id)=>{
      const w=wp(id),o=ow(id),oo=mean(rows.map(r=>ow(r.opponent)).filter(x=>x!==null));
      out.set(id,{wp:w,owp:o,oowp:oo,rating:o===null||oo===null?null:.35*w+.35*o+.30*oo});
    });
    return out;
  }
  // Preserve region champions inside GHSA's hosting half while preserving
  // relative PSR order within each half. A low-ranked champion displaces
  // the lowest non-champion; a champion below the cut cannot be dropped.
  function georgiaField(ranked,champions,size=32){
    if(size%2||champions.length>size/2)throw Error('Invalid GHSA host slots');
    const field=selectField(ranked,champions,size);
    const hosts=selectField(field,champions,Math.min(size/2,field.length));
    const hostSet=new Set(hosts);
    return hosts.concat(field.filter(uid=>!hostSet.has(uid)));
  }
  // NC: take top eligible teams in the classification, then geographic
  // halves (west longitude first); keep RPI order within each half.
  // An odd field requires the caller's official draw for the center school.
  function northCarolinaField(ranked,capacity,centerSide){
    if(!Number.isInteger(capacity)||capacity<1)throw Error('Invalid NC field');
    if(new Set(ranked.map(t=>t.uid)).size!==ranked.length)throw Error('Duplicate NC school');
    const chosen=ranked.filter(t=>t.eligible!==false).slice(0,2*capacity);
    if(chosen.some(t=>!Number.isFinite(t.longitude)))throw Error('Missing NC school longitude');
    const order=new Map(chosen.map((t,i)=>[t.uid,i]));
    const geo=chosen.slice().sort((a,b)=>a.longitude-b.longitude||order.get(a.uid)-order.get(b.uid));
    if(geo.length%2&&centerSide!=='West'&&centerSide!=='East')throw Error('NC center school draw required');
    const split=Math.floor(geo.length/2)+(geo.length%2&&centerSide==='West'?1:0);
    const rank=rows=>rows.sort((a,b)=>order.get(a.uid)-order.get(b.uid)).map(t=>t.uid);
    return {West:rank(geo.slice(0,split)),East:rank(geo.slice(split))};
  }
  // Illinois statewide qualification/seeding base statistics. Conference
  // champions, Chicago exceptions and last-spot ties are certified separately.
  function illinoisPoints(games){
    const by=seasonRecords(games),out=new Map();
    const wins=id=>sum(by.get(id)||[],r=>r.w);
    by.forEach((rows,id)=>out.set(id,{wins:wins(id),opponentWins:sum(rows,r=>wins(r.opponent)),defeatedOpponentWins:sum(rows,r=>r.w===1?wins(r.opponent):0)}));
    return out;
  }
  function illinoisHost(a,b,round){
    if(round===1)return a.seed<b.seed?a.uid:b.uid;
    if(!Number.isInteger(a.hosted)||!Number.isInteger(b.hosted))throw Error('Missing IHSA host history');
    return a.hosted!==b.hosted?(a.hosted<b.hosted?a.uid:b.uid):(a.seed<b.seed?a.uid:b.uid);
  }
  // South Dakota 2026 11B and 9-player seed-point table. Forfeiting teams
  // receive minimum loss points; >1 forfeit is handled by eligibility logic.
  function sdSmallSeedPoints(opponentWP,win,forfeit=false){
    if(!Number.isFinite(opponentWP)||opponentWP<0||opponentWP>1||typeof win!=='boolean')throw Error('Invalid SD seed points');
    if(forfeit)return 28.5;
    const band=Math.min(7,Math.floor(opponentWP*8));
    return (win?41:28.5)+1.5*band;
  }
  // Basic Colley rating for certified same/adjacent Oregon classifications.
  // Caller filters incompatible formats and non-Oregon games; the remaining
  // OSAA RPI/adjusted-seeding steps are distinct.
  function colleyRatings(games){
    const by=seasonRecords(games),ids=[...by.keys()],index=new Map(ids.map((id,i)=>[id,i]));
    const A=ids.map((id,i)=>{
      const rows=by.get(id),a=Array(ids.length+1).fill(0);
      a[i]=2+rows.length;
      for(const r of rows)a[index.get(r.opponent)]--;
      a[ids.length]=1+(2*sum(rows,r=>r.w)-rows.length)/2;return a;
    });
    for(let k=0;k<ids.length;k++){
      let p=k;for(let i=k+1;i<ids.length;i++)if(Math.abs(A[i][k])>Math.abs(A[p][k]))p=i;
      [A[k],A[p]]=[A[p],A[k]];
      const pivot=A[k][k];if(Math.abs(pivot)<1e-12)throw Error('Singular Colley matrix');
      for(let j=k;j<=ids.length;j++)A[k][j]/=pivot;
      for(let i=0;i<ids.length;i++)if(i!==k){
        const n=A[i][k];if(!n)continue;
        for(let j=k;j<=ids.length;j++)A[i][j]-=n*A[k][j];
      }
    }
    return new Map(ids.map((id,i)=>[id,A[i][ids.length]]));
  }

  // Maine Crabtree uses pooled opponent records, including repeat opponents.
  // Non-classified and out-of-state opponents affect own record only.
  function maineCrabtree(games,eligibleOpponents){
    const by=seasonRecords(games),out=new Map();
    for(const [uid,rows] of by){
      let wins=0,n=0;
      for(const r of rows){
        if(eligibleOpponents&&!eligibleOpponents.has(r.opponent))continue;
        const a=by.get(r.opponent)||[];wins+=sum(a,x=>x.w);n+=a.length;
      }
      const wp=sum(rows,r=>r.w)/rows.length,owp=n?wins/n:null;
      out.set(uid,{wp,owp,rating:owp===null?null:round(100*(wp+owp),3)});
    }
    return out;
  }
  // VIFL quality points, only association-approved VIFL contests.
  function vermontQpr(games,division){
    const by=seasonRecords(games),out=new Map(),values=[10,7,5];
    const value=id=>{const d=division.get(id);if(!Number.isInteger(d)||d<1||d>3)throw Error('Missing VIFL division');return values[d-1];};
    for(const [uid,rows] of by){
      if(rows.some(r=>r.w===.5))throw Error('VIFL tie treatment requires adjudication');
      const own=sum(rows,r=>r.w?value(r.opponent):Math.max(0,value(r.opponent)-value(uid)));
      const opponent=sum(rows,r=>2*sum(by.get(r.opponent),x=>x.w));
      out.set(uid,{own,opponent,rating:(own+opponent)/rows.length});
    }
    return out;
  }
  // MIAA: solve rating = capped average margin + average opponent rating.
  // Damped synchronous iteration removes bipartite oscillation and fixes
  // the arbitrary additive constant at zero degree-weighted mean.
  // Only ordinary completed contests: forfeit corrections are a separate step.
  function massachusettsPower(games,{cap=14,tolerance=1e-9,maxIterations=30000}={}){
    if(games.some(g=>g.forfeitBy!=null&&!g.noContest&&!g.postseason&&g.eligible!==false))throw Error('MIAA forfeits require official post-rating correction');
    if(!Number.isFinite(cap)||cap<=0||!Number.isFinite(tolerance)||tolerance<=0||!Number.isInteger(maxIterations)||maxIterations<1)throw Error('Invalid MIAA solver parameters');
    const by=seasonRecords(games),ids=[...by.keys()],index=new Map(ids.map((id,i)=>[id,i]));
    const links=ids.map(id=>by.get(id).map(r=>index.get(r.opponent)));
    const own=ids.map(id=>mean(by.get(id).map(r=>Math.max(-cap,Math.min(cap,r.margin)))));
    let ratings=ids.map(()=>0),next=ratings.slice(),done=!ids.length;
    for(let iter=0;iter<maxIterations&&!done;iter++){
      let delta=0;
      for(let i=0;i<ids.length;i++){
        const target=own[i]+sum(links[i],j=>ratings[j])/links[i].length;
        next[i]=(ratings[i]+target)/2;delta=Math.max(delta,Math.abs(next[i]-ratings[i]));
      }
      [ratings,next]=[next,ratings];done=delta<tolerance;
    }
    if(!done)throw Error('MIAA rating did not converge');
    return new Map(ids.map((id,i)=>[id,{own:own[i],opponent:sum(links[i],j=>ratings[j])/links[i].length,rating:ratings[i]}]));
  }
  function massachusettsField(ranked,records){
    if(new Set(ranked).size!==ranked.length)throw Error('Duplicate MIAA ranking');
    return ranked.filter(id=>{
      const r=records.get(id);if(!r)throw Error('Missing MIAA eligibility record');
      return r.eligible!==false&&r.wins>=3&&r.games>=7;
    }).slice(0,16);
  }
  // NJ power point residuals use the first seven counted games chronologically.
  // The caller supplies certified locked SI and per-opponent multiplier status.
  function newJerseyMetrics(games,lockedSI,multipliers=new Map()){
    const by=seasonRecords(games),out=new Map();
    for(const [uid,rows] of by){
      const pp=mean(rows.map(r=>{
        const wins=sum(by.get(r.opponent).slice(0,7),x=>x.w===1?1:0);
        return 6*r.w+Math.min(18,wins*(r.w===1?3:r.w===.5?1.5:1));
      }));
      const osi=mean(rows.map(r=>{
        const si=lockedSI.get(r.opponent);
        if(!Number.isFinite(si))throw Error('Missing certified locked NJ Strength Index');
        const tier=multipliers.get(r.opponent),loss=tier==="A"?.8:tier==="B"?.75:tier==="C"||tier==="D"?.7:.5;
        return si*(r.w===1?1:r.w===.5?.75:loss);
      }));
      out.set(uid,{pp,osi});
    }
    return out;
  }
  function newJerseyUpr(ppRank,osiRank){
    if(!Number.isInteger(ppRank)||ppRank<1||!Number.isInteger(osiRank)||osiRank<1)throw Error('Invalid NJ ranks');
    return (2*ppRank+3*osiRank)/5;
  }
  // Input is the certified UPR order after tie resolution, before H2H
  // promotion. The 17th team can displace the 16th; eligibility is explicit.
  function newJerseySections(ranked,records,beat){
    if(new Set(ranked).size!==ranked.length||typeof beat!=='function')throw Error('Invalid NJ supersection');
    const eligible=ranked.filter(id=>{const r=records.get(id);if(!r)throw Error('Missing NJ eligibility');return r.eligible!==false&&r.wins>=2;});
    for(let i=1;i<Math.min(17,eligible.length);i++){
      let j=i;while(j>0&&beat(eligible[j],eligible[j-1])){[eligible[j],eligible[j-1]]=[eligible[j-1],eligible[j]];j--;}
    }
    const field=eligible.slice(0,16);
    return {A:[1,4,5,8,9,12,13,16].map(i=>field[i-1]).filter(x=>x!=null),B:[2,3,6,7,10,11,14,15].map(i=>field[i-1]).filter(x=>x!=null)};
  }
  // Arizona 2026 cross-bracket transfer. Ranking must be the certified
  // eligible 6A ranking, not an invented replacement for MaxPreps.
  function arizonaOpenStart(ranked){
    if(ranked.length<20||new Set(ranked).size!==ranked.length)throw Error('Arizona requires twenty certified 6A ranks');
    return {openByes:ranked.slice(0,4),openFirst:[4,5,6,7].map(i=>[ranked[i],ranked[15-i]]),
      sixAFirst:[12,13,14,15].map(i=>[ranked[i],ranked[31-i]])};
  }
  function arizonaOpenAdvance(ranked,openResults,sixResults){
    const start=arizonaOpenStart(ranked);
    function split(matches,winners){
      if(!Array.isArray(winners)||winners.length!==matches.length)throw Error('Missing Arizona first-round winners');
      const losers=matches.map((p,i)=>{if(!p.includes(winners[i]))throw Error('Invalid Arizona result');return p.find(x=>x!==winners[i]);});
      return {winners,losers};
    }
    const op=split(start.openFirst,openResults),six=split(start.sixAFirst,sixResults);
    const sorted=ids=>ids.slice().sort((a,b)=>ranked.indexOf(a)-ranked.indexOf(b));
    return {open:sorted(start.openByes.concat(op.winners)),sixA:sorted(op.losers.concat(six.winners))};
  }
  // Mississippi's actual 2026 slot ordering, not statewide poll seeding.
  // The supplied Map contains official region standings in finish order.
  function mississippiSlots(classification,regions){
    const n=Number(String(classification).replace(/A$/i,''));
    if(!Number.isInteger(n)||n<1||n>7)throw Error('Unknown MHSAA classification');
    const small=n<=4,base=small?[[1,1],[3,4],[4,2],[2,3],[3,1],[1,4],[2,2],[4,3],[2,1],[4,4],[3,2],[1,3],[4,1],[2,4],[1,2],[3,3]]:
      [[1,1],[2,4],[2,2],[1,3],[2,1],[1,4],[1,2],[2,3]];
    const slots=base.concat(base.map(([r,s])=>[r+(small?4:2),s]));
    const seen=new Set();
    return slots.map(([region,seed])=>{
      const id=regions.get(region)?.[seed-1];
      if(id==null||seen.has(id))throw Error('Missing or duplicate certified MHSAA qualifier');
      seen.add(id);return {uid:id,region,seed};
    });
  }
  // Execute an explicit ordered slot tree. Null slots are actual byes.
  // This supports official cross-brackets without re-sorting the slots.
  function fixedSlots(slots){
    const n=slots.length;
    if(n<2||n>128||(n&(n-1)))throw Error('Slot tree must be a power of two');
    const filled=slots.filter(x=>x!=null),ids=filled.map(x=>x.uid??x);
    if(new Set(ids).size!==ids.length)throw Error('Duplicate playoff team');
    let current=slots.map(x=>x==null?null:{team:x.uid??x}),round=1,id=0;const games=[];
    while(current.length>1){
      const next=[];
      for(let i=0;i<current.length;i+=2){
        const a=current[i],b=current[i+1];
        if(!a||!b){next.push(a||b);continue;}
        games.push({id:++id,round,a,b});next.push({winner:id});
      }
      current=next;round++;
    }
    return {games,champion:current[0]};
  }
  // Nebraska documented nine-game bands. Require certified final opponent
  // record division (1-4); do not silently use nine-game thresholds for 8-man.
  function nebraskaWildcard(games,opponentBands,classLevel){
    const by=seasonRecords(games),out=new Map();
    for(const [uid,rows] of by){
      const seen=new Set(),points=[];
      for(const r of rows){
        if(seen.has(r.opponent))continue;seen.add(r.opponent);
        const band=opponentBands.get(r.opponent),mine=classLevel.get(uid),other=classLevel.get(r.opponent);
        if(!Number.isInteger(band)||band<1||band>4||!Number.isInteger(mine)||!Number.isInteger(other)||r.w===.5)throw Error('Missing certified NSAA inputs');
        const gap=Math.max(0,other-mine);
        points.push((r.w?50:36)-3*(band-1)+(gap?Math.min(4,gap+1):0));
      }
      out.set(uid,mean(points));
    }
    return out;
  }


  // KHSAA 2026 rounds three and four, using the locked regular-season RPI
  // ordering, not a recalculation after playoff results. Group is the
  // certified district half (1-4 or 5-8), including the 6A cross-brackets.
  // https://khsaa.org/football/2026/postseasoninstructions.pdf
  function kentuckyReseed(survivors,round,ranked){
    if(![3,4].includes(round)||survivors.length!==(round===3?8:4)||
       new Set(survivors.map(t=>t.uid)).size!==survivors.length||
       new Set(ranked).size!==ranked.length)throw Error('Invalid KHSAA survivors or certified RPI order');
    const order=new Map(ranked.map((id,i)=>[id,i]));
    if(survivors.some(t=>!order.has(t.uid)))throw Error('Missing certified KHSAA RPI rank');
    const groups=round===3?[survivors.filter(t=>t.half===1),survivors.filter(t=>t.half===2)]:[survivors.slice()];
    if(groups.some(g=>g.length!==4))throw Error('Missing certified KHSAA bracket half');
    return groups.flatMap(g=>{
      g.sort((a,b)=>order.get(a.uid)-order.get(b.uid));
      return [{home:g[0].uid,away:g[3].uid,neutral:false},{home:g[1].uid,away:g[2].uid,neutral:false}];
    });
  }
  // OHSAA hosts the first three rounds at the better regional seed.
  // Regional finals onward are neutral. Semifinal pairings are assigned
  // separately by the association and cannot be derived from these seeds.
  // https://www.ohsaa.org/news-media/articles/ohsaa-football-regional-semifinal-pairings
  function ohioHost(a,b,round){
    if(!Number.isInteger(round)||round<1||round>6||a.uid===b.uid)throw Error('Invalid OHSAA matchup');
    if(round>=4)return {host:null,neutral:true};
    if(!Number.isInteger(a.seed)||!Number.isInteger(b.seed)||a.seed<1||b.seed<1||a.seed>12||b.seed>12||a.seed===b.seed)
      throw Error('Missing distinct OHSAA regional seeds');
    return {host:a.seed<b.seed?a.uid:b.uid,neutral:false};
  }
  // NC uses all available RPI precision. If the mathematical values are
  // identical, do not silently use a team ID, margin or alphabetical order
  // as an official tiebreaker. The caller must provide an adjudication.
  function northCarolinaRank(teams,ratings,adjudicated=[]){
    if(new Set(teams).size!==teams.length||new Set(adjudicated).size!==adjudicated.length)
      throw Error('Duplicate NCHSAA team');
    const order=new Map(adjudicated.map((id,i)=>[id,i]));
    if(teams.some(id=>!Number.isFinite(ratings.get(id))))throw Error('Missing NCHSAA RPI');
    return teams.slice().sort((a,b)=>{
      const diff=ratings.get(b)-ratings.get(a);
      if(diff)return diff;
      if(!order.has(a)||!order.has(b))throw Error('Exact NCHSAA RPI tie requires adjudication');
      return order.get(a)-order.get(b);
    });
  }


  // NC 2026: use the official field limits and geographic halves. New
  // saves only, so existing playoff fixture IDs and weeks are not changed.
  function ncDynastyPlan(meta,tier){
    const cls=meta.classes[tier-1];
    if(meta.state!=='NC'||meta.playoffVersion!==1||cls?.association!=='NCHSAA')return null;
    const r=rule('NC','NCHSAA',cls.classification);
    if(!r||!Array.isArray(meta.playoffTeams))return null;
    const rows=meta.playoffTeams.filter(t=>t.tier===tier);
    if(rows.length!==cls.count||rows.some(t=>!Number.isFinite(t.longitude)||t.association!=='NCHSAA'))return null;
    const size=Math.min(cls.count,r.fields[0]*2);
    if(size<2)return null;
    const centerSide=meta.playoffDraw%2?'East':'West';
    const fields=[Math.floor(size/2)+(size%2&&centerSide==='West'?1:0),Math.floor(size/2)+(size%2&&centerSide==='East'?1:0)];
    return {fields,centerSide,size};
  }
  // Simulation draw for exact rating ties. Stable across save/load; the
  // year and save's seed vary the ordering.
  function tieDraw(ids,seed){
    const hash=id=>{let n=(Number(id)^Number(seed))>>>0;n=Math.imul(n^(n>>>16),0x21f0aaad);n=Math.imul(n^(n>>>15),0x735a2d97);return (n^(n>>>15))>>>0;};
    return ids.slice().sort((a,b)=>hash(a)-hash(b)||a-b);
  }
  // NCHSAA: use the actual record of in-state nonmembers for OWP and
  // assign their OOWP contribution .500. All games are simulated in-state.
  // https://www.nchsaa.org/contest-limitations-playoff-and-seeding-format/
  function ncDynastyRatings(games,members){
    const by=seasonRecords(games),wp=(id,exclude)=>mean((by.get(id)||[]).filter(r=>r.opponent!==exclude).map(r=>r.w));
    const ow=id=>mean((by.get(id)||[]).map(r=>members.has(r.opponent)?wp(r.opponent,id):wp(r.opponent)).filter(x=>x!==null));
    const out=new Map();
    for(const id of members){
      const w=wp(id),o=ow(id),oo=mean((by.get(id)||[]).map(r=>members.has(r.opponent)?ow(r.opponent):.5).filter(x=>x!==null));
      out.set(id,w===null||o===null||oo===null?null:.4*w+.4*o+.2*oo);
    }
    return out;
  }
  function ncDynastyField(meta,tier,games,year,ratings){
    const plan=ncDynastyPlan(meta,tier);
    if(!plan)throw Error('Missing NC playoff alignment');
    const members=new Set(meta.playoffTeams.filter(t=>t.association==='NCHSAA').map(t=>t.uid));
    const rows=meta.playoffTeams.filter(t=>t.tier===tier),ids=rows.map(t=>t.uid);
    const ranked=northCarolinaRank(ids,ratings||ncDynastyRatings(games,members),tieDraw(ids,(meta.scheduleSeed||meta.playoffDraw||0)^Math.imul(year,0x9e3779b1)));
    const byId=new Map(rows.map(t=>[t.uid,t]));
    const sides=northCarolinaField(ranked.map(uid=>byId.get(uid)),Math.ceil(plan.size/2),plan.centerSide);
    if(sides.West.length!==plan.fields[0]||sides.East.length!==plan.fields[1])throw Error('NC playoff field size changed');
    return sides.West.concat(sides.East);
  }


  // Mississippi 2025-27 football alignment; 2026 official bracket and host rules.
  // https://www.misshsaa.com/2024/11/19/2025-27-football-regions/
  // https://www.misshsaa.com/category/brackets/football-brackets/
  // https://www.misshsaa.com/2026/10/20/football-playoff-home-team-instructions-2/
  // The 2024-25 handbook §7.20 describes tie steps; the 2026-27 PDF
  // could not be retrieved. Verify any rule changes before public release.
  function msDynastyPlan(meta,tier){
    const cls=meta.classes[tier-1];
    if(meta.state!=='MS'||meta.msPlayoffVersion!==1||cls?.association!=='MHSAA')return null;
    const r=rule('MS','MHSAA',cls.classification);
    if(!r||!Array.isArray(meta.playoffTeams))return null;
    const groups=new Map();
    for(const t of meta.playoffTeams.filter(t=>t.tier===tier)){
      if(t.association!=='MHSAA'||!Number.isInteger(t.region)||t.region<1||t.region>r.regionCount)return null;
      if(!groups.has(t.region))groups.set(t.region,[]);
      groups.get(t.region).push(t.uid);
    }
    if(groups.size!==r.regionCount||[...groups.values()].some(g=>g.length<4)||[...groups.values()].flat().length!==cls.count)return null;
    const slots=mississippiSlots(cls.classification,new Map([...groups.keys()].map(n=>[n,[1,2,3,4].map(s=>4*(n-1)+s)])));
    return {size:r.fields[0],groups,slots,rounds:Math.log2(r.fields[0]),classification:cls.classification};
  }
  // Region record only. Multi-team ties use the mini-table, results against
  // higher placed teams, capped tied-game margin, margin against higher
  // placed teams, fewest points allowed, then a deterministic simulated draw.
  // Restart at head-to-head when a criterion separates a team.
  function msRegionStandings(ids,games,seed){
    const members=new Set(ids);
    if(members.size!==ids.length)throw Error('Duplicate region school');
    const by=seasonRecords(games.filter(g=>members.has(g.home)&&members.has(g.away)));
    const rows=id=>by.get(id)||[];
    const rate=(id,opps)=>mean(rows(id).filter(r=>opps.has(r.opponent)).map(r=>r.w))??0;
    const margin=(id,opps)=>sum(rows(id).filter(r=>opps.has(r.opponent)),r=>Math.max(-12,Math.min(12,r.margin)));
    const allowed=id=>sum(rows(id),r=>r.game.home===id?r.game.awayScore:r.game.homeScore);
    const draw=tieDraw(ids,seed),done=[];
    let remaining=ids.slice();
    while(remaining.length){
      const best=Math.max(...remaining.map(id=>rate(id,members)));
      let tied=remaining.filter(id=>rate(id,members)===best);
      while(tied.length>1){
        const set=new Set(tied);
        const criteria=[id=>rate(id,set),...done.map(opp=>id=>rate(id,new Set([opp]))),
          id=>margin(id,set),...done.map(opp=>id=>margin(id,new Set([opp]))),id=>-allowed(id)];
        let reduced=false;
        for(const metric of criteria){
          const high=Math.max(...tied.map(metric)),next=tied.filter(id=>metric(id)===high);
          if(next.length<tied.length){tied=next;reduced=true;break;}
        }
        if(!reduced){tied=[draw.find(id=>set.has(id))];break;}
      }
      const id=tied[0];done.push(id);remaining=remaining.filter(t=>t!==id);
    }
    return done;
  }
  function msDynastyField(meta,tier,games,year){
    const p=msDynastyPlan(meta,tier);
    if(!p)throw Error('Missing Mississippi region alignment');
    const seed=(meta.scheduleSeed||meta.playoffDraw||0)^Math.imul(year,0x9e3779b1);
    const ranked=new Map([...p.groups].map(([n,ids])=>[n,msRegionStandings(ids,games,seed^n)]));
    // Native pool index = four consecutive finishes per region.
    return Array.from({length:p.groups.size},(_,i)=>ranked.get(i+1).slice(0,4)).flat();
  }
  // Original region seed, not statewide rank, governs hosting. When the
  // equal-home-count clause is in effect, fewer previous home games hosts.
  // Final home designation is the northern finalist, not a campus venue.
  function msHost(a,b,round,total){
    if(![4,5].includes(total)||round<1||round>total||a.uid===b.uid)throw Error('Invalid MHSAA matchup');
    for(const t of [a,b])if(!Number.isInteger(t.seed)||t.seed<1||t.seed>4||!Number.isInteger(t.region)||t.region<1||t.region>(total===5?8:4)||!Number.isInteger(t.hosted)||t.hosted<0)throw Error('Missing MHSAA hosting data');
    if(round===total){
      const half=total===5?4:2;
      if((a.region<=half)===(b.region<=half))throw Error('Invalid MHSAA final halves');
      return a.region<=half?a.uid:b.uid;
    }
    if(a.region!==b.region&&round===total-2&&a.hosted!==b.hosted)return a.hosted<b.hosted?a.uid:b.uid;
    return a.seed!==b.seed?(a.seed<b.seed?a.uid:b.uid):(a.region>b.region?a.uid:b.uid);
  }


  // 2026 GHSA PSR: rank on full precision, head-to-head, WP, OWP, OOWP,
  // then a reproducible simulated coin toss. Only in-state simulated games
  // are available. Non-GHSA wins count .9 up to 20% of scheduled games;
  // beyond that they are no-contests for the member team's PSR.
  // https://www.ghsa.net/constitution-section-2026-2027-appendix-psr-post-season-ranking-formula
  function gaSimRatings(games,members){
    const by=seasonRecords(games),weighted=new Map();
    for(const [uid,rows] of by){
      let externalWins=0,limit=Math.floor(rows.length*.2);
      const counted=[];
      for(const row of rows){
        if(members.has(uid)&&!members.has(row.opponent)&&row.w===1){
          if(externalWins++>=limit)continue;
          counted.push({...row,w:.9});
        }else counted.push(row);
      }
      weighted.set(uid,counted);
    }
    const wp=(id,exclude)=>mean((weighted.get(id)||[]).filter(r=>r.opponent!==exclude).map(r=>r.w));
    const ow=id=>mean((weighted.get(id)||[]).map(r=>wp(r.opponent,id)).filter(x=>x!==null));
    const out=new Map();
    for(const id of members){
      const w=wp(id),o=ow(id);
      // The association specifies winning percentage only for nonmembers;
      // omit their second-order component rather than fabricate it.
      const oo=mean((weighted.get(id)||[]).filter(r=>members.has(r.opponent)).map(r=>ow(r.opponent)).filter(x=>x!==null));
      if(w!==null&&o!==null&&oo!==null)out.set(id,{wp:w,owp:o,oowp:oo,rating:.35*w+.35*o+.3*oo,games:(weighted.get(id)||[]).length});
    }
    return out;
  }
  // Resolve tied blocks collectively, avoiding a non-transitive comparator
  // in a circular head-to-head tie. Draw is a final simulation adjudication.
  function metricOrder(ids,metrics,draw){
    const out=[];
    function split(group,level){
      if(group.length<2){out.push(...group);return;}
      if(level===metrics.length){const order=new Map(draw.map((id,i)=>[id,i]));out.push(...group.slice().sort((a,b)=>order.get(a)-order.get(b)));return;}
      const buckets=new Map();
      for(const id of group){
        const v=metrics[level](id,group);
        if(!Number.isFinite(v))throw Error('Missing rating or tie metric for '+id);
        if(!buckets.has(v))buckets.set(v,[]);
        buckets.get(v).push(id);
      }
      for(const key of [...buckets.keys()].sort((a,b)=>b-a))split(buckets.get(key),level+1);
    }
    split(ids,0);return out;
  }
  function headToHead(by,id,group){
    const set=new Set(group),rows=(by.get(id)||[]).filter(r=>set.has(r.opponent));
    // Only compare complete mini-tables; otherwise move to next criterion.
    if(group.some(a=>!group.every(b=>a===b||(by.get(a)||[]).some(r=>r.opponent===b))))return 0;
    return mean(rows.map(r=>r.w))??0;
  }
  function gaRank(ids,ratings,games,seed){
    const by=seasonRecords(games);
    return metricOrder(ids,[id=>ratings.get(id).rating,(id,g)=>headToHead(by,id,g),
      id=>ratings.get(id).wp,id=>ratings.get(id).owp,id=>ratings.get(id).oowp],tieDraw(ids,seed));
  }
  function gaDynastyPlan(meta,tier){
    const cls=meta.classes[tier-1];
    if(meta.state!=='GA'||meta.gaPlayoffVersion!==1||cls?.association!=='GHSA'||!rule('GA','GHSA',cls.classification))return null;
    if(!Array.isArray(meta.playoffTeams)||cls.count<32)return null;
    const rows=meta.playoffTeams.filter(t=>t.tier===tier);
    if(rows.length!==cls.count||rows.some(t=>t.association!=='GHSA'))return null;
    return {size:32,fields:[32],rows};
  }
  function gaDynastyField(meta,tier,games,year,ratings){
    const p=gaDynastyPlan(meta,tier);
    if(!p)throw Error('Missing GHSA classification');
    const ids=p.rows.map(t=>t.uid),members=new Set(meta.playoffTeams.filter(t=>t.association==='GHSA').map(t=>t.uid));
    ratings=ratings||gaSimRatings(games,members);
    const by=seasonRecords(games),seed=(meta.scheduleSeed||meta.playoffDraw||0)^Math.imul(year,0x9e3779b1);
    // Native schedule may give nine or ten games. Minimum is scheduled
    // contests, not the number remaining after external-win exclusions.
    const eligible=ids.filter(id=>(by.get(id)||[]).length>=9&&ratings.has(id));
    if(eligible.length<32)throw Error('GHSA field needs a variable-size bracket');
    const rank=gaRank(eligible,ratings,games,seed),groups=new Map(),champs=[];
    for(const t of p.rows)if(t.region!=null){
      if(!groups.has(t.region))groups.set(t.region,[]);
      groups.get(t.region).push(t.uid);
    }
    for(const group of groups.values()){
      const set=new Set(group),candidates=group.filter(id=>eligible.includes(id));
      if(!candidates.length)continue;
      // Region tie procedures vary; resolve region record then direct
      // results, then PSR for the simulation (not a certified local rule).
      const order=metricOrder(candidates,[id=>mean((by.get(id)||[]).filter(r=>set.has(r.opponent)).map(r=>r.w))??0,
        (id,g)=>headToHead(by,id,g),id=>ratings.get(id).rating],tieDraw(candidates,seed));
      champs.push(order[0]);
    }
    return georgiaField(rank,champs,32);
  }
  // Ohio third-level points: wins of a defeated opponent's defeated
  // opponents. Missing member valuations require the published external
  // tie procedure instead of treating unknown schools as Division VII.
  // https://ohsaaweb.blob.core.windows.net/files/Sports/Football/FootballTournamentRegs.pdf
  function ohioThirdLevel(games,divisions){
    const by=seasonRecords(games),value=id=>{const d=divisions.get(id);if(!Number.isInteger(d)||d<1||d>7)throw Error('Missing Ohio division');return 7-.5*d;};
    const first=id=>sum(by.get(id)||[],r=>r.w*value(r.opponent));
    const second=id=>sum((by.get(id)||[]).filter(r=>r.w>0),r=>r.w*first(r.opponent));
    return new Map([...by.keys()].map(id=>[id,sum((by.get(id)||[]).filter(r=>r.w===1),r=>second(r.opponent))]));
  }
  function ohioRegionalField(ids,games,divisions,seed){
    const by=seasonRecords(games),rating=ohioHarbin(games,divisions),third=ohioThirdLevel(games,divisions);
    const eligible=ids.filter(id=>(by.get(id)||[]).length>=8);
    return metricOrder(eligible,[id=>rating.get(id).rating,id=>third.get(id)],tieDraw(eligible,seed)).slice(0,12);
  }
  // Iowa 2026: district top four in A/1A/2A; top two and four RPI
  // at-large in 3A/4A; 5A uses RPI only. District order is certified by
  // caller; do not replace committee pod assignment with statewide seeds.
  // https://www.iahsaa.org/football-2026-rankings-standings/
  function iowaQualifiers(classification,ids,districts,ratings){
    const c=String(classification).toUpperCase(),small=['A','1A','2A'].includes(c),large=['3A','4A'].includes(c);
    if(!small&&!large&&c!=='5A')throw Error('Unsupported Iowa classification');
    if(new Set(ids).size!==ids.length)throw Error('Duplicate Iowa schools');
    const size=small?32:16,auto=[];
    if(small||large){
      if(districts.size!==(small?8:6))throw Error('Missing Iowa district alignment');
      const all=[...districts.values()].flat();
      if(all.length!==ids.length||new Set(all).size!==ids.length||all.some(id=>!ids.includes(id)))throw Error('Invalid Iowa district alignment');
      for(const rows of districts.values()){
        if(rows.length<(small?4:2))throw Error('Missing district qualifiers');
        auto.push(...rows.slice(0,small?4:2));
      }
    }
    if(small)return auto;
    if(ids.some(id=>!Number.isFinite(ratings.get(id)?.rating)))throw Error('Missing Iowa RPI');
    const ranked=ids.slice().sort((a,b)=>ratings.get(b).rating-ratings.get(a).rating);
    return selectField(ranked,auto,size);
  }
  // Massachusetts 2026: head-to-head, opponent rating, league champion,
  // then simulated coin flip; 3 wins and at least 7 games are mandatory.
  // https://www.miaa.net/sites/default/files/2026-06/football-format-2026.pdf
  function massachusettsQualifiers(ids,games,leagueChampions,seed){
    const by=seasonRecords(games),rating=massachusettsPower(games);
    const eligible=ids.filter(id=>(by.get(id)||[]).length>=7&&sum(by.get(id)||[],r=>r.w===1?1:0)>=3);
    return metricOrder(eligible,[id=>rating.get(id).rating,(id,g)=>headToHead(by,id,g),
      id=>rating.get(id).opponent,id=>leagueChampions.has(id)?1:0],tieDraw(eligible,seed)).slice(0,16);
  }
  function massachusettsHost(a,b,round){
    if(!Number.isInteger(round)||round<1||round>4||a.seed===b.seed||a.uid===b.uid)throw Error('Invalid MIAA matchup');
    return {host:a.seed<b.seed?a.uid:b.uid,neutral:round>=3};
  }



  // Version 3 expands the FORMAT ONLY adapter. The native poll remains the
  // single ranking source. Keep the v2 tree for existing saved seasons.
  // Observed 2026 fields (not a promise of future realignment):
  // SD: https://sdhsaa.com/activity/football/
  // CO: https://www.si.com/high-school/colorado/colorado-high-school-football-playoff-brackets-2026-first-round-matchups-scores-and-state-championship-schedule-01m6mg9pebm2
  // WA: https://www.west42sports.com/2026/11/09/hs-football-wiaa-2026-brackets-all-classifications/
  // ID: https://idhsaa.org/football
  // MT: https://www.kltz.com/sports/montana-football-playoff-results-and-pairings-1
  // NM: https://www.nmact.org/sports/football/
  // RI: https://rihssports.com/POSTSEASON/RESULTS/CURRENT/BOYS/FOOTBALL.htm
  // UT: https://www.deseret.com/sports/2026/10/17/high-school-football-6a-5a-4a-3a-2a-1a-state-tournament-scores/
  const FORMAT3={
    SD:{'11AAA':[8],'11AA':[8],'11A':[8],'11B':[16],'9AA':[16],'9A':[16],'9B':[16]},
    CO:{'5A':[24],'4A':[24],'3A':[24],'2A':[24],'1A':[16],'8-MAN':[16],'6-MAN':[16]},
    WA:{'4A':[16],'3A':[16],'2A':[16],'1A':[12],'2B':[12],'1B':[16]},
    ID:{'1A':[12],'2A':[12],'3A':[12],'4A':[12],'5A':[12],'6A':[12]},
    MT:{'AA':[12],'A':[12],'B':[16],'8-PLAYER':[16],'C 6-PLAYER':[16]},
    NM:{'2A':[12],'3A':[12],'4A':[12],'5A':[12],'6A':[12]},
    RI:{'DIVISION I':[6],'DIVISION II':[6],'DIVISION III':[6],'DIVISION IV':[6]},
    UT:{'6A':[16],'5A':[16],'4A':[16],'3A':[13],'2A':[9],'1A':[9],'8-PLAYER':[11]},
    // Regional layers: fixed-size simulation where the database does not
    // carry the official committee or district allocations.
    NV:{'1A':[4,4],'2A':[4,4],'3A':[6,4],'4A':[4,4],'5A':[4,4]},
    VA:{'CLASS 1':[8,8,8,8],'CLASS 2':[8,8,8,8],'CLASS 3':[8,8,8,8],
        'CLASS 4':[8,8,8,8],'CLASS 5':[8,8,8,8],'CLASS 6':[8,8,8,8]},
    PA:{'1A':[8,8],'2A':[8,8],'3A':[8,8],'4A':[8,8],'5A':[8,8],'6A':[8,8]},
    NY:{'AA':[8],'A':[8],'B':[8],'C':[8],'D':[8],'8-MAN':[8]}
  };
  const FORMAT3_ASSOC={TX:'UIL',IN:'IHSAA',SD:'SDHSAA',CO:'CHSAA',WA:'WIAA',CA:'CIF',ID:'IHSAA',
    MO:'MSHSAA',MT:'MHSA',NV:'NIAA',NM:'NMAA',NY:'NYSPHSAA',PA:'PIAA',RI:'RIIL',UT:'UHSAA',VA:'VHSL'};
  function format3Rule(meta,tier){
    if(meta.playoffFormatVersion!==3)return null;
    const cls=meta.classes[tier-1],state=meta.state;if(!cls||!FORMAT3_ASSOC[state])return null;
    // TX CSV uses district names without UIL prefix. Infer only for the
    // known UIL classes, never for a private league.
    if(cls.association!==FORMAT3_ASSOC[state]&&!(state==='TX'&&!cls.association))return null;
    let code=String(cls.classification||cls.name).trim().toUpperCase();
    if(state==='TX')code=code.replace(/^([1-5]A)[ -]+D(?:IVISION\s*)?(I{1,2}|[12])$/,(_,c,d)=>c+' DIVISION '+(['I','1'].includes(d)?'I':'II'));
    const r=rule(state,FORMAT3_ASSOC[state],code);
    if(state==='TX'&&r?.qualifier==='district-finish')return {...r,code,fields:[16*r.districtBids],mode:'district-cross',approximate:false};
    if(state==='IN'&&r)return {...r,code,fields:[1],mode:'all-groups',groupCount:8,groupStart:1+(6-Number(code[0]))*8,approximate:true};
    if(state==='MO'&&r)return {...r,code,fields:[1],mode:'all-groups',groupCount:8,groupStart:1,approximate:true};
    // CIF CSV classes are sections. Support section tournaments, not an
    // invented statewide tournament or fictional state bowl division.
    if(state==='CA'&&/SECTION$/.test(code))return {code,fields:[/OAKLAND|SAN FRANCISCO/.test(code)?4:16],mode:'section-only',approximate:true};
    const fields=FORMAT3[state]?.[code];
    if(!fields)return null;
    return {...r,code,fields:fields.slice(),mode:state==='NY'?'section-bids':state==='PA'?'district-bids':state==='NV'?'north-south':null,
      approximate:['NV','VA','PA','NY'].includes(state)};
  }
  // Build one seeded tournament per group, then advance group champions.
  // Explicitly pad group rounds to the longest group so region finals occur
  // together, even with different sized groups. No placeholder games.
  function groupBracket(fields){
    if(!fields.length||fields.length>32||fields.some(n=>!Number.isInteger(n)||n<1||n>128))throw Error('Invalid grouped bracket');
    const games=[];let id=0,depth=Math.max(...fields.map(n=>Math.ceil(Math.log2(n))));
    let roots=fields.map((n,side)=>{
      const t=bracket([n]),map=new Map(t.games.map(g=>[g.id,++id])),shift=depth-Math.ceil(Math.log2(n));
      const src=x=>x.winner?{winner:map.get(x.winner)}:{side,seed:x.seed};
      for(const g of t.games)games.push({id:map.get(g.id),round:g.round+shift,side,a:src(g.a),b:src(g.b)});
      return src(t.champion);
    });
    // Preserve numbered group order, including the natural pairings
    // 1 vs 2, 3 vs 4 in sectionals/districts.
    let round=depth+1;
    while(roots.length>1){const next=[];for(let i=0;i<roots.length;i+=2){
      if(!roots[i+1])next.push(roots[i]);else{games.push({id:++id,round,side:-1,a:roots[i],b:roots[i+1]});next.push({winner:id});}
    }roots=next;round++;}
    return {games,champion:roots[0]};
  }
  function formatTree(fields){return fields.length>4?groupBracket(fields):bracket(fields);}
  function format3Plan(meta,tier,r,rows){
    const cls=meta.classes[tier-1];
    if(r.mode==='district-cross'){
      const groups=new Map();
      for(const t of rows){if(!Number.isInteger(t.district)||t.district<1||t.district>16)return null;
        if(!groups.has(t.district))groups.set(t.district,[]);groups.get(t.district).push(t);}
      if(groups.size!==16||[...groups.values()].some(g=>g.length<r.districtBids))return null;
      const ordered=Array.from({length:16},(_,i)=>groups.get(i+1)),slots=[],n=r.districtBids;
      const idx=(d,s)=>n*(d-1)+s;
      for(let d=1;d<=16;d+=2){
        slots.push(idx(d,1),idx(d+1,n));
        if(n===4)slots.push(idx(d+1,2),idx(d,3));
        slots.push(idx(d+1,1),idx(d,n));
        if(n===4)slots.push(idx(d,2),idx(d+1,3));
      }
      return {kind:'fixed',size:16*n,slots,rounds:Math.log2(16*n),groups:ordered,rows,rule:r,districtCross:true};
    }
    if(r.mode==='all-groups'){
      const n=r.groupCount,groups=Array.from({length:n},()=>[]),unknown=[];
      for(const t of rows){const key=meta.state==='IN'?t.section:t.district,i=Number(key)-r.groupStart;
        if(key&&i>=0&&i<n)groups[i].push(t);else unknown.push(t);}
      // Keep exact numbered memberships; allocate missing records to the
      // nearest populated group's geographic center, or smallest group.
      for(const t of unknown){
        let best=-1,score=Infinity;
        for(let i=0;i<n;i++){
          const g=groups[i],points=g.filter(p=>Number.isFinite(p.latitude)&&Number.isFinite(p.longitude));
          const max=Math.ceil(rows.length/n)+1;
          if(g.length>=max&&groups.some(x=>x.length<max))continue;
          let d=g.length;
          if(points.length&&Number.isFinite(t.latitude)&&Number.isFinite(t.longitude)){
            const lat=mean(points.map(p=>p.latitude)),lon=mean(points.map(p=>p.longitude));
            d=(lat-t.latitude)**2+(lon-t.longitude)**2+.001*g.length;
          }else if(g.length===0)d=-1;
          if(d<score){score=d;best=i;}
        }
        groups[best<0?0:best].push(t);
      }
      const occupied=groups.filter(g=>g.length);
      const fields=occupied.map(g=>g.length);
      const tree=groupBracket(fields);
      return {kind:'seeded',size:rows.length,fields,groups:occupied,rows,rule:r,rounds:Math.max(...tree.games.map(g=>g.round)),grouped:true};
    }
    if(r.mode==='north-south'){
      const north=rows.filter(t=>/^North(?:ern)?\b/i.test(t.group||'')),south=rows.filter(t=>/^South(?:ern)?\b/i.test(t.group||''));
      if(north.length&&south.length){
        const groups=[north,south],fields=r.fields.map((n,i)=>Math.min(n,groups[i].length));
        const tree=bracket(fields);
        return {kind:'seeded',size:fields.reduce((a,b)=>a+b,0),fields,groups,rows,rule:r,rounds:Math.max(...tree.games.map(g=>g.round))};
      }
    }
    return null;
  }


  // Two simultaneous UIL 6A brackets: top four district finishers split
  // into two divisions. The CSV lacks enrollment, so use the existing
  // statewide ranking as the simulation proxy for division assignment.
  // In each division, district winner plays the neighboring runner-up.
  function texasDualPlan(meta,tier){
    const cls=meta.classes[tier-1];
    if(meta.extraChampionships!==1||meta.state!=='TX'||String(cls?.classification).toUpperCase()!=='6A'||(cls.association&&cls.association!=='UIL'))return null;
    const rows=meta.playoffTeams?.filter(t=>t.tier===tier)||[];
    const groups=Array.from({length:32},()=>[]);
    if(rows.length!==cls.count||new Set(rows.map(t=>t.uid)).size!==rows.length)return null;
    for(const t of rows){if(!Number.isInteger(t.district)||t.district<1||t.district>32)return null;groups[t.district-1].push(t.uid);}
    if(groups.some(g=>g.length<4))return null;
    const slots=[];
    for(let d=0;d<32;d+=2)slots.push(2*d+1,2*(d+1)+2,2*(d+1)+1,2*d+2);
    return {tier,groups,rows,slots,rounds:6,size:64};
  }
  function texasDualFields(plan,ranked,records){
    const allowed=new Set(plan.rows.map(t=>t.uid)),rank=ranked.filter(id=>allowed.has(id));
    if(rank.length!==allowed.size||new Set(rank).size!==rank.length)throw Error('Incomplete Texas 6A rankings');
    const index=new Map(rank.map((id,i)=>[id,i])),fields=[[],[]];
    for(const group of plan.groups){
      const finish=group.slice().sort((a,b)=>(records.get(b)||0)-(records.get(a)||0)||index.get(a)-index.get(b)).slice(0,4);
      const byRank=finish.slice().sort((a,b)=>index.get(a)-index.get(b)),divisionI=new Set(byRank.slice(0,2));
      fields[0].push(...finish.filter(id=>divisionI.has(id)));
      fields[1].push(...finish.filter(id=>!divisionI.has(id)));
    }
    return fields;
  }
  // CIF 2026 eleven-player postseason. The school database identifies sections,
  // not their actual annual competitive divisions or eight-player eligibility.
  // Preserve native rankings and use disjoint rank bands as division proxies.
  // CCS Division VI is section-only in 2026; its champion does not advance.
  // Sources: https://www.maxpreps.com/ca/football/playoffs/
  // https://www.maxpreps.com/news/zJtJquLIbkafjzKYGAmWEw/california-high-school-football-cif-regional-bowl-pairing-announced.htm
  // https://www.partletonsports.com/2026-football-playoffs-initial/
  const CIF_SECTIONS={
    'CENTRAL COAST SECTION':{side:'north',names:['Open/Division I','Division II','Division III','Division IV','Division V','Division VI'],sizes:[8,8,8,8,8,4],localOnly:[5]},
    'CENTRAL SECTION':{side:'flex',names:['Division I-AA','Division I-A','Division II','Division III','Division IV','Division V','Division VI'],sizes:[4,8,16,16,16,16,16]},
    'LOS ANGELES CITY SECTION':{side:'south',names:['Open Division','Division I','Division II','Division III'],sizes:[8,16,16,16]},
    'NORTH COAST SECTION':{side:'north',names:['Open Division','Division I','Division 2','Division 3','Division 4','Division 5','Division 6','Division 7'],sizes:[4,4,8,8,8,8,8,8]},
    'NORTHERN SECTION':{side:'north',names:['Division II','Division III','Division IV','Division V'],sizes:[8,8,8,8]},
    'OAKLAND SECTION':{side:'north',names:['Silver Bowl'],sizes:[4]},
    'SAC-JOAQUIN SECTION':{side:'north',names:Array.from({length:7},(_,i)=>'Division '+(i+1)),sizes:Array(7).fill(8)},
    'SAN DIEGO SECTION':{side:'south',names:['Open Division','Division I','Division II','Division III','Division IV','Division V','Division V-AA'],sizes:[4,8,12,12,12,16,8]},
    'SAN FRANCISCO SECTION':{side:'north',names:['AAA'],sizes:[4]},
    'SOUTHERN SECTION':{side:'south',names:Array.from({length:14},(_,i)=>'Division '+(i+1)),sizes:[8,...Array(13).fill(16)]}
  };
  function californiaPlan(meta){
    if(meta.state!=='CA'||meta.californiaPlayoffVersion!==2||!Array.isArray(meta.playoffTeams))return null;
    const sections=[],seen=new Set();
    meta.classes.forEach((cls,i)=>{
      const key=String(cls.classification||cls.name).trim().toUpperCase(),cfg=CIF_SECTIONS[key];
      if(!cfg||cls.association!=='CIF'||seen.has(key))return;
      const tier=i+1,rows=meta.playoffTeams.filter(t=>t.tier===tier),need=cfg.sizes.reduce((a,b)=>a+b,0);
      if(rows.length!==cls.count||new Set(rows.map(t=>t.uid)).size!==rows.length||rows.length<need)return;
      seen.add(key);let offset=0;
      cfg.names.forEach((name,j)=>{
        const size=cfg.sizes[j],uid=40000+tier*100+j;
        sections.push({uid,tier,key,name:cls.name+' '+name+' Championship',side:cfg.side,eligible:!cfg.localOnly?.includes(j),
          offset,size,kind:key==='NORTH COAST SECTION'&&j===0?'ncs-open':key==='NORTH COAST SECTION'&&j===1?'ncs-d1':'standard'});
        offset+=size;
      });
    });
    if(seen.size!==10||sections.filter(s=>s.eligible).length!==58)return null;
    const bowls=[{uid:50001,name:'CIF Open Division State Bowl',open:true,index:0}];
    for(let i=1;i<=7;i++)for(const suffix of ['AA','A'])bowls.push({uid:50001+bowls.length,name:'CIF Division '+i+'-'+suffix+' State Bowl',open:false,index:bowls.length});
    return {sections,bowls};
  }
  function californiaSectionField(plan,cid,ranked){
    const s=plan.sections.find(x=>x.uid===cid);
    if(!s)return null;
    const field=ranked.slice(s.offset,s.offset+s.size);
    if(field.length!==s.size||new Set(field).size!==field.length)throw Error('Incomplete CIF section ranking');
    return field;
  }
  // State commissioners match champions by competitive strength and region.
  // Native rank score is the simulation proxy; the Central Section is split
  // geographically to make the real 29 North / 29 South berth counts.
  function californiaStateFields(plan,champions){
    const eligible=plan.sections.filter(s=>s.eligible);
    if(champions.length!==eligible.length||new Set(champions.map(c=>c.uid)).size!==eligible.length)return null;
    const byCid=new Map(champions.map(c=>[c.cid,c]));
    if(!eligible.every(s=>byCid.has(s.uid)))return null;
    const north=[],south=[],flex=[];
    for(const s of eligible){
      const c=byCid.get(s.uid);
      (s.side==='north'?north:s.side==='south'?south:flex).push(c);
    }
    flex.sort((a,b)=>(Number.isFinite(b.latitude)?b.latitude:-Infinity)-(Number.isFinite(a.latitude)?a.latitude:-Infinity)||a.uid-b.uid);
    const n=29-north.length;
    if(n<0||n>flex.length||south.length+flex.length-n!==29)return null;
    north.push(...flex.slice(0,n));south.push(...flex.slice(n));
    const order=(a,b)=>b.score-a.score||a.rank-b.rank||a.uid-b.uid;
    north.sort(order);south.sort(order);
    const fields={};
    fields[plan.bowls[0].uid]=[north[0].uid,south[0].uid];
    for(let i=1;i<plan.bowls.length;i++){
      const k=i*2-1;
      fields[plan.bowls[i].uid]=[north[k].uid,north[k+1].uid,south[k].uid,south[k+1].uid];
    }
    return fields;
  }
  // CIF section divisions are not in the CSV. One champion per section
  // enters a simulated state bowl tier (larger or smaller section).
  // The two North/South brackets preserve regional separation before
  // the state final; every section champion advances exactly once.
  function californiaBowls(meta){
    if(meta.state!=='CA'||meta.extraChampionships!==1)return [];
    const names=new Map(meta.classes.map((c,i)=>[String(c.classification||c.name).toUpperCase(),c.association==='CIF'&&c.count>=2?i+1:null]));
    const groups=[
      {name:'CIF Open Division State Bowl',uid:31001,north:['CENTRAL COAST SECTION','NORTH COAST SECTION','SAC-JOAQUIN SECTION'],south:['CENTRAL SECTION','SAN DIEGO SECTION','SOUTHERN SECTION']},
      {name:'CIF Division II State Bowl',uid:31002,north:['NORTHERN SECTION','OAKLAND SECTION','SAN FRANCISCO SECTION'],south:['LOS ANGELES CITY SECTION']}
    ];
    return groups.map(g=>({...g,north:g.north.map(n=>names.get(n)).filter(Boolean),south:g.south.map(n=>names.get(n)).filter(Boolean)}))
      .filter(g=>g.north.length&&g.south.length);
  }
  // Format-only Dynasty: published bracket shape, original game rankings.
  // Versioned so existing seasons keep the same fixture IDs and qualifiers.
  function formatRule(meta,tier){
    const cls=meta.classes[tier-1];if(!cls)return null;
    const expanded=format3Rule(meta,tier);if(expanded)return expanded;
    const assoc=cls.association||(meta.state==='SC'?'SCHSL':'');
    const code=String(cls.classification||cls.name).trim().toUpperCase();
    if(meta.state==='AZ'&&['OPEN','6A'].includes(code))return null; // shared qualifiers
    if(meta.alignmentYear===2026&&meta.state==='TN'&&assoc==='TSSAA'){
      if(/^DI-[1-6]A$/.test(code))return {...rule('TN',assoc,'DIVISION I CLASS '+code.slice(3)),code};
      const size={'DII-A':13,'DII-AA':16,'DII-AAA':12}[code];
      if(size)return {code,fields:[size],qualifier:'region-finish-cross-bracket'};
    }
    const r=rule(meta.state,assoc,code);if(!r)return null;
    if(meta.alignmentYear===2026&&meta.state==='VT'&&assoc==='VPA'&&/^DIVISION I{1,3}$/.test(code))
      return {...r,fields:[8],code,bracketSource:'https://vtscores.com/sports/football?season=fall-2026'};
    const fields=r.fields||(['DE','HI','NH','WV','VT'].includes(meta.state)&&r.observedField>=2?[r.observedField]:null);
    return fields?{...r,fields:fields.slice(),code}:null;
  }
  // AHSAA sports book, pp. 115-119. Index seeds within each region
  // before applying the published crossovers. 6A seeds 1 and 2 get byes.
  function alabamaPlan(rows,r){
    const bids=r.code==='AA'?8:r.code==='6A'?6:4;
    const groups=Array.from({length:r.fields[0]/bids},(_,i)=>rows.filter(t=>t.region===i+1));
    if(groups.some(g=>g.length<bids))return null;
    const slots=[];
    function half(offset,seeds){
      for(const seed of seeds)slots.push(seed===null?null:offset+seed);
    }
    if(r.code==='AA'){
      for(const offset of [0,8])half(offset,[1,8,4,5,3,6,2,7]);
    }else if(r.code==='A'){
      for(const offset of [0,8])half(offset,[1,8,6,3,5,4,2,7]);
    }else if(r.code==='6A'){
      half(0,[19,null,16,23,3,12,8,null,13,null,22,17,9,6,2,null]);
      half(0,[7,null,4,11,15,24,20,null,1,null,10,5,21,18,14,null]);
    }else{
      for(const offset of [0,16])half(offset,[13,4,6,11,1,16,10,7,9,8,2,15,5,12,14,3]);
    }
    return {kind:'fixed',size:r.fields[0],rounds:Math.log2(slots.length),slots,groups,rows,rule:r,regionBids:bids};
  }
  // TSSAA 2026 playoff program. Seeds count through each region in order,
  // including the unequal numbers of qualifiers from East, Middle and West.
  function tennesseePlan(rows,r){
    let groups,bids,slots;
    if(r.code.startsWith('DI-')){
      groups=Array.from({length:8},(_,i)=>rows.filter(t=>t.region===i+1));
      bids=groups.map(()=>4);
      const half=[1,8,10,15,5,4,14,11,9,16,2,7,13,12,6,3];
      slots=half.concat(half.map(n=>n+16));
    }else{
      const regions=r.code==='DII-AAA'?['East','West']:['East','Middle','West'];
      groups=regions.map(name=>rows.filter(t=>t.group===name+' Region'));
      if(r.code==='DII-AAA'){
        bids=[6,6];slots=[5,10,1,null,12,3,8,null,6,9,2,null,11,4,7,null];
      }else if(r.code==='DII-AA'){
        bids=[6,6,4];slots=[13,11,9,4,1,12,14,10,7,6,15,3,8,5,2,16];
      }else{
        bids=[4,5,4];slots=[5,null,11,4,1,null,12,8,10,null,3,7,2,13,6,9];
      }
    }
    if(groups.some((g,i)=>g.length<bids[i]))return null;
    return {kind:'fixed',size:r.fields[0],rounds:Math.log2(slots.length),slots,groups,rows,rule:r,regionBids:bids};
  }
  function formatPlan(meta,tier){
    if(![2,3].includes(meta.playoffFormatVersion))return null;
    const cls=meta.classes[tier-1],r=formatRule(meta,tier);
    if(!r||!Array.isArray(meta.playoffTeams)||cls.count<2)return null;
    let rows=meta.playoffTeams.filter(t=>t.tier===tier);
    if(rows.length!==cls.count||new Set(rows.map(t=>t.uid)).size!==cls.count)return null;
    if(meta.alignmentYear===2026){
      // Preserve the brackets and pool indices of existing saves.
      if(meta.state==='AL'&&cls.association==='AHSAA')return alabamaPlan(rows,r);
      if(meta.state==='TN'&&cls.association==='TSSAA')return tennesseePlan(rows,r);
      if(meta.state==='IN'&&cls.association==='IHSAA')rows=rows.filter(t=>!t.ineligible);
      if(meta.state==='MO'&&cls.association==='MSHSAA')rows=rows.filter(t=>t.district);
      if(meta.state==='GA'&&cls.association==='GHSA')rows=rows.filter(t=>!/^Non-Region/i.test(t.group));
      if(rows.length<2)return null;
    }
    if(meta.playoffFormatVersion===3){
      const p=format3Plan(meta,tier,r,rows);if(p)return p;
      if(['district-cross','all-groups'].includes(r.mode))return null;
    }
    const ms=msDynastyPlan(meta,tier);
    if(ms)return {kind:'fixed',size:ms.size,slots:ms.slots,rounds:ms.rounds,ms,rows,rule:r};
    const fields=r.fields.slice();let groups=null;
    // SCHSL 2026: regions 1-3 upper, 4-6 lower; 4A region 4 straddles.
    // https://www.aol.com/articles/where-sc-high-school-football-144843000.html
    if(meta.state==='SC'&&cls.association!=='SCISA'&&['5A','4A','3A','2A'].includes(r.code)){
      const north=new Set(['lancaster','westwood','richland northeast']);
      const south=new Set(['lugoff elgin','dreher','ac flora','a c flora']);
      const side=t=>{
        if(!t.region)return -1;
        if(r.code==='4A'&&t.region===4){
          const n=String(t.name||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
          return north.has(n)?0:south.has(n)?1:-1;
        }
        return t.region<=3?0:1;
      };
      if(rows.every(t=>side(t)>=0))groups=[rows.filter(t=>side(t)===0),rows.filter(t=>side(t)===1)];
    }
    if(!groups&&fields.length===4&&['OH','MD','FL'].includes(meta.state)&&rows.every(t=>Number.isInteger(t.region))){
      const nums=[...new Set(rows.map(t=>t.region))].sort((a,b)=>a-b);
      if(nums.length===4)groups=nums.map(n=>rows.filter(t=>t.region===n));
    }
    if(groups){
      for(let i=0;i<fields.length;i++)fields[i]=Math.min(fields[i],groups[i].length);
      if(fields.some(n=>n<1))return null;
    }else{
      while(fields.reduce((a,b)=>a+b,0)>rows.length){const i=fields.indexOf(Math.max(...fields));fields[i]--;}
      if(fields.some(n=>n<1))return null;
    }
    const tree=bracket(fields);
    return {kind:'seeded',size:fields.reduce((a,b)=>a+b,0),fields,groups,rows,rule:r,rounds:Math.max(...tree.games.map(g=>g.round))};
  }
  function formatFinalWeek(meta){
    if(californiaPlan(meta))return 16;
    if(![2,3].includes(meta.playoffFormatVersion))return null;
    let rounds=4;
    meta.classes.forEach((_,i)=>{const p=formatPlan(meta,i+1);if(p)rounds=Math.max(rounds,p.rounds);});
    if(meta.extraChampionships===1){
      if(meta.classes.some((_,i)=>texasDualPlan(meta,i+1)))rounds=Math.max(rounds,6);
      for(const b of californiaBowls(meta))rounds=Math.max(rounds,4+Math.ceil(Math.log2(Math.max(b.north.length,b.south.length)))+1);
    }
    return 10+rounds;
  }
  function formatField(meta,tier,ranked,conferenceRecords){
    const p=formatPlan(meta,tier);if(!p)throw Error('No format plan');
    const allowed=new Set(p.rows.map(t=>t.uid)),rank=ranked.filter(id=>allowed.has(id));
    if(rank.length!==allowed.size||new Set(rank).size!==rank.length)throw Error('Incomplete native classification ranking');
    const index=new Map(rank.map((id,i)=>[id,i])),order=ids=>ids.slice().sort((a,b)=>index.get(a)-index.get(b));
    const standings=ids=>ids.slice().sort((a,b)=>(conferenceRecords.get(b)||0)-(conferenceRecords.get(a)||0)||index.get(a)-index.get(b));
    if(meta.alignmentYear===2026&&meta.state==='AK'&&meta.classes[tier-1].association==='ASAA')
      return standings(rank).slice(0,p.size);
    if(p.regionBids)return p.groups.flatMap((g,i)=>standings(g.map(t=>t.uid)).slice(0,
      Array.isArray(p.regionBids)?p.regionBids[i]:p.regionBids));
    if(p.districtCross)return p.groups.flatMap(g=>standings(g.map(t=>t.uid)).slice(0,p.rule.districtBids));
    if(p.ms)return Array.from({length:p.ms.groups.size},(_,i)=>standings(p.ms.groups.get(i+1)).slice(0,4)).flat();
    const regionGroups=new Map();
    for(const t of p.rows)if(t.region||t.district){
      const key=t.region||t.district;if(!regionGroups.has(key))regionGroups.set(key,[]);regionGroups.get(key).push(t.uid);
    }
    const auto=[];
    if(p.rule.mode==='section-bids'||p.rule.mode==='district-bids'){
      const by=new Map();for(const t of p.rows){const key=p.rule.mode==='section-bids'?t.section:t.district;if(key){if(!by.has(key))by.set(key,[]);by.get(key).push(t.uid);}}
      for(const g of by.values())auto.push(order(g)[0]);
    }
    if(meta.state==='GA'||p.rule.qualifier==='scisa-eight')for(const ids of regionGroups.values())auto.push(standings(ids)[0]);
    if(meta.state==='IA'&&['A','1A','2A','3A','4A'].includes(p.rule.code)){
      const n=['A','1A','2A'].includes(p.rule.code)?4:2;
      for(const ids of regionGroups.values())auto.push(...standings(ids).slice(0,n));
    }
    if(p.groups)return p.groups.flatMap((group,i)=>{
      const ids=group.map(t=>t.uid),set=new Set(ids);
      if(meta.state==='FL'&&p.rule.qualifier==='district-champions-plus-maxpreps'){
        const districts=new Map();
        for(const t of group){
          if(!t.district)continue;
          if(!districts.has(t.district))districts.set(t.district,[]);
          districts.get(t.district).push(t.uid);
        }
        const bids=[...districts.values()].map(g=>standings(g)[0]);
        const wild=order(ids).filter(id=>!bids.includes(id));
        return order(bids.concat(wild).slice(0,p.fields[i]));
      }
      if(meta.state==='SC'){
        const champions=[],seconds=[];
        for(const members of regionGroups.values()){
          const r=standings(members);if(set.has(r[0]))champions.push(r[0]);if(set.has(r[1]))seconds.push(r[1]);
        }
        const lead=order(champions).concat(order(seconds));
        return [...lead,...order(ids).filter(id=>!lead.includes(id))].slice(0,p.fields[i]);
      }
      return order(ids).slice(0,p.fields[i]);
    });
    const guaranteed=order([...new Set(auto)]).slice(0,p.size);
    const selected=order(guaranteed.concat(rank.filter(id=>!guaranteed.includes(id)).slice(0,p.size-guaranteed.length)));
    if(p.fields.length===1)return selected;
    // Geographic simulation when official region/pod membership is absent.
    const byId=new Map(p.rows.map(t=>[t.uid,t])),axis=['IL','ME','NJ'].includes(meta.state)?'latitude':'longitude';
    const geo=selected.slice().sort((a,b)=>{
      const x=byId.get(a)[axis],y=byId.get(b)[axis];
      return Number.isFinite(x)&&Number.isFinite(y)?x-y||index.get(a)-index.get(b):Number.isFinite(x)?-1:Number.isFinite(y)?1:index.get(a)-index.get(b);
    });
    let off=0;return p.fields.flatMap(n=>{const side=order(geo.slice(off,off+n));off+=n;return side;});
  }
  // Formula availability is not an end-to-end implementation claim.
  const FORMULAS={
    ME:{method:'maineCrabtree',scope:'pooled eligible opponent records; certified region membership and Heal-points tie resolution remain'},
    VT:{method:'vermontQpr',scope:'ordinary VIFL contests; certified class, field and multi-team tie resolution remain'},
    MA:{method:'massachusettsPower',scope:'ordinary games, capped margin and convergent opponent-rating iteration; official forfeit correction and cutoff ties remain'},
    NJ:{method:'newJerseyMetrics',scope:'power points and OSI from certified week-seven SI and multiplier tiers; UPR, H2H promotion and public snake; SI evolution and certified ties remain'},
    AZ:{method:'arizonaOpenStart',scope:'certified rank list and Open-to-6A transfer; AIA MaxPreps rating and final native wiring remain'},
    MS:{method:'mississippiSlots',scope:'exact 2026 region slot order from certified standings; regional ties and hosting integration remain'},
    NE:{method:'nebraskaWildcard',scope:'wildcard average from certified opponent bands and class levels; official record bands and tiebreakers remain'},
    NC:{method:'ncRpi',scope:'in-association completed games; external-opponent policy and certified cutoff tie remain'},
    IA:{method:'iowaRpi',scope:'in-state composite records; capped district margins; external records and official pod/tie logic remain'},
    OH:{method:'ohioHarbin',scope:'member schools; official enrollment/nonmember valuation and final tiebreakers remain'},
    MI:{method:'michiganPoints',scope:'eleven-player member schools; verify 2026 exceptions, geographic assignment and eight-player formula'},
    GA:{method:'georgiaPsr',scope:'all-GHSA schedules; region champion hosting priority; external games and official tie resolution remain'},
    LA:{method:'louisianaPower',scope:'ordinary member games; certified play-up values and special exceptions remain'},
    IL:{method:'illinoisPoints',scope:'qualification base stats and host history; official exceptions, ties and enrollment grouping remain'},
    SD:{method:'sdSmallSeedPoints',scope:'11B/9-player single-game points; complete qualification and other classes remain'},
    OR:{method:'colleyRatings',scope:'Colley component only; weighted RPI and adjusted playoff ranking remain'},
    TX:{method:'texas6A',scope:'certified top four district finish and enrollment; district bracket wiring remains'}
  };
  return {RULES,FORMULAS,rule,bracket,ncRpi,texas6A,iowaRpi,cappedDistrictMargin,selectField,ohioHarbin,michiganPoints,louisianaPower,georgiaPsr,georgiaField,northCarolinaField,illinoisPoints,illinoisHost,sdSmallSeedPoints,colleyRatings,maineCrabtree,vermontQpr,massachusettsPower,massachusettsField,newJerseyMetrics,newJerseyUpr,newJerseySections,arizonaOpenStart,arizonaOpenAdvance,mississippiSlots,fixedSlots,nebraskaWildcard,kentuckyReseed,ohioHost,northCarolinaRank,ncDynastyPlan,ncDynastyRatings,ncDynastyField,tieDraw,msDynastyPlan,msRegionStandings,msDynastyField,msHost,gaSimRatings,gaRank,gaDynastyPlan,gaDynastyField,ohioThirdLevel,ohioRegionalField,iowaQualifiers,massachusettsQualifiers,massachusettsHost,formatRule,formatPlan,formatFinalWeek,formatField,formatTree,groupBracket,texasDualPlan,texasDualFields,californiaBowls,californiaPlan,californiaSectionField,californiaStateFields};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=RBC27HighSchoolPlayoffCore;
