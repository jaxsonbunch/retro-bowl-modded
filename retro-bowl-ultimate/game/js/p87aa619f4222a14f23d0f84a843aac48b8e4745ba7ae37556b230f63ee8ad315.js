/*
 * RBC27 NFL franchise uniform database.
 * Owns: curated pro club palettes and uniform options, by stable club code.
 * Used by the franchise selection and synthetic team uniform data adapters.
 * Available offline in Franchise and Pro Exhibition.
 * Row order: helmet, logo, facemask, jersey, sleeve, pants, stripe, socks.
 * First row is HOME, second AWAY; subsequent rows are ALT 1 through ALT 10.
 * Brand hex reference: https://teampalettes.com/nfl
 * Silver accents: https://www.trucolor.net/portfolio/national-football-league-official-colors-franchise-records-1920-through-present/
 * Arizona blue is the state-flag shade; Baltimore yellow is a bright custom
 * accent distinct from metallic gold. Carolina "teal" refers to Panthers blue.
 * Dallas uses navy on the helmet logo/dark jersey and royal on white-kit trim.
 * Denver blue is the throwback royal; Houston blue is H-Town Blue; Jacksonville
 * blue means Jaguars teal. Green Bay's 1923 navy, gold and leather colors are
 * from the historical palette; its requested orange pants use a warm ochre approximation.
 * LAR and MIA black alternate rows use the documented near-black Pitch Blue
 * with their alternate blue/aqua accents. The final three LAR kits use the
 * St. Louis historical digital navy/gold palette (including the blue socks).
 * Minnesota's Rivalries white-like accent is Pale Ivory; gold is metallic.
 * Historical digital colors: https://teampalettes.com/historical
 * NE, NYJ, PIT, TEN, NYG, PHI, WAS, SF, SEA, NO and TB have inferred six-kit
 * starter collections; the first two are home/away, followed by four alts.
 * TEN uses its 2026 light-blue/white palette; historical accents are estimates
 * where exact digital uniform shades differ from the brand palette.
 * Additional brand color reference: https://teamcolorcodes.com/nfl-team-color-codes/
 */
(function(root){
  'use strict';
  if(!root || root.RBC27FranchiseUniforms)return;
  const WHITE='FFFFFF';
  const data={
    ARI:{palette:{"red":"97233F","black":"000000","silver":"A2AAAD","blue":"002868"},rows:[
      'white red white red red red red red',
      'white red white white silver white silver white',
      'white red red white blue white red red',
      'black red black black silver black silver black'
    ]},
    ATL:{palette:{"black":"000000","red":"A71930","silver":"A5ACAF"},rows:[
      'black red silver black red black red black',
      'black red silver white black black red black',
      'black red silver black red white red black',
      'black red silver white black black red white',
      'red black silver black red white red black',
      'black red silver white black white red white'
    ]},
    BAL:{palette:{"black":"000000","purple":"241773","yellow":"FFB612","gold":"9E7C0C"},rows:[
      'black purple black purple yellow purple white purple',
      'black purple black white yellow purple white white',
      'black purple black purple yellow black black black',
      'black purple black black yellow purple white black',
      'black purple black white yellow black black black',
      'purple black gold purple gold purple gold purple',
      'black purple black white gold white purple white',
      'black purple black black yellow black black black'
    ]},
    BUF:{palette:{"red":"C60C30","blue":"00338D","silver":"A2AAAD"},rows:[
      'red blue white blue red white red red',
      'white blue white white red blue red blue',
      'white blue white blue red blue red blue',
      'white red white white blue white blue blue',
      'white blue white red blue white blue red',
      'white silver white white blue white white white'
    ]},
    CAR:{palette:{"silver":"BFC0BF","black":"101820","teal":"0085CA"},rows:[
      'silver black black black teal silver teal black',
      'silver black black white teal silver teal white',
      'silver black black black teal black teal black',
      'black teal black black teal black teal black',
      'black teal black teal black black teal black',
      'silver black black white teal black teal black',
      'black teal black white teal white teal black',
      'black teal black teal black teal black teal',
      'silver black black white teal teal black white'
    ]},
    CHI:{palette:{"blue":"0B162A","orange":"C83803"},rows:[
      'blue orange blue blue orange blue orange white',
      'blue orange blue white orange blue orange white',
      'blue orange blue blue orange white orange blue'
    ]},
    CIN:{palette:{"orange":"FB4F14","black":"000000"},rows:[
      'orange black black orange black white orange orange',
      'orange black black white black white black black',
      'orange black black black orange black orange orange',
      'white black black white black white black white',
      'orange black black black orange white orange black',
      'orange black black white black orange black white',
      'orange black black black orange orange black black'
    ]},
    CLE:{palette:{"orange":"FF3C00","brown":"311D00"},rows:[
      'orange orange white brown white white orange brown',
      'orange orange white white orange white orange white',
      'orange orange white white orange brown brown white',
      'brown brown brown brown orange brown brown brown',
      'white white brown white orange orange brown white',
      'orange orange white brown white orange brown brown'
    ]},
    DAL:{palette:{"silver":"869397","blue":"041E42","royal":"003594"},rows:[
      'silver blue silver blue silver white silver white',
      'silver blue silver white blue silver blue blue',
      'silver blue silver blue silver silver blue blue',
      'silver blue silver white blue silver blue blue',
      'white blue silver blue white white blue blue',
      'white blue white blue silver white blue white',
      'white blue white white blue white silver white'
    ]},
    DEN:{palette:{"navy":"002244","orange":"FB4F14","blue":"001489"},rows:[
      'navy orange navy orange navy orange navy navy',
      'navy orange navy white orange orange navy white',
      'navy orange navy navy orange navy white navy',
      'navy orange navy white orange navy white navy',
      'white navy white white navy white navy white',
      'blue orange white orange blue white blue blue',
      'navy orange navy orange navy white navy orange',
      'navy orange navy white orange white navy navy'
    ]},
    DET:{palette:{"silver":"B0B7BC","blue":"0076B6","black":"000000"},rows:[
      'silver blue blue blue silver blue blue blue',
      'silver blue blue white blue silver blue white',
      'silver blue blue white blue white white white',
      'blue black black black blue black black black'
    ]},
    GB:{palette:{"yellow":"FFB612","green":"203731","brown":"674736","lightbrown":"D9C89D","navy":"13294B","gold":"A76D11","orange":"C58B41"},rows:[
      'yellow green green green yellow yellow green green',
      'yellow green green white green yellow green white',
      'white green white white green white green white',
      'brown lightbrown brown navy gold orange orange navy'
    ]},
    HOU:{palette:{"navy":"03202F","red":"A71930","blue":"0072CE"},rows:[
      'navy red navy navy red white navy navy',
      'navy red navy white navy navy red navy',
      'navy red navy navy red navy red navy',
      'navy red navy white navy white navy white',
      'navy blue navy navy blue navy red navy',
      'red navy red red navy red navy red'
    ]},
    IND:{palette:{"blue":"002C5F","silver":"A2AAAD","black":"1D252D"},rows:[
      'white blue silver blue white white blue blue',
      'white blue silver white blue white blue white',
      'black blue black blue white blue white blue'
    ]},
    JAX:{palette:{"black":"101820","yellow":"D7A22A","blue":"006778"},rows:[
      'black yellow black blue black white white white',
      'black yellow black white black white white white',
      'black yellow black blue black blue blue white',
      'black yellow black white black black black white',
      'black yellow black black yellow white blue black',
      'black yellow black white black blue blue white'
    ]},
    KC:{palette:{"red":"E31837","yellow":"FFB81C"},rows:[
      'red white white red yellow white red red',
      'red white white white red white red white',
      'red white white white red red yellow white'
    ]},
    LV:{palette:{"silver":"A5ACAF","black":"000000"},rows:[
      'silver black silver black silver silver black black',
      'silver black silver white black silver black black'
    ]},
    LAC:{palette:{"yellow":"FFC20E","blue":"0080C6","navy":"0C2340"},rows:[
      'white yellow yellow blue yellow yellow white blue',
      'white yellow yellow white yellow yellow white blue',
      'white yellow yellow blue yellow white yellow blue',
      'white yellow yellow white yellow white yellow blue',
      'white yellow yellow yellow white yellow white yellow',
      'white yellow yellow blue yellow blue yellow blue',
      'navy yellow navy navy yellow navy yellow navy',
      'white yellow yellow white yellow blue yellow blue'
    ]},
    LAR:{palette:{"blue":"003594","yellow":"FFD100","black":"1D252D","hyperroyal":"1E22AA","navy":"002244","gold":"B3995D"},rows:[
      'blue yellow blue blue yellow blue white blue',
      'blue yellow blue white yellow blue white blue',
      'blue white white white blue white blue white',
      'blue yellow blue yellow blue yellow blue yellow',
      'black yellow black black hyperroyal black hyperroyal black',
      'blue yellow blue white blue white yellow white',
      'blue yellow blue white yellow yellow blue blue',
      'navy gold navy navy gold white gold navy',
      'navy gold navy white navy navy white white',
      'navy gold navy navy gold gold gold navy'
    ]},
    MIA:{palette:{"blue":"008E97","orange":"FC4C02","black":"1D252D","turbo":"008C95"},rows:[
      'white blue white blue orange white blue blue',
      'white blue white white blue blue white blue',
      'white blue white white blue white blue white',
      'black turbo black black turbo black turbo black'
    ]},
    MIN:{palette:{"purple":"4F2683","black":"000000","silver":"B2B4B2","darkpurple":"1E1A34","gold":"89734C","ivory":"F1F0D8"},rows:[
      'purple white black purple white purple white purple',
      'purple white black white purple purple white white',
      'purple white black purple white white purple purple',
      'purple white black white purple white purple white',
      'white purple white white silver white silver white',
      'darkpurple ivory gold darkpurple gold darkpurple gold darkpurple'
    ]},
    // Inferred starter kits for the remaining teams: tune individual parts here.
    NE:{palette:{"navy":"002244","red":"C60C30","silver":"B0B7BC","storm":"4D5F80"},rows:[
      'silver navy red navy red silver navy navy',
      'silver navy red white navy navy red white',
      'silver navy red navy red navy red navy',
      'white red white red white white red red',
      'silver navy red white red silver navy navy',
      'white navy silver storm navy storm silver storm'
    ]},
    NYJ:{palette:{"green":"125740","black":"000000","kelly":"046A38"},rows:[
      'green white green green white white green green',
      'green white green white green green white white',
      'green white green green white green white green',
      'black green black black green black green black',
      'white green white white green white green white',
      'white kelly white kelly white white kelly kelly'
    ]},
    PIT:{palette:{"black":"101820","gold":"FFB612","gray":"A2AAAD"},rows:[
      'black gold black black gold gold black black',
      'black gold black white black gold black white',
      'black gold black black gold black gold black',
      'black gold black white gold black gold black',
      'gold black gray black gold white gold black',
      'gold black black gold black black gold gold'
    ]},
    TEN:{palette:{"blue":"418FDE","red":"C8102E","navy":"0C2340","black":"101820"},rows:[
      'white blue white blue white white red blue',
      'white blue white white blue blue red white',
      'white blue white blue red blue white blue',
      'white blue white white blue white red white',
      'navy blue navy navy blue navy blue navy',
      'blue white black navy blue navy blue navy'
    ]},
    NYG:{palette:{"blue":"0B2265","red":"A71930","gray":"A5ACAF","tan":"D3BC8D","royal":"003087"},rows:[
      'blue white gray blue red white red blue',
      'blue white gray white red white red white',
      'blue white gray blue white gray blue blue',
      'blue white gray white red gray red blue',
      'royal white white royal red white royal royal',
      'blue red gray red blue tan blue red'
    ]},
    PHI:{palette:{"green":"004C54","silver":"A5ACAF","black":"000000","kelly":"076B3B","classicgray":"A2AAB6"},rows:[
      'green silver black green silver white green green',
      'green silver black white green green black white',
      'black silver black black green black green black',
      'green silver black green white green silver green',
      'kelly classicgray classicgray kelly white classicgray kelly white',
      'green silver black white black white green white'
    ]},
    WAS:{palette:{"burgundy":"5A1414","gold":"FFB612","black":"000000"},rows:[
      'burgundy gold burgundy burgundy gold gold burgundy burgundy',
      'burgundy gold burgundy white burgundy burgundy gold white',
      'burgundy gold burgundy burgundy gold burgundy gold burgundy',
      'black gold black black burgundy black gold black',
      'burgundy gold burgundy white burgundy gold burgundy burgundy',
      'burgundy gold burgundy white gold white burgundy white'
    ]},
    SF:{palette:{"red":"AA0000","gold":"B3995D","black":"000000","gray":"A2AAAD"},rows:[
      'gold red gray red white gold red red',
      'gold red gray white red gold red white',
      'gold red gray red white white red red',
      'gold red gray white red white red white',
      'gold red black black red black red black',
      'gold red gray red gold red gold red'
    ]},
    SEA:{palette:{"navy":"002244","green":"69BE28","gray":"A5ACAF","royal":"0039A6","kelly":"00843D"},rows:[
      'navy gray navy navy green navy green navy',
      'navy gray navy white navy navy green white',
      'navy gray navy white green white navy white',
      'navy gray navy gray navy gray green navy',
      'navy gray navy green navy navy green green',
      'gray royal gray royal kelly gray royal royal'
    ]},
    NO:{palette:{"gold":"D3BC8D","black":"101820"},rows:[
      'gold black black black gold gold black black',
      'gold black black white gold black gold white',
      'gold black black black gold black gold black',
      'gold black black white gold white gold white',
      'white gold white white gold white gold white',
      'black gold black gold black black gold black'
    ]},
    TB:{palette:{"red":"D50A0A","pewter":"34302B","black":"000000","orange":"FF7900"},rows:[
      'pewter red black red pewter pewter red black',
      'pewter red black white red pewter red white',
      'pewter red black pewter red pewter red black',
      'pewter red black white pewter white red white',
      'white red white orange red white orange orange',
      'pewter red black red black white red red'
    ]},
  };
  const parts=['helmet','logo','mask','shirt','sleeve','pants','stripe','socks'];
  const custom=Object.create(null);
  for(const [code,team] of Object.entries(data)){
    const palette={white:WHITE,...team.palette};
    custom[code]=Object.freeze(team.rows.map(row=>{
      const names=row.split(' ');
      if(names.length!==parts.length || names.some(name=>!palette[name]))throw Error('Invalid franchise uniform: '+code);
      return Object.freeze(Object.fromEntries(parts.map((part,i)=>{
        // The navy and royal blues are distinct parts of Dallas's palette.
        const color=code==='DAL'&&names[i]==='blue'&&names[3]==='white'&&i>=4?'royal':names[i];
        return [part,palette[color]];
      })));
    }));
  }
  const curated=team=>custom[typeof team==='string'?team:team?.code];
  function count(team){return curated(team)?.length||2;}
  function clamp(team,selection){
    return Number.isInteger(selection)&&selection>=0&&selection<count(team)?selection:0;
  }
  // Select 0 for the usual home or away kit, 1 for the opposite, then alts.
  function index(team,selection,home){
    const n=clamp(team,selection);
    return !home&&n<2?1-n:n;
  }
  function label(team,selection,home){
    const i=index(team,selection,home);
    return i===0?'HOME':i===1?'AWAY':'ALT '+(i-1);
  }
  function kit(team,selection,home){
    const i=index(team,selection,home),sets=curated(team);
    if(sets)return sets[i];
    // Preserve the old generated colors for unconfigured clubs.
    const p=team.primary,s=team.secondary;
    return i===0?{helmet:team.helmet,logo:s,mask:WHITE,shirt:p,sleeve:s,pants:team.pants,stripe:p,socks:p}
      :{helmet:team.helmet,logo:p,mask:WHITE,shirt:WHITE,sleeve:p,pants:WHITE,stripe:p,socks:WHITE};
  }
  // Same component order as the existing synthetic uniform-row adapter.
  function overrides(team){
    const rows=curated(team);
    if(!rows)return null;
    return Object.fromEntries(rows.map((u,i)=>[i===0?'home':i===1?'away':'alt'+(i-1),
      [u.helmet,u.mask,u.shirt,u.sleeve,u.pants,u.stripe,u.socks,u.logo]]));
  }
  root.RBC27FranchiseUniforms=Object.freeze({count,clamp,index,label,kit,overrides});
})(typeof window!=='undefined'?window:null);
