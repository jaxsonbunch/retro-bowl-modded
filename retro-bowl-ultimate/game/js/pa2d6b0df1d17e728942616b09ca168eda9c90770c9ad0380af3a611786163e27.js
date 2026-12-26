/* Retro Bowl College field switcher — team, bowl, championship and neutral fields.
 * Reads html5game/v2/lookup.csv (tab separated).
 * Normal team rows: 32 / team name / file.png
 * Competition rows: bowl:6002 / championship name / file.png
 * Rivalries: Florida-Georgia, Texas-Oklahoma and Army-Navy use their own atlas (style 2).
 * Generic neutral row: neutral / Neutral Site / _basic.png
 * Team colors are exclusively lookup.csv columns "color" and "color2".
 * No legacy helmet/shirt columns are read or required.
 * All files live in html5game/fields/ and must match the atlas size.
 */
(async () => {
  if (window.__RBCFieldSwitcherLoaded) {
    console.warn('[Field] Switcher is already installed.');
    return;
  }
  window.__RBCFieldSwitcherLoaded = true;

  // Export the debug command immediately, BEFORE lookup.csv and GameMaker's
  // GPU texture are ready. Early console calls wait until initialization.
  const bootstrap = { phase: 'loading', error: null, impl: null, resolve: null };
  bootstrap.ready = new Promise(resolve => { bootstrap.resolve = resolve; });
  window.__RBCFieldBootstrap = bootstrap;
  window.RBC27FieldStatus = () => ({
    phase: bootstrap.phase,
    error: bootstrap.error,
    version: 'standalone-weather-tiles-20261213'
  });
  window.forceBowlField = async (...args) => {
    if (bootstrap.phase === 'loading') {
      console.info('[Field] Loading field switcher; queued bowl preview until the game texture is ready.');
    }
    const ready = await bootstrap.ready;
    if (!ready || !bootstrap.impl) {
      console.error('[Field] Cannot preview bowl: field switcher did not initialize.',
        bootstrap.error || '');
      return false;
    }
    return bootstrap.impl(...args);
  };

  const ROOT = 'html5game/fields/';
  const PRO_ROOT = ROOT + 'pro/';
  const LOOKUP = 'html5game/v2/lookup.csv?v=cfpa-title-20261212';
  const CFPA_VENUE = 'bowl:990001'; // selection-only, not a real competition CID
  const OVERLAY_ROOT = ROOT + 'overlays/';
  const MUSIC_CITY_OVERLAY = 'musiccityendzones.png';
  const ROSE_BOWL_OVERLAY = 'rosebowlsidelines.png';
  const CFP_LOGO_OVERLAY = 'cfp.png';
  const CFP_QUARTER_FINAL_OVERLAY = 'qfinal.png';
  const CFP_SEMIFINAL_OVERLAYS = ['semifinal.png', 'sfinal.png'];
  const BOWL_ENDZONE_X_OFFSET = 1;
  const CFP_BADGE_LENGTH = 16;
  const CFP_BADGE_WIDTH = 24;
  const ENDZONE_ROOT = ROOT + 'endzones/';
  const HIGH_SCHOOL_ATLAS = 'Generic_HighSchool.png';
  // Stable legacy lookup filename -> standalone design. Generated from the
  // uploaded conference folders and the game's UID/team lookup; keep UID
  // and old atlas mappings intact for menus and compatibility fallback.
  const STANDALONE_FIELDS = Object.freeze({"251.png":"FBS/ACC/Boston College.png","253.png":"FBS/ACC/Clemson.png","254.png":"FBS/ACC/Duke.png","255.png":"FBS/ACC/Florida State.png","256.png":"FBS/ACC/Georgia Tech.png","257.png":"FBS/ACC/Louisville.png","258.png":"FBS/ACC/Miami.png","259.png":"FBS/ACC/NC State.png","260.png":"FBS/ACC/North Carolina.png","261.png":"FBS/ACC/Pitt.png","264.png":"FBS/ACC/Syracuse.png","265.png":"FBS/ACC/Virginia.png","266.png":"FBS/ACC/Virginia Tech.png","267.png":"FBS/ACC/Wake Forest.png","239.png":"FBS/B12/Cincinnati.png","East_Carolina.png":"FBS/AAC/East Carolina.png","241.png":"FBS/B12/Houston.png","168.png":"FBS/AAC/Memphis.png","169.png":"FBS/AAC/Navy.png","262.png":"FBS/ACC/SMU.png","176.png":"FBS/AAC/South Florida.png","172.png":"FBS/AAC/Temple.png","173.png":"FBS/AAC/Tulane.png","174.png":"FBS/AAC/Tulsa.png","248.png":"FBS/B12/UCF.png","237.png":"FBS/B12/Baylor.png","Iowa_State.png":"FBS/B12/Iowa State.png","243.png":"FBS/B12/Kansas.png","244.png":"FBS/B12/Kansas State.png","10.png":"FBS/SEC/Oklahoma.png","245.png":"FBS/B12/Oklahoma State.png","246.png":"FBS/B12/TCU.png","Texas.png":"FBS/SEC/Texas.png","247.png":"FBS/B12/Texas Tech.png","250.png":"FBS/B12/West Virginia.png","36.png":"FBS/B1G/Illinois.png","37.png":"FBS/B1G/Indiana.png","38.png":"FBS/B1G/Iowa.png","39.png":"FBS/B1G/Maryland.png","40.png":"FBS/B1G/Michigan.png","41.png":"FBS/B1G/Michigan St.png","42.png":"FBS/B1G/Minnesota.png","43.png":"FBS/B1G/Nebraska.png","44.png":"FBS/B1G/Northwestern.png","45.png":"FBS/B1G/Ohio State.png","47.png":"FBS/B1G/Penn State.png","48.png":"FBS/B1G/Purdue.png","49.png":"FBS/B1G/Rutgers.png","53.png":"FBS/B1G/Wisconsin.png","165.png":"FBS/AAC/Charlotte.png","191.png":"FBS/CUSA/FIU.png","167.png":"FBS/AAC/Florida Atlantic.png","207.png":"FBS/SBC/Louisiana Tech.png","208.png":"FBS/SBC/Marshall.png","195.png":"FBS/CUSA/Middle Tennessee.png","170.png":"FBS/AAC/North Texas.png","209.png":"FBS/SBC/Old Dominion.png","171.png":"FBS/AAC/Rice.png","211.png":"FBS/SBC/Southern Miss.png","175.png":"FBS/AAC/UAB.png","188.png":"FBS/MWC/UTEP.png","177.png":"FBS/AAC/UTSA.png","199.png":"FBS/CUSA/Western Kentucky.png","194.png":"FBS/CUSA/Liberty.png","164.png":"FBS/AAC/Army.png","238.png":"FBS/B12/BYU.png","197.png":"FBS/CUSA/New Mexico State.png","178.png":"FBS/IND/Notre Dame.png","179.png":"FBS/IND/UConn.png","225.png":"FBS/MAC/UMass.png","214.png":"FBS/MAC/Akron.png","215.png":"FBS/MAC/Ball State.png","216.png":"FBS/MAC/Bowling Green.png","217.png":"FBS/MAC/Buffalo.png","218.png":"FBS/MAC/Central Michigan.png","219.png":"FBS/MAC/Eastern Michigan.png","220.png":"FBS/MAC/Kent State.png","221.png":"FBS/MAC/Miami (OH).png","185.png":"FBS/MWC/Northern Illinois.png","222.png":"FBS/MAC/Ohio.png","224.png":"FBS/MAC/Toledo.png","226.png":"FBS/MAC/Western Michigan.png","180.png":"FBS/MWC/Air Force.png","227.png":"FBS/P12/Boise State.png","228.png":"FBS/P12/Colorado State.png","229.png":"FBS/P12/Fresno State.png","181.png":"FBS/MWC/Hawaii.png","183.png":"FBS/MWC/Nevada.png","184.png":"FBS/MWC/New Mexico.png","231.png":"FBS/P12/San Diego State.png","186.png":"FBS/MWC/San Jose State.png","187.png":"FBS/MWC/UNLV.png","233.png":"FBS/P12/Utah State.png","189.png":"FBS/MWC/Wyoming.png","235.png":"FBS/B12/Arizona.png","236.png":"FBS/B12/Arizona State.png","252.png":"FBS/ACC/California.png","240.png":"FBS/B12/Colorado.png","46.png":"FBS/B1G/Oregon.png","230.png":"FBS/P12/Oregon State.png","263.png":"FBS/ACC/Stanford.png","50.png":"FBS/B1G/UCLA.png","51.png":"FBS/B1G/USC.png","249.png":"FBS/B12/Utah.png","52.png":"FBS/B1G/Washington.png","234.png":"FBS/P12/Washington State.png","1.png":"FBS/SEC/Alabama.png","2.png":"FBS/SEC/Arkansas.png","3.png":"FBS/SEC/Auburn.png","4.png":"FBS/SEC/Florida.png","5.png":"FBS/SEC/Georgia.png","6.png":"FBS/SEC/Kentucky.png","7.png":"FBS/SEC/LSU.png","8.png":"FBS/SEC/Mississippi State.png","9.png":"FBS/SEC/Missouri.png","11.png":"FBS/SEC/Ole Miss.png","12.png":"FBS/SEC/South Carolina.png","13.png":"FBS/SEC/Tennessee.png","14.png":"FBS/SEC/Texas A&M.png","16.png":"FBS/SEC/Vanderbilt.png","200.png":"FBS/SBC/App State.png","201.png":"FBS/SBC/Arkansas State.png","202.png":"FBS/SBC/Coastal Carolina.png","203.png":"FBS/SBC/Georgia Southern.png","204.png":"FBS/SBC/Georgia State.png","206.png":"FBS/SBC/Louisiana.png","213.png":"FBS/SBC/UL Monroe.png","210.png":"FBS/SBC/South Alabama.png","232.png":"FBS/P12/Texas State.png","212.png":"FBS/SBC/Troy.png","205.png":"FBS/SBC/James Madison.png","131.png":"FCS/UAC/Austin Peay.png","132.png":"FCS/UAC/Central Arkansas.png","133.png":"FCS/UAC/Eastern Kentucky.png","192.png":"FBS/CUSA/Jacksonville State.png","193.png":"FBS/CUSA/Kennesaw State.png","134.png":"FCS/UAC/North Alabama.png","138.png":"FCS/BSKY/Cal Poly.png","139.png":"FCS/BSKY/Eastern Washington.png","140.png":"FCS/BSKY/Idaho.png","141.png":"FCS/BSKY/Idaho State.png","142.png":"FCS/BSKY/Montana.png","143.png":"FCS/BSKY/Montana State.png","144.png":"FCS/BSKY/Northern Arizona.png","145.png":"FCS/BSKY/Northern Colorado.png","146.png":"FCS/BSKY/Portland State.png","223.png":"FBS/MAC/Sacramento State.png","148.png":"FCS/BSKY/UC Davis.png","150.png":"FCS/BSKY/Weber State.png","151.png":"FCS/CAA/Bryant.png","152.png":"FCS/CAA/Campbell.png","88.png":"FCS/BSOV/Charleston Southern.png","90.png":"FCS/BSOV/Gardner-Webb.png","157.png":"FCS/CAA/North Carolina A&T.png","85.png":"FCS/NEC/Robert Morris.png","163.png":"FCS/CAA/Albany.png","190.png":"FBS/CUSA/Delaware.png","153.png":"FCS/CAA/Elon.png","154.png":"FCS/CAA/Hampton.png","155.png":"FCS/CAA/Maine.png","158.png":"FCS/CAA/New Hampshire.png","159.png":"FCS/CAA/Rhode Island.png","103.png":"FCS/PAT/Richmond.png","161.png":"FCS/CAA/Stony Brook.png","162.png":"FCS/CAA/Towson.png","104.png":"FCS/PAT/Villanova.png","105.png":"FCS/PAT/William & Mary.png","66.png":"FCS/IVY/Brown.png","67.png":"FCS/IVY/Columbia.png","68.png":"FCS/IVY/Cornell.png","69.png":"FCS/IVY/Dartmouth.png","70.png":"FCS/IVY/Harvard.png","71.png":"FCS/IVY/Penn.png","72.png":"FCS/IVY/Princeton.png","73.png":"FCS/IVY/Yale.png","74.png":"FCS/MEAC/Delaware St.png","75.png":"FCS/MEAC/Howard.png","76.png":"FCS/MEAC/Morgan St.png","78.png":"FCS/MEAC/Norfolk St.png","77.png":"FCS/MEAC/NC Central.png","79.png":"FCS/MEAC/South Carolina State.png","27.png":"FCS/MVFC/Illinois St.png","28.png":"FCS/MVFC/Indiana St.png","196.png":"FBS/CUSA/Missouri State.png","30.png":"FCS/MVFC/North Dakota.png","182.png":"FBS/MWC/North Dakota State.png","31.png":"FCS/MVFC/Northern Iowa.png","32.png":"FCS/MVFC/South Dakota.png","33.png":"FCS/MVFC/South Dakota State.png","34.png":"FCS/MVFC/Southern Illinois.png","95.png":"FCS/BSOV/Western Illinois.png","35.png":"FCS/MVFC/Youngstown State.png","80.png":"FCS/NEC/Central Connecticut.png","81.png":"FCS/NEC/Duquesne.png","82.png":"FCS/NEC/LIU.png","65.png":"FCS/IND/Merrimack.png","160.png":"FCS/CAA/Sacred Heart.png","_basic.png":"FCS/NEC/Saint Francis.png","86.png":"FCS/NEC/Stonehill.png","87.png":"FCS/NEC/Wagner.png","89.png":"FCS/BSOV/Eastern Illinois.png","91.png":"FCS/BSOV/Lindenwood.png","29.png":"FCS/MVFC/Murray State.png","92.png":"FCS/BSOV/Southeast Missouri State.png","Tennessee_State.png":"FCS/BSOV/Tennessee State.png","59.png":"FCS/SCON/Tennessee Tech.png","94.png":"FCS/BSOV/UT Martin.png","96.png":"FCS/PAT/Bucknell.png","97.png":"FCS/PAT/Colgate.png","98.png":"FCS/PAT/Fordham.png","99.png":"FCS/PAT/Georgetown.png","100.png":"FCS/PAT/Holy Cross.png","101.png":"FCS/PAT/Lafayette.png","102.png":"FCS/PAT/Lehigh.png","106.png":"FCS/PFL/Butler.png","107.png":"FCS/PFL/Davidson.png","108.png":"FCS/PFL/Dayton.png","109.png":"FCS/PFL/Drake.png","110.png":"FCS/PFL/Marist.png","111.png":"FCS/PFL/Morehead State.png","112.png":"FCS/PFL/Presbyterian.png","115.png":"FCS/PFL/St. Thomas.png","114.png":"FCS/PFL/San Diego.png","116.png":"FCS/PFL/Stetson.png","117.png":"FCS/PFL/Valparaiso.png","54.png":"FCS/SCON/Chattanooga.png","60.png":"FCS/SCON/The Citadel.png","55.png":"FCS/SCON/East Tennessee State.png","56.png":"FCS/SCON/Furman.png","57.png":"FCS/SCON/Mercer.png","58.png":"FCS/SCON/Samford.png","62.png":"FCS/SCON/Western Carolina.png","63.png":"FCS/SCON/Wofford.png","61.png":"FCS/SCON/VMI.png","18.png":"FCS/SLND/Houston Christian.png","19.png":"FCS/SLND/Incarnate Word.png","20.png":"FCS/SLND/Lamar.png","21.png":"FCS/SLND/McNeese.png","22.png":"FCS/SLND/Nicholls.png","23.png":"FCS/SLND/Northwestern State.png","24.png":"FCS/SLND/Southeastern Louisiana.png","17.png":"FCS/SLND/East Texas A&M.png","118.png":"FCS/SWAC/Alabama A&M.png","119.png":"FCS/SWAC/Alabama State.png","121.png":"FCS/SWAC/Bethune-Cookman.png","122.png":"FCS/SWAC/Florida A&M.png","124.png":"FCS/SWAC/Jackson State.png","125.png":"FCS/SWAC/Mississippi Valley State.png","120.png":"FCS/SWAC/Alcorn State.png","129.png":"FCS/SWAC/Arkansas-Pine Bluff.png","123.png":"FCS/SWAC/Grambling.png","126.png":"FCS/SWAC/Prairie View A&M.png","127.png":"FCS/SWAC/Southern.png","128.png":"FCS/SWAC/Texas Southern.png","130.png":"FCS/UAC/Abilene Christian.png","198.png":"FBS/CUSA/Sam Houston.png","147.png":"FCS/BSKY/Southern Utah.png","25.png":"FCS/SLND/Stephen F. Austin.png","135.png":"FCS/UAC/Tarleton State.png","149.png":"FCS/BSKY/Utah Tech.png","156.png":"FCS/CAA/Monmouth.png","83.png":"FCS/NEC/Mercyhurst.png","137.png":"FCS/UAC/West Georgia.png","84.png":"FCS/NEC/New Haven.png","26.png":"FCS/SLND/UT Rio Grande Valley.png","64.png":"FCS/IND/Chicago.png","136.png":"FCS/UAC/West Florida.png","natty.png":"Neutral and Postseason/natty.png","rosebowl.png":"Neutral and Postseason/rosebowl.png","sugar.png":"Neutral and Postseason/sugar.png","peach.png":"Neutral and Postseason/peach.png","orange.png":"Neutral and Postseason/orange.png","fiesta.png":"Neutral and Postseason/fiesta.png","cotton.png":"Neutral and Postseason/cotton.png","celebration.png":"Neutral and Postseason/celebration.png","citrusbowl.png":"Neutral and Postseason/citrusbowl.png","alamobowl.png":"Neutral and Postseason/alamobowl.png","gasparilla.png":"Neutral and Postseason/gasparilla.png","reliaquest.png":"Neutral and Postseason/reliaquest.png","holidaybowl.png":"Neutral and Postseason/holidaybowl.png","texasbowl.png":"Neutral and Postseason/texasbowl.png","lasvegas.png":"Neutral and Postseason/lasvegas.png","gatorbowl.png":"Neutral and Postseason/gatorbowl.png","duke.png":"Neutral and Postseason/duke.png","tony.png":"Neutral and Postseason/tony.png","musiccity.png":"Neutral and Postseason/musiccity.png","pinstripe.png":"Neutral and Postseason/pinstripe.png","liberty.png":"Neutral and Postseason/liberty.png","independence.png":"Neutral and Postseason/independence.png","curebowl.png":"Neutral and Postseason/curebowl.png","cactus.png":"Neutral and Postseason/cactus.png","military.png":"Neutral and Postseason/military.png","quicklane.png":"Neutral and Postseason/quicklane.png","armed.png":"Neutral and Postseason/armed.png","fenway.png":"Neutral and Postseason/fenway.png","hawaii.png":"Neutral and Postseason/hawaii.png","birmingham.png":"Neutral and Postseason/birmingham.png","first.png":"Neutral and Postseason/first.png","labowl.png":"Neutral and Postseason/labowl.png","newmexico.png":"Neutral and Postseason/newmexico.png","veteransbowl.png":"Neutral and Postseason/veteransbowl.png","lending.png":"Neutral and Postseason/lending.png","bahamas.png":"Neutral and Postseason/bahamas.png","potatobowl.png":"Neutral and Postseason/potatobowl.png","arizonabowl.png":"Neutral and Postseason/arizonabowl.png","myrtle.png":"Neutral and Postseason/myrtle.png","neworlean.png":"Neutral and Postseason/neworlean.png","bocaraton.png":"Neutral and Postseason/bocaraton.png","frisco.png":"Neutral and Postseason/frisco.png","68venture.png":"Neutral and Postseason/68venture.png","poptart.png":"Neutral and Postseason/poptart.png","rico.png":"Neutral and Postseason/rico.png","ponsettia.png":"Neutral and Postseason/ponsettia.png","bigten.png":"Neutral and Postseason/bigten.png","acc.png":"Neutral and Postseason/acc.png","big12.png":"Neutral and Postseason/big12.png","mac.png":"Neutral and Postseason/mac.png","sec.png":"Neutral and Postseason/sec.png","Army-Navy.png":"Rivalries/Army-Navy.png","florida_georgia.png":"Rivalries/florida_georgia.png","oklahoma_texas.png":"Rivalries/oklahoma_texas.png","d2/bluefield_state.png":"D2/CIAA/Bluefield State.png","d2/bowie_state.png":"D2/CIAA/Bowie State.png","d2/elizabeth_city_state.png":"D2/CIAA/Elizabeth City State.png","d2/fayetteville_state.png":"D2/CIAA/Fayetteville State.png","d2/johnson_c_smith.png":"D2/CIAA/Johnson C. Smith.png","d2/lincoln.png":"D2/CIAA/Lincoln (PA).png","d2/livingstone.png":"D2/CIAA/Livingstone.png","d2/bradshaw_field.png":"D2/CIAA/Shaw.png","d2/virginia_state.png":"D2/CIAA/Virginia State.png","d2/virginia_union.png":"D2/CIAA/Virginia Union.png","d2/winston_salem_state.png":"D2/CIAA/Winston-Salem State.png","d2/field_charleston.png":"D2/MEC/Charleston (WV).png","d2/field_concord.png":"D2/MEC/Concord.png","d2/field_fairmont.png":"D2/MEC/Fairmont State.png","d2/field_frostburg.png":"D2/MEC/Frostburg State.png","d2/field_glenville.png":"D2/MEC/Glenville State.png","d2/field_westliberty.png":"D2/MEC/West Liberty.png","d2/field_wvstate.png":"D2/MEC/West Virginia State.png","d2/field_wvwesleyan.png":"D2/MEC/West Virginia Wesleyan.png","d2/field_wheeling.png":"D2/MEC/Wheeling.png","d2/field_aic.png":"D2/NE10/American International.png","d2/field_assumption.png":"D2/NE10/Assumption.png","d2/field_bentley.png":"D2/NE10/Bentley.png","d2/field_franklinpierce.png":"D2/NE10/Franklin Pierce.png","d2/field_pace.png":"D2/NE10/Pace.png","d2/field_post.png":"D2/NE10/Post.png","d2/field_saintanselm.png":"D2/NE10/Saint Anselm.png","d2/field_southernct.png":"D2/NE10/Southern Connecticut.png","d2/field_bloomsburg.png":"D2/PSAC/Bloomsburg.png","d2/field_california.png":"D2/PSAC/California (PA).png","d2/field_clarion.png":"D2/PSAC/Clarion.png","d2/field_eaststroudsburg.png":"D2/PSAC/East Stroudsburg.png","d2/field_edinboro.png":"D2/PSAC/Edinboro.png","d2/field_gannon.png":"D2/PSAC/Gannon.png","d2/field_iup.png":"D2/PSAC/IUP.png","d2/field_kutztown.png":"D2/PSAC/Kutztown.png","d2/field_lockhaven.png":"D2/PSAC/Lock Haven.png","d2/field_millersville.png":"D2/PSAC/Millersville.png","d2/field_setonhill.png":"D2/PSAC/Seton Hill.png","d2/field_shepherd.png":"D2/PSAC/Shepherd.png","d2/field_shippensburg.png":"D2/PSAC/Shippensburg.png","d2/field_slipperyrock.png":"D2/PSAC/Slippery Rock.png","d2/field_westchester.png":"D2/PSAC/West Chester.png","d2/barton.png":"D2/CAR/Barton.png","d2/chowan.png":"D2/CAR/Chowan.png","d2/erskine.png":"D2/CAR/Erskine.png","d2/ferrum.png":"D2/CAR/Ferrum.png","d2/north_greenville.png":"D2/CAR/North Greenville.png","d2/shorter.png":"D2/CAR/Shorter.png","d2/unc_pembroke.png":"D2/CAR/UNC Pembroke.png","d2/field_anderson.png":"D2/SAC/Anderson (SC).png","d2/field_carsonnewman.png":"D2/SAC/Carson-Newman.png","d2/field_catawba.png":"D2/SAC/Catawba.png","d2/field_emoryhenry.png":"D2/SAC/Emory & Henry.png","d2/field_lenoirrhyne.png":"D2/SAC/Lenoir-Rhyne.png","d2/field_marshill.png":"D2/SAC/Mars Hill.png","d2/field_newberry.png":"D2/SAC/Newberry.png","d2/field_tusculum.png":"D2/SAC/Tusculum.png","d2/field_uvawise.png":"D2/SAC/UVA Wise.png","d2/field_wingate.png":"D2/SAC/Wingate.png","d2/field_albanystate.png":"D2/SIAC/Albany State.png","d2/field_allen.png":"D2/SIAC/Allen.png","d2/field_benedict.png":"D2/SIAC/Benedict.png","d2/field_centralstate.png":"D2/SIAC/Central State.png","d2/field_clarkatlanta.png":"D2/SIAC/Clark Atlanta.png","d2/field_edwardwaters.png":"D2/SIAC/Edward Waters.png","d2/field_fortvalleystate.png":"D2/SIAC/Fort Valley State.png","d2/field_kentuckystate.png":"D2/SIAC/Kentucky State.png","d2/field_lane.png":"D2/SIAC/Lane.png","d2/field_miles.png":"D2/SIAC/Miles.png","d2/field_morehouse.png":"D2/SIAC/Morehouse.png","d2/field_savannahstate.png":"D2/SIAC/Savannah State.png","d2/field_tuskegee.png":"D2/SIAC/Tuskegee.png","d2/field_deltastate.png":"D2/GSC/Delta State.png","d2/field_valdosta.png":"D2/GSC/Valdosta State.png","d2/field_westalabama.png":"D2/GSC/West Alabama.png","d2/field_davenport.png":"D2/GLIAC/Davenport.png","d2/field_ferrisstate.png":"D2/GLIAC/Ferris State.png","d2/field_grandvalley.png":"D2/GLIAC/Grand Valley State.png","d2/field_michigantech.png":"D2/GLIAC/Michigan Tech.png","d2/field_northernmichigan.png":"D2/GLIAC/Northern Michigan.png","d2/field_roosevelt_lakers.png":"D2/GLIAC/Roosevelt.png","d2/field_svsu.png":"D2/GLIAC/Saginaw Valley State.png","d2/Wayne state.Png":"D2/GLIAC/Wayne State (MI).png","d2/field_uindy.png":"D2/GLVC/Indianapolis.png","d2/field_lincoln.png":"D2/GLVC/Lincoln (MO).png","d2/field_mckendree.png":"D2/GLVC/McKendree.png","d2/field_missourist.png":"D2/GLVC/Missouri S&T.png","d2/field_quincy.png":"D2/GLVC/Quincy.png","d2/field_southwestbaptist.png":"D2/GLVC/Southwest Baptist.png","d2/field_truman.png":"D2/GLVC/Truman State.png","d2/field_upperiowa.png":"D2/GLVC/Upper Iowa.png","d2/field_jewell.png":"D2/GLVC/William Jewell.png","d2/field_ashland.png":"D2/GMAC/Ashland.png","d2/field_findlay.png":"D2/GMAC/Findlay.png","d2/field_hillsdale.png":"D2/GMAC/Hillsdale.png","d2/field_kentuckywesleyan.png":"D2/GMAC/Kentucky Wesleyan.png","d2/field_harvey.png":"D2/GMAC/Lake Erie.png","d2/field_northwood.png":"D2/GMAC/Northwood.png","d2/field_ohiodominican.png":"D2/GMAC/Ohio Dominican.png","d2/field_thomasmore.png":"D2/GMAC/Thomas More.png","d2/field_tiffin.png":"D2/GMAC/Tiffin.png","d2/field_walsh.png":"D2/GMAC/Walsh.png","d2/field_augustana.png":"D2/NSIC/Augustana (SD).png","d2/field_bemidjistate.png":"D2/NSIC/Bemidji State.png","d2/field_concordiastpaul.png":"D2/NSIC/Concordia-St. Paul.png","d2/field_jamestown.png":"D2/NSIC/Jamestown.png","d2/field_umary.png":"D2/NSIC/Mary.png","d2/field_minnesotaduluth.png":"D2/NSIC/Minnesota Duluth.png","d2/field_minnesotastate.png":"D2/NSIC/Minnesota State.png","d2/field_msumoorhead.png":"D2/NSIC/Minnesota State Moorhead.png","d2/field_minotstate.png":"D2/NSIC/Minot State.png","d2/field_northernstate.png":"D2/NSIC/Northern State.png","d2/field_siouxfalls.png":"D2/NSIC/Sioux Falls.png","d2/field_swmnstate.png":"D2/NSIC/Southwest Minnesota State.png","d2/field_waynestate.png":"D2/NSIC/Wayne State (NE).png","d2/field_winonastate.png":"D2/NSIC/Winona State.png","d2/field_arkansastech.png":"D2/GAC/Arkansas Tech.png","d2/field_arkansasmonticello.png":"D2/GAC/Arkansas-Monticello.png","d2/field_eastcentral.png":"D2/GAC/East Central.png","d2/field_harding.png":"D2/GAC/Harding.png","d2/field_henderson.png":"D2/GAC/Henderson State.png","d2/field_northwesternok.png":"D2/GAC/Northwestern Oklahoma State.png","d2/field_oklahomabaptist.png":"D2/GAC/Oklahoma Baptist.png","d2/field_ouachita.png":"D2/GAC/Ouachita Baptist.png","d2/field_southeastern.png":"D2/GAC/Southeastern Oklahoma State.png","d2/field_southernarkansas.png":"D2/GAC/Southern Arkansas.png","d2/field_southernnazarene.png":"D2/GAC/Southern Nazarene.png","d2/field_swosu.png":"D2/GAC/Southwestern Oklahoma State.png","d2/field_angelostate (2).png":"D2/LSC/Angelo State.png","d2/field_centralwashington.png":"D2/LSC/Central Washington.png","d2/field_easternnewmexico.png":"D2/LSC/Eastern New Mexico.png","d2/field_midwesternstate.png":"D2/LSC/Midwestern State.png","d2/field_sulross.png":"D2/LSC/Sul Ross State.png","d2/field_tamuk.png":"D2/LSC/Texas A&M-Kingsville.png","d2/UT_permian_basin.png":"D2/LSC/UT Permian Basin.png","d2/west_texas_am.png":"D2/LSC/West Texas A&M.png","d2/field_westernnewmexico.png":"D2/LSC/Western New Mexico.png","d2/field_westernoregon.png":"D2/LSC/Western Oregon.png","d2/field_centralmissouri.png":"D2/MIAA/Central Missouri.png","d2/field_centraloklahoma.png":"D2/MIAA/Central Oklahoma.png","d2/field_emporiastate.png":"D2/MIAA/Emporia State.png","d2/field_forthays.png":"D2/MIAA/Fort Hays State.png","d2/field_missourisouthern.png":"D2/MIAA/Missouri Southern.png","d2/field_missouriwestern.png":"D2/MIAA/Missouri Western.png","d2/field_nebraskakearney.png":"D2/MIAA/Nebraska-Kearney.png","d2/field_northwestmissouri.png":"D2/MIAA/Northwest Missouri State.png","d2/field_pittsburgstate.png":"D2/MIAA/Pittsburg State.png","d2/field_washburn.png":"D2/MIAA/Washburn.png","d2/field_adamsstate.png":"D2/RMAC/Adams State.png","d2/field_blackhills.png":"D2/RMAC/Black Hills State.png","d2/field_chadronstate.png":"D2/RMAC/Chadron State.png","d2/field_coloradomesa.png":"D2/RMAC/Colorado Mesa.png","d2/field_mines.png":"D2/RMAC/Colorado Mines.png","d2/field_csupueblo.png":"D2/RMAC/CSU Pueblo.png","d2/field_fortlewis.png":"D2/RMAC/Fort Lewis.png","d2/field_nmhighlands.png":"D2/RMAC/New Mexico Highlands.png","d2/field_sdmines.png":"D2/RMAC/South Dakota Mines.png","d2/field_westerncolorado.png":"D2/RMAC/Western Colorado.png","d2/northeastern_state.png":"D2/IND/Northeastern State.png","CFPA_National_TITLE.png":"Neutral and Postseason/CFPA_National_TITLE.png"});
  const FIELD_TILE_X = 1; // exported PNGs begin at x=1 in the native atlas
  let sharedBasePromise = null;
  const pendingTiles = new Map();
  const warmTiles = new Map(); // only the current uniform-screen matchup
  let genericTexture = null, genericGl = null;
  const CFP_NATIONAL_TITLES = new Set(['1000', '2000', '3000']);
  // Both FCS postseason showcases reuse the original stitched team-field
  // endzones, regardless of whether the engine marks the fixture as neutral.
  const FCS_STITCHED_BOWLS = new Set(['4000', '4001']);
  const ROSE_BOWL_CIDS = new Set(['1001', '2001', '3001']);
  // "cat" values qf and sf from v2/Competitions_CO.txt. The rotating
  // CFP host bowls differ in each of the three years.
  const CFP_QUARTER_FINAL_CIDS = new Set([
    '1001', '1002', '1004', '1006',
    '2001', '2003', '2005', '2006',
    '3001', '3002', '3003', '3005'
  ]);
  const CFP_SEMIFINAL_CIDS = new Set([
    '1003', '1005', '2002', '2004', '3004', '3006'
  ]);
  const CONFERENCE_LEADER_FIELD_CIDS = new Set([
    '6000', // AAC
    '6004', // CUSA
    '6006', // MWC
    '6007', // PAC-12
    '6009', // Sun Belt
    '7000', // SWAC
    '7100', // CIAA
    '7101', // PSAC
    '7102', // SIAC
    '7103'  // Conference Carolinas
  ]);
  const MAC_CHAMPIONSHIP_CID = '6005';
  // The six New Year's Six CFP venues in each tournament year.
  const CFP_NY6_BOWLS = new Set([
    '1001', '1002', '1003', '1004', '1005', '1006',
    '2001', '2002', '2003', '2004', '2005', '2006',
    '3001', '3002', '3003', '3004', '3005', '3006'
  ]);

  // Pixel bounds are inclusive (100px wide x 169px high).
  // Source: first regular field on each team's own 2048x2048 atlas.
  const LEFT_ENDZONE = { x: 52, y: 277, w: 100, h: 169 };
  const RIGHT_ENDZONE = { x: 1153, y: 277, w: 100, h: 169 };
  // Regular team-field variants (the paste positions used by the batch tool).
  const FIELD_ROWS = [244, 725, 966, 1207, 1689];
  const FIRST_FIELD_ROW = 244;
  // The championship/bowl field occupies a SEPARATE atlas region.
  const CHAMPIONSHIP_ENDZONE_Y = 1481; // spans y=1481..1649
  // This row starts 33px before the championship end zone, just like row 244.
  const CHAMPIONSHIP_FIELD_ROW = CHAMPIONSHIP_ENDZONE_Y - (LEFT_ENDZONE.y - FIRST_FIELD_ROW);
  const OVERLAY_FIELD_ROWS = [...FIELD_ROWS, CHAMPIONSHIP_FIELD_ROW];
  const FIELD_TILE_WIDTH = 1300;
  const FIELD_TILE_HEIGHT = 237;
  // Native spr_field_co frames: weather type 2 -> frame 1 (snow), weather
  // type 1 -> frame 2 (rain). Their texture-page entries use these rows.
  const WEATHER_TILE_ROWS = Object.freeze({
    'snow_overlay.png': 725,
    'rain_overlay.png': 1689
  });
  const weatherTilePromises = new Map();

  let resource, gl, texture;
  let activeKey = null;
  let pendingContext = null;
  let lastMatch = null;
  let latestRequest = 0;
  const cachedImages = new Map();
  const loadingImages = new Map();
  const methods = ['log', 'info', 'debug', 'warn'];
  const originals = {};
  const startupConsoleMessages = [];
  let handleConsoleMessage = null;
  for (const method of methods) {
    originals[method] = console[method];
    console[method] = function (...args) {
      originals[method].apply(this, args);
      // Buffer only actual matchup signals, not arbitrary verbose logs.
      // Slow startup can otherwise fill the old 500-message buffer first.
      const message = args.filter(arg => typeof arg === 'string').join(' ');
      if (!/\[Field\] Match CID:|\[Field\] Bowl CID:|Team\s+\d+\s*@\s*Team\s+\d+/i.test(message)) return;
      if (handleConsoleMessage) {
        handleConsoleMessage(args);
      } else {
        startupConsoleMessages.push(args.slice());
        if (startupConsoleMessages.length > 96) startupConsoleMessages.shift();
      }
    };
  }

  // Each decoded 2048x2048 field atlas can occupy ~16 MB of RAM.
  // Bound the LRU cache so a long dynasty does not retain every opponent's atlas.
  // Each 2048x2048 decoded atlas is ~16 MB, before GPU copies. Retaining five
  // backgrounds on phones causes memory pressure after switching matchups.
  // Keep just the active/next field on mobile; desktop retains its 5-slot LRU.
  const mobileMemoryBudget =
    /Android|iPhone|iPad|iPod/i.test(window.navigator?.userAgent || '') ||
    (/Macintosh/i.test(window.navigator?.userAgent || '') &&
      (window.navigator?.maxTouchPoints || 0) > 1);
  function tightBudget() { return mobileMemoryBudget; }
  function isPostseasonVenue(cid) {
    const n = Number(cid);
    return (n >= 1000 && n <= 4001) || (n >= 5000 && n <= 7000) || n === 4100 || n === 8000;
  }

  // Weather needs the physical host before the asynchronous atlas upload.
  // The fixture announcement precedes controller creation. Ignore unmatched
  // announcements so a previous game's neutral site can't leak into this one.
  window.RBC27ScheduledStadiumUid = (away, home) => {
    if (!lastMatch || Number(lastMatch.away) !== away || Number(lastMatch.home) !== home) return home;
    const context = lastMatch.context;
    const cid = String(context?.cid || '');
    if (CONFERENCE_LEADER_FIELD_CIDS.has(cid)) return conferenceHost(away, home);
    if (context?.neutral || context?.category === 'cc' || isPostseasonVenue(cid)) return null;
    if (!cid && files.has('rivalry:' + [away, home].sort((a, b) => a - b).join(':'))) return null;
    return home;
  };

  function conferenceHost(away, home) {
    const leader = window.RBC27ConferenceTitleTopSeedUid?.(String(away), String(home));
    return leader != null && files.has(String(leader)) ? String(leader) : String(home);
  }

  async function loadFieldImage(image, url, retry = false) {
    const source = retry ? url + '?retry' : url;
    try {
      await new Promise((resolve, reject) => {
        image.onload = resolve;
        image.onerror = () => reject(new Error('Field image failed: ' + url));
        image.src = source;
        if (image.complete) {
          if (image.naturalWidth) resolve();
          else reject(new Error('Field image failed: ' + url));
        }
      });
      if (typeof image.decode === 'function') {
        try { await image.decode(); }
        catch (error) { if (!image.naturalWidth) throw error; }
      }
    } finally {
      image.onload = image.onerror = null;
    }
  }
  function imageUrl(file) {
    // Permit D2 and state-scoped high-school atlases, not arbitrary directories.
    const parts = (typeof file === 'string' ? file : '').split('/');
    if (parts[0] === 'tiles') {
      const flatTile = parts.length === 2 && /^[A-Za-z0-9][A-Za-z0-9 _.-]*\.png$/i.test(parts[1]);
      if ((!flatTile && parts.length < 3) || parts.length > 4 ||
          parts.some(part => !part || part === '.' || part === '..' || part.includes('\\')))
        throw new Error('Invalid standalone field filename: ' + file);
      return ROOT + parts.map(encodeURIComponent).join('/');
    }
    const highSchool = parts.length === 3 && parts[0] === 'highschool' && /^[a-z]{2}$/.test(parts[1]);
    if (!file || (!highSchool && (parts.length > 2 ||
        (parts.length === 2 && parts[0] !== 'd2'))) ||
        parts.some(part => !part || part === '.' || part === '..' || part.includes('\\'))) {
      throw new Error('Invalid field filename: ' + file);
    }
    return ROOT + parts.map(encodeURIComponent).join('/');
  }

  // Start each request without a fixed time limit: slow mobile downloads
  // must not be mistaken for a missing asset. Retry transient network failures.
  // The wide end-zone tiles are not shipped, but each team's small field image
  // is. Paint that team's color and name onto the generic turf.
  // Schools known for turf that isn't green.
  const TURF_COLORS = {'Boise State': '#0046ad', 'Eastern Washington': '#b10f2e', 'Eastern Michigan': '#7d8287'};
  let teamRows;
  // lookup.csv names each field's logo and second color.
  function teamArt(file) {
    teamRows ||= fetch('html5game/v2/lookup.csv').then(r => r.text()).then(text => new Map(
      text.split(/\r?\n/).map(line => line.split('\t')).filter(c => c[2])
        .map(c => [c[2], {uid: Number(c[0]), logo: c[4], color2: /^[0-9a-f]{6}$/i.test(c[8] || '') ? '#' + c[8] : '#fff'}])));
    teamRows.catch(() => { teamRows = undefined; });
    return teamRows.then(rows => rows.get(file), () => undefined);
  }

  // Team UID to conference UID, from the game's own college team table.
  let conferenceRows;
  function conferenceOf(uid) {
    conferenceRows ||= fetch('html5game/v2/Teams_CO.txt').then(r => r.text()).then(text => new Map(
      text.split(/\r?\n/).map(line => line.split('\t')).map(c => [Number(c[0]), Number(c[3])])));
    conferenceRows.catch(() => { conferenceRows = undefined; });
    return conferenceRows.then(rows => rows.get(uid));
  }

  // The stock field carries the game's own marks at both 30 yard lines and at
  // midfield. College fields show the home conference there instead.
  const STOCK_MARKS = [[401, 49], [401, 184], [901, 49], [901, 184]];
  async function paintConferenceMarks(ctx, art, hasTeamLogo) {
    let logo = null;
    try {
      await window.RBC27TeamCards?.conferenceReady;
      const path = art && window.RBC27TeamCards?.conferenceLogoPath(await conferenceOf(art.uid));
      if (path) {
        logo = new Image();
        await loadFieldImage(logo, 'html5game/logos/' + path);
      }
    } catch (error) {
      logo = null;
      console.warn('[Field] Conference logo unavailable', error);
    }
    // Cover a mark with the same columns of clear turf, which keeps the
    // stripes and yard lines continuous.
    const clear = (x, y, w, h) => ctx.drawImage(ctx.canvas, x - w / 2, y < 118 ? 66 : 140, w, h, x - w / 2, y - h / 2, w, h);
    if (hasTeamLogo) clear(651, 116, 72, 28);
    for (const [x, y] of STOCK_MARKS) {
      clear(x, y, 30, 26);
      if (!logo) continue;
      const scale = Math.min(34 / logo.naturalWidth, 24 / logo.naturalHeight);
      const w = Math.round(logo.naturalWidth * scale), h = Math.round(logo.naturalHeight * scale);
      ctx.drawImage(logo, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
    }
  }

  async function paintTeamTile(base, file) {
    const preview = new Image();
    await loadFieldImage(preview, imageUrl(file));
    const probe = document.createElement('canvas').getContext('2d');
    probe.drawImage(preview, 0, 0);
    const [r, g, b] = probe.getImageData(60, 4, 1, 1).data;
    const name = STANDALONE_FIELDS[file].split('/').pop().replace('.png', '').toUpperCase();
    const tile = document.createElement('canvas');
    tile.width = FIELD_TILE_WIDTH;
    tile.height = FIELD_TILE_HEIGHT;
    const ctx = tile.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(base, FIELD_TILE_X, FIRST_FIELD_ROW, tile.width, tile.height, 0, 0, tile.width, tile.height);
    const art = await teamArt(file);
    const school = STANDALONE_FIELDS[file].split('/').pop().replace('.png', '');
    const fieldY = LEFT_ENDZONE.y - FIRST_FIELD_ROW;
    const fieldX = LEFT_ENDZONE.x + LEFT_ENDZONE.w - FIELD_TILE_X;
    const fieldW = RIGHT_ENDZONE.x - FIELD_TILE_X - fieldX;
    if (TURF_COLORS[school]) {
      // "color" keeps the turf texture and the white lines, changing only hue.
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = TURF_COLORS[school];
      ctx.fillRect(fieldX, fieldY, fieldW, LEFT_ENDZONE.h);
      ctx.restore();
    }
    await paintConferenceMarks(ctx, art, !!(art && art.logo));
    let logo = null;
    if (art && art.logo) {
      try {
        logo = new Image();
        await loadFieldImage(logo, 'html5game/logos/' + art.logo.split('/').map(encodeURIComponent).join('/'));
      } catch (error) {
        console.warn('[Field] Logo unavailable for ' + school, error);
        logo = null;
      }
    }
    function mark(x, y, maxW, maxH) {
      const scale = Math.min(maxW / logo.naturalWidth, maxH / logo.naturalHeight);
      const w = Math.round(logo.naturalWidth * scale), h = Math.round(logo.naturalHeight * scale);
      ctx.drawImage(logo, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
    }
    if (logo) mark(fieldX + fieldW / 2, fieldY + LEFT_ENDZONE.h / 2, 120, 96);
    const trim = art ? art.color2 : '#fff';
    const light = r * 0.3 + g * 0.6 + b * 0.1 > 160;
    for (const [zone, turn] of [[LEFT_ENDZONE, -1], [RIGHT_ENDZONE, 1]]) {
      const x = zone.x - FIELD_TILE_X, y = zone.y - FIRST_FIELD_ROW;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, zone.w, zone.h);
      ctx.clip();
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, zone.w, zone.h);
      // Tonal diagonal stripes and a two-colour border.
      ctx.strokeStyle = light ? 'rgba(0,0,0,.08)' : 'rgba(255,255,255,.09)';
      ctx.lineWidth = 9;
      for (let d = -zone.w; d < zone.h + zone.w; d += 26) {
        ctx.beginPath();
        ctx.moveTo(x, y + d);
        ctx.lineTo(x + zone.w, y + d - zone.w);
        ctx.stroke();
      }
      ctx.strokeStyle = trim;
      ctx.lineWidth = 6;
      ctx.strokeRect(x + 4, y + 4, zone.w - 8, zone.h - 8);
      ctx.translate(x + zone.w / 2, y + zone.h / 2);
      ctx.rotate(turn * Math.PI / 2);
      // Rotated: the zone is now zone.h long and zone.w deep.
      if (logo) for (const end of [-1, 1]) mark(end * (zone.h / 2 - 23), 0, 28, 38);
      const room = logo ? zone.h - 78 : zone.h - 22;
      ctx.font = 'bold 34px "Arial Narrow", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Long names take two lines rather than being squeezed flat.
      const words = name.split(' ');
      const lines = words.length > 1 && ctx.measureText(name).width > room
        ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')]
        : [name];
      ctx.lineJoin = 'round';
      ctx.lineWidth = 5;
      ctx.strokeStyle = light ? '#fff' : '#111';
      ctx.fillStyle = light ? '#111' : '#fff';
      lines.forEach((line, i) => {
        const ly = (i - (lines.length - 1) / 2) * 32;
        ctx.strokeText(line, 0, ly, room);
        ctx.fillText(line, 0, ly, room);
      });
      ctx.restore();
    }
    return tile;
  }

  async function downloadFieldAtlas(file) {
    const url = imageUrl(file);
    let lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      const image = new Image();
      try {
        await loadFieldImage(image, url, attempt !== 0);
        // Pre-game requests may finish before GameMaker creates its GPU atlas.
        // Field replacements are 2048-square; validate without blocking on GL.
        const standalone = file.startsWith('tiles/');
        const expectedWidth = standalone ? FIELD_TILE_WIDTH : (resource?._C_1 || 2048);
        const expectedHeight = standalone ? FIELD_TILE_HEIGHT : (resource?._D_1 || 2048);
        if (image.naturalWidth !== expectedWidth ||
            image.naturalHeight !== expectedHeight)
          throw new Error(file + ' must be ' + expectedWidth + 'x' + expectedHeight);
        return image;
      } catch (error) {
        lastError = error;
        if (attempt === 0) console.warn('[Field] Retrying asset ' + file, error);
      }
    }
    throw lastError;
  }

  // Pending downloads are separate from decoded LRU images. Evicting a
  // pending Promise used to restart the same 2048px download on a later call.
  // Only the two shared, small overlays are retained, never composed
  // school/weather field images. Failed loads can retry on a later matchup.
  function loadWeatherTiles() {
    return Promise.all(Object.entries(WEATHER_TILE_ROWS).map(([file, row]) => {
      let pending = weatherTilePromises.get(file);
      if (!pending) {
        pending = downloadFieldAtlas('tiles/' + file).catch(error => {
          weatherTilePromises.delete(file);
          console.warn('[Field] Weather overlay unavailable: ' + file, error);
          return null;
        });
        weatherTilePromises.set(file, pending);
      }
      return pending.then(image => ({row, image}));
    }));
  }
  function sharedGenericAtlas() {
    // The runner's texture page 2 contains the same pixels as _basic.png.
    // Uploads only change the GPU copy. Reuse the source Image instead of
    // decoding and pinning a second 16 MiB surface throughout every match.
    if (original?.naturalWidth === 2048 && original.naturalHeight === 2048)
      return Promise.resolve(original);
    if (!sharedBasePromise) {
      sharedBasePromise = downloadFieldAtlas('_basic.png').catch(error => {
        sharedBasePromise = null;
        throw error;
      });
    }
    return sharedBasePromise;
  }
  // Standalone images are not kept in the decoded atlas LRU. Share concurrent
  // requests and hand the current prewarm result to the next match once.
  function fetchAtlas(file, warm = false) {
    if (file === '_basic.png' || file === HIGH_SCHOOL_ATLAS) return sharedGenericAtlas();
    const directTile = /^tiles\/(?:High School\/[A-Z]{2}\/)?[A-Za-z0-9][A-Za-z0-9 _().-]*\.png$/i.test(file);
    if (!directTile && !Object.prototype.hasOwnProperty.call(STANDALONE_FIELDS, file)) {
      // Generic and legacy high-school atlases remain supported; new custom
      // fields use the same standalone tile pipeline as college and venue art.
      if (file === HIGH_SCHOOL_ATLAS || /^highschool\/[a-z]{2}\//.test(file))
        return fetchLegacyAtlas(file);
      return Promise.reject(new Error('[Field] No standalone field mapping: ' + file));
    }
    if (warmTiles.has(file)) {
      const ready = warmTiles.get(file);
      if (!warm) warmTiles.delete(file);
      return ready;
    }
    let pending = pendingTiles.get(file);
    if (!pending) {
      pending = sharedGenericAtlas()
        .then(async base => ({base, tile: directTile
          ? await downloadFieldAtlas(file)
          : await paintTeamTile(base, file)}))
        .catch(error => {
          // The individual legacy atlases no longer ship. Let the match's
          // venue fallback choose the shared generic field; don't request a
          // deleted asset or report a failed tile as a successful prewarm.
          console.warn('[Field] Standalone field unavailable: ' + file, error);
          throw error;
        })
        .finally(() => {
          if (pendingTiles.get(file) === pending) pendingTiles.delete(file);
        });
      pendingTiles.set(file, pending);
    }
    if (warm) warmTiles.set(file, pending);
    return pending;
  }
  function fetchLegacyAtlas(file) {
    if (cachedImages.has(file)) {
      const image = cachedImages.get(file);
      cachedImages.delete(file);
      cachedImages.set(file, image);
      return Promise.resolve(image);
    }
    if (loadingImages.has(file)) return loadingImages.get(file);
    const loading = downloadFieldAtlas(file).then(image => {
      if (loadingImages.get(file) === loading) loadingImages.delete(file);
      cachedImages.delete(file);
      cachedImages.set(file, image);
      while (cachedImages.size > (tightBudget() ? 1 : 3))
        cachedImages.delete(cachedImages.keys().next().value);
      return image;
    }, error => {
      if (loadingImages.get(file) === loading) loadingImages.delete(file);
      throw error;
    });
    loadingImages.set(file, loading);
    return loading;
  }

  // An overlay is a 1300x237 transparent image, not a 2048x2048 atlas.
  let musicCityOverlayPromise;
  function fetchMusicCityOverlay() {
    if (!musicCityOverlayPromise) {
      musicCityOverlayPromise = (async () => {
        const image = new Image();
        const url = OVERLAY_ROOT + encodeURIComponent(MUSIC_CITY_OVERLAY);
        await loadFieldImage(image, url);
        if (image.naturalWidth !== 1300 || image.naturalHeight !== 237) {
          throw new Error('Music City overlay must be 1300x237 pixels');
        }
        return image;
      })().catch(error => {
        musicCityOverlayPromise = null;
        throw error;
      });
    }
    return musicCityOverlayPromise;
  }

  // Lazy-load small bowl assets, independently of the expensive 2048px atlas cache.
  const bowlImages = new Map();
  function maxBowlImages() { return mobileMemoryBudget ? 6 : 12; }
  function loadBowlImage(url, expectedWidth, expectedHeight) {
    if (!bowlImages.has(url)) {
      const promise = (async () => {
        const image = new Image();
        await loadFieldImage(image, url);
        if (expectedWidth && image.naturalWidth !== expectedWidth ||
            expectedHeight && image.naturalHeight !== expectedHeight) {
          throw new Error('Unexpected image dimensions: ' + url);
        }
        return image;
      })().catch(error => {
        bowlImages.delete(url);
        throw error;
      });
      bowlImages.set(url, promise);
    }
    const promise = bowlImages.get(url);
    bowlImages.delete(url);
    bowlImages.set(url, promise);
    while (bowlImages.size > maxBowlImages()) {
      bowlImages.delete(bowlImages.keys().next().value);
    }
    return promise;
  }
  function loadBowlOverlay(name, width, height) {
    return loadBowlImage(OVERLAY_ROOT + encodeURIComponent(name), width, height);
  }

  // Home games use the host's full field. The Super Bowl gets NFL midfield art.
  // Other neutral games keep the generic atlas and its original crop.
  async function franchiseTile(venue) {
    const {home,away,neutral,midfield} = venue;
    if (!neutral) return loadBowlImage(PRO_ROOT+'Fields/'+home.name+'_Standard.png',
      FIELD_TILE_WIDTH,FIELD_TILE_HEIGHT);
    const endzone = team => loadBowlImage(PRO_ROOT+'Endzones/'+team.conference+'/'+team.name+'.png',
      LEFT_ENDZONE.w,LEFT_ENDZONE.h);
    const [turf,left,right,logo] = await Promise.all([
      midfield ? loadBowlImage(PRO_ROOT+'Fields/_Field.png',FIELD_TILE_WIDTH,FIELD_TILE_HEIGHT)
               : fetchAtlas(HIGH_SCHOOL_ATLAS),
      endzone(home),endzone(away),
      midfield ? loadBowlImage(PRO_ROOT+'Midfield/'+midfield+'.png',96,96).catch(error => {
        console.warn('[Field] Missing championship logo',error);
        return null;
      }) : null
    ]);
    const tile = document.createElement('canvas');
    tile.width = FIELD_TILE_WIDTH;
    tile.height = FIELD_TILE_HEIGHT;
    const ctx = tile.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    if (midfield) ctx.drawImage(turf,0,0);
    else ctx.drawImage(turf,FIELD_TILE_X,FIRST_FIELD_ROW,tile.width,tile.height,0,0,tile.width,tile.height);
    // _Field.png has goal lines at x=150 and 1150, one pixel left of the atlas crop.
    const leftX = midfield ? 50 : LEFT_ENDZONE.x-FIELD_TILE_X;
    const rightX = midfield ? 1151 : RIGHT_ENDZONE.x-FIELD_TILE_X;
    // Both neutral templates have college hashes. Move each three-row strip
    // inward and extend the adjoining turf to it, before drawing the logo.
    // This only edits the new tile, never the shared high school atlas.
    const [top,bottom] = window.RBC27FranchiseMatch.hashRows;
    const topGap = top - 85, bottomGap = 146 - bottom;
    const x = leftX + LEFT_ENDZONE.w;
    const strip = (src,dest,h) => ctx.drawImage(tile,x,src,1000,h,x,dest,1000,h);
    strip(85,top,3);
    strip(146,bottom,3);
    strip(85-topGap,85,topGap);
    strip(149,bottom+3,bottomGap);
    // Both files face right. Rotate the home wordmark 180 degrees, not a mirror.
    ctx.save();
    ctx.translate(leftX+LEFT_ENDZONE.w,LEFT_ENDZONE.y-FIRST_FIELD_ROW+LEFT_ENDZONE.h);
    ctx.rotate(Math.PI);
    ctx.drawImage(left,0,0);
    ctx.restore();
    ctx.drawImage(right,rightX,RIGHT_ENDZONE.y-FIRST_FIELD_ROW);
    if (logo) {
      const x = tile.width/2;
      const y = LEFT_ENDZONE.y+LEFT_ENDZONE.h/2-FIRST_FIELD_ROW;
      ctx.drawImage(logo,Math.floor(x-logo.naturalWidth/2),Math.floor(y-logo.naturalHeight/2));
    }
    return tile;
  }
  const proFieldKey=v=>'pro|'+v.away.uid+'|'+v.home.uid+'|'+v.neutral+'|'+(v.midfield || '');
  window.RBC27FranchiseArt = {
    tile:franchiseTile,
    preload:venue=>Promise.all([sharedGenericAtlas(),franchiseTile(venue),loadWeatherTiles()]),
    badge:icon=>loadBowlImage(PRO_ROOT+'Playoff_Icons/'+icon+'.png'),
    logo:stem=>loadBowlImage(PRO_ROOT+'NFL%20Logos/'+encodeURIComponent(stem)+'.png',104,104),
    scorebug:part=>loadBowlImage(PRO_ROOT+'NFL%20Scorebugs/ESPN/'+encodeURIComponent(part),1078,115)
  };

  // The runner can replace its atlas/GL context during long loading
  // transitions. Never upload into a stale GPU texture handle.
  function refreshGpuAtlas() {
    const nextResource = typeof _F4 !== 'undefined' ? _F4?.[2]?._N8 : undefined;
    // getContext creates the context on first use. Let GameMaker request
    // its pixel-art settings before we look up the existing GL handle.
    const nextTexture = nextResource?._ck1;
    if (!nextResource?.Image || !nextResource._C_1 || !nextResource._D_1 || !nextTexture) return false;
    const canvas = document.querySelector('canvas');
    const nextGl = canvas && (canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl'));
    if (!nextGl || !nextGl.isTexture(nextTexture)) return false;
    resource = nextResource;
    gl = nextGl;
    texture = nextTexture;
    return true;
  }

  // Compose weather from the completed clear design, including venue
  // endzones. Upload only the two native weather slots, not a second atlas.
  function uploadWeatherTiles(source, layers) {
    if (!layers || !layers.some(layer => layer.image)) return;
    const canvas = document.createElement('canvas');
    canvas.width = FIELD_TILE_WIDTH;
    canvas.height = FIELD_TILE_HEIGHT;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    try {
      for (const {row, image} of layers) {
        if (!image) continue;
        ctx.clearRect(0, 0, FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT);
        if (source.tile) ctx.drawImage(source.tile, 0, 0);
        else ctx.drawImage(source, FIELD_TILE_X, FIRST_FIELD_ROW,
          FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT, 0, 0, FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT);
        ctx.drawImage(image, 0, 0);
        // The shared snow art clears lanes over college hashes. Remap just
        // the snow between the numbers, leaving the pro turf and logos fixed.
        if (source.proRows && row === WEATHER_TILE_ROWS['snow_overlay.png']) {
          const [top,bottom] = source.proRows;
          // Preserve the five-row cleared strips around each mark.
          const bands = [70,84,89,145,150,164];
          const targets = [70,top-1,top+4,bottom-1,bottom+4,164];
          ctx.drawImage(source.tile,151,70,999,94,151,70,999,94);
          for (let i = 0; i < bands.length-1; i++) {
            ctx.drawImage(image,151,bands[i],999,bands[i+1]-bands[i],
              151,targets[i],999,targets[i+1]-targets[i]);
          }
        }
        gl.texSubImage2D(gl.TEXTURE_2D, 0, FIELD_TILE_X, row, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
      }
    } finally {
      canvas.width = canvas.height = 1;
    }
  }
  // Only change the pixels. Preserve GameMaker's WebGL state.
  function uploadAtlas(source, weatherLayers) {
    if (!refreshGpuAtlas())
      throw new Error('GameMaker field texture unavailable during upload');
    const binding = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
    const premultiply = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    const alignment = gl.getParameter(gl.UNPACK_ALIGNMENT);
    try {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      const wasGeneric = genericTexture === texture && genericGl === gl;
      genericTexture = genericGl = null;
      if (source.tile) {
        // Initialize the shared non-field pixels once per GPU texture.
        if (!wasGeneric)
          gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source.base);
        // The game can choose any of these slots (including postseason).
        // Every slot gets the same exported design; engine weather remains.
        for (const row of OVERLAY_FIELD_ROWS)
          gl.texSubImage2D(gl.TEXTURE_2D, 0, FIELD_TILE_X, row, gl.RGBA, gl.UNSIGNED_BYTE, source.tile);
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
      }
      uploadWeatherTiles(source, weatherLayers);
      const error = gl.getError();
      if (error !== gl.NO_ERROR) throw new Error('WebGL error ' + error);
      if (source.tile) { genericTexture = texture; genericGl = gl; }
      if (tightBudget()) cachedImages.clear();
    } finally {
      gl.bindTexture(gl.TEXTURE_2D, binding);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, alignment);
    }
  }

  // Load TSV mapping before GameMaker texture becomes available.
  const response = await fetch(LOOKUP);
  if (!response.ok) throw new Error('[Field] Could not load ' + LOOKUP);
  const lines = (await response.text()).replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  const headers = lines.shift().split('\t').map(s => s.trim().toLowerCase());
  const uidCol = headers.indexOf('uid');
  const fileCol = headers.indexOf('file');
  if (uidCol < 0 || fileCol < 0) throw new Error('[Field] lookup.csv needs uid and file columns');
  const styleCol = headers.indexOf('style');
  const endzoneCol = headers.indexOf('endzone');
  const colorCol = headers.indexOf('color');
  const color2Col = headers.indexOf('color2');
  if (colorCol < 0 || color2Col < 0) {
    throw new Error('[Field] lookup.csv needs color and color2 columns');
  }
  const rows = new Map(lines.map(line => line.split('\t'))
    .filter(row => row[uidCol]?.trim())
    .map(row => [row[uidCol].trim(), row]));
  const files = new Map(Array.from(rows, ([uid, row]) => [uid, row[fileCol]?.trim()])
    .filter(([, file]) => Boolean(file)));
  // Prewarm the artwork actually needed by this fixture. Regular home
  // matches use one atlas, while bowls warm the venue and their much smaller
  // endzone/round overlays instead of two unrelated 2048px team atlases.
  // All requests share the same bounded caches used during live play.
  let lastPregameSignature = '';
  let lastPregamePromise = Promise.resolve([]);
  let original = null, atlasWidth = 0, atlasHeight = 0;
  let preparedAtlas = null;
  let compositionBuffer = null;
  let previewBuffer = null;
  // Explicit exhibition choices take priority over automatic rivalries.
  // Keep competition IDs local to the art renderer, not the game schedule.
  function exhibitionArtChoice(context) {
    if (context?.previewBowl) return null;
    const explicit = context && Object.prototype.hasOwnProperty.call(context,'onlineVenue');
    const online = window.RBC27H2HGameplay?.active;
    if (!explicit && !online && (context?.cid || typeof window.RBC27ExhibitionVenue !== 'function')) return null;
    const value = explicit ? context.onlineVenue : null;
    const picked = explicit ? (value && value !== 'home' ? {uid:value,neutral:!/^\d+$/.test(String(value))} : null) : window.RBC27ExhibitionVenue?.();
    const key = picked && String(picked.uid);
    return key && files.has(key) ? {key, neutral: !!picked.neutral,
      cid: key.startsWith('bowl:') ? key.slice(5) : ''} : null;
  }
  // Rivalry venues have finished regular-season field tiles, unlike the bowl
  // atlases whose ordinary tiles can contain a placeholder school.
  function usesExhibitionPostseasonSlot(picked) {
    return Boolean(picked?.neutral && picked.key !== CFPA_VENUE && picked.key !== 'bowl:8000' &&
      picked.key !== 'rivalry:50:96' && picked.key !== 'rivalry:61:64' &&
      picked.key !== 'rivalry:141:142');
  }
  window.RBC27PreloadMatchArt = function (awayUid, homeUid, context) {
    const away = String(awayUid ?? '').trim();
    const home = String(homeUid ?? '').trim();
    if (!/^\d+$/.test(away) || !/^\d+$/.test(home)) return Promise.resolve([]);
    // Both college and high-school fields share the same weather overlays.
    void loadWeatherTiles();
    const proVenue = window.RBC27FranchiseMatch?.field(away,home);
    if (proVenue) return Promise.allSettled([sharedGenericAtlas(),franchiseTile(proVenue)]);
    const hs = window.RBC27HighSchools?.fieldTeam(home);
    if (hs && window.RBC27HighSchoolFields) {
      const key = 'hs-prewarm|' + window.RBC27HighSchoolFields.signature(hs);
      if (lastPregameSignature === key) return lastPregamePromise;
      lastPregameSignature = key;
      warmTiles.clear();
      preparedAtlas = null;
      releaseCompositionBuffers();
      const art = window.RBC27HighSchoolFields;
      const generated = () => Promise.allSettled([fetchAtlas(HIGH_SCHOOL_ATLAS),art.ready()]);
      lastPregamePromise = art.replacement(hs).then(async file => {
        if (file) {
          try { await fetchAtlas(file,true); return [{status:'fulfilled'}]; }
          catch (error) { console.warn('[Field] High-school replacement prewarm failed',error); }
        }
        return (await generated()).map(r =>
          r.status === 'fulfilled' ? {status:'fulfilled'} : {status:'rejected',reason:String(r.reason)});
      });
      return lastPregamePromise;
    }
    const picked = exhibitionArtChoice(context);
    if(context?.onlineVenue && context.onlineVenue !== 'home' && !picked)
      return Promise.reject(new Error('[Field] Unknown online venue '+context.onlineVenue));
    const cid = picked?.cid || (context?.cid == null ? '' : String(context.cid));
    const category = context?.category || '';
    const neutral = picked ? picked.neutral : Boolean(context?.neutral);
    const rivalryPair = [Number(away), Number(home)].sort((a, b) => a - b);
    const rivalry = 'rivalry:' + rivalryPair.join(':');
    const rivalryKey = !picked && !cid && files.has(rivalry) ? rivalry : null;
    const isFcsStitched = FCS_STITCHED_BOWLS.has(cid);
    const hostedTitle = !picked && CONFERENCE_LEADER_FIELD_CIDS.has(cid);
    const isConferenceField = hostedTitle || (!picked && cid === MAC_CHAMPIONSHIP_CID);
    const isVenue = picked ? picked.neutral : neutral || category === 'cc' || isPostseasonVenue(cid) || Boolean(rivalryKey) ||
      isFcsStitched || isConferenceField;
    const venue = picked?.key || (cid && isVenue && 'bowl:' + cid !== CFPA_VENUE && files.has('bowl:' + cid) ?
      'bowl:' + cid : rivalryKey);
    const style = isFcsStitched ? 1 : venue && !/^\d+$/.test(venue) ? lookupStyle(venue) : 1;
    const leader = hostedTitle &&
      typeof window.RBC27ConferenceTitleTopSeedUid === 'function' ?
      window.RBC27ConferenceTitleTopSeedUid(away, home) : null;
    const seedFile = leader != null ? files.get(String(leader)) : null;
    const baseFile = hostedTitle ? (seedFile || files.get(home)) :
      (venue && files.get(venue)) ||
      (isVenue && files.get('neutral')) || files.get(home);
    const isCfpa = picked?.key === CFPA_VENUE;
    const isFbsBowl = isCfpa || (cid && ((Number(cid) >= 1000 && Number(cid) < 4000) ||
      (Number(cid) >= 5000 && Number(cid) < 6000)));
    const key = [away, home, cid, category, neutral, venue || '',
      seedFile || '', ...(usesExhibitionPostseasonSlot(picked) ? ['exhibition-postseason'] : [])].join('|');
    if (key === lastPregameSignature) return lastPregamePromise;
    lastPregameSignature = key;
      warmTiles.clear();
    preparedAtlas = null;
    releaseCompositionBuffers();
    const names = [baseFile];
    // Only stitched venues require the home/away 2048px atlas endzones.
    if (isVenue && !isConferenceField && style !== 2 && style !== 3 &&
        !isFbsBowl) names.push(files.get(home), files.get(away));
    const unique = Array.from(new Set(names.filter(Boolean)));
    const tasks = unique.map(file => fetchAtlas(file, true));
    const extras = new Map();
    function preloadExtra(name, promise) {
      extras.set(name, tasks.length);
      tasks.push(promise);
    }
    if (isVenue && isFbsBowl && (style === 1 || style === 4)) {
      if (ROSE_BOWL_CIDS.has(cid))
        preloadExtra('rose', loadBowlOverlay(ROSE_BOWL_OVERLAY, 1300, 237));
      if (isCfpa || CFP_NY6_BOWLS.has(cid) || CFP_NATIONAL_TITLES.has(cid))
        preloadExtra('cfp', loadBowlOverlay(CFP_LOGO_OVERLAY, 30, 40));
      if (CFP_QUARTER_FINAL_CIDS.has(cid) || CFP_SEMIFINAL_CIDS.has(cid))
        preloadExtra('round', loadCfpRoundOverlay(cid));
      preloadExtra('homeEndzone', fetchTeamBowlEndzone(home, 'home'));
      preloadExtra('awayEndzone', fetchTeamBowlEndzone(away, 'away'));
    } else if (isVenue && style === 3) {
      preloadExtra('musicCity', fetchMusicCityOverlay());
    }
    lastPregamePromise = Promise.allSettled(tasks).then(results => {
      const ready = results.filter(result => result.status === 'fulfilled').length;
      console.info('[Field] Pregame art ready', ready, '/', tasks.length,
        'for', away, '@', home);
      // Build complex fields on the uniform screen, not on the kickoff frame.
      // All three source atlases are still available in these settled results,
      // even when the mobile 2-entry LRU has already evicted one.
      if (!tightBudget() && key === lastPregameSignature && original &&
          isVenue && !isConferenceField && style !== 2 &&
          results.length && results.every(result => result.status === 'fulfilled')) {
        const images = new Map(unique.map((file, index) => [file, results[index].value]));
        const base = images.get(baseFile);
        const extra = name => extras.has(name) ? results[extras.get(name)].value : null;
        try {
          let prepared = null;
          if (style === 3) {
            prepared = createMusicCityAtlas(base, extra('musicCity'), home, away);
          } else if (isFbsBowl && (style === 1 || style === 4)) {
            const nationalTitle = CFP_NATIONAL_TITLES.has(cid);
            const showCfpLogo = isCfpa || nationalTitle || CFP_NY6_BOWLS.has(cid);
            prepared = createBowlAtlas(base, extra('rose'), extra('round'),
              extra('homeEndzone'), extra('awayEndzone'), extra('cfp'),
              home, away, nationalTitle, showCfpLogo, isCfpa);
          } else if (!isFbsBowl) {
            prepared = createNeutralAtlas(base,
              images.get(files.get(home)) || null,
              images.get(files.get(away)) || null);
          }
          if (prepared) {
            const fieldUid = hostedTitle ?
              (leader != null && files.has(String(leader)) ? String(leader) : home) : null;
            const backgroundKey = fieldUid ||
              (venue && files.has(venue) ? venue :
                isVenue && files.has('neutral') ? 'neutral' : home);
            const signature = [away, home, cid, isVenue, backgroundKey, style,
              ...(usesExhibitionPostseasonSlot(picked) ? ['exhibition-postseason'] : []), 'normal'].join('|');
            if (key === lastPregameSignature && activeKey !== signature)
              preparedAtlas = { signature, canvas: prepared };
          }
        } catch (error) {
          console.warn('[Field] Pregame composition deferred to match load:', error);
        }
      }
      // Returning full allSettled results pinned up to three 16 MB images
      // for the entire uniform-screen lifetime. Expose only light statuses.
      return results.map(result => result.status === 'fulfilled' ?
        { status: 'fulfilled' } :
        { status: 'rejected', reason: String(result.reason) });
    });
    return lastPregamePromise;
  };
  window.RBC27FieldPreloadStatus = () => ({
    matchup: lastPregameSignature, cached: cachedImages.size,
    loading: loadingImages.size,
    prepared: preparedAtlas?.signature || null, active: activeKey
  });
  // Hold online loading screens until the correct native stadium texture
  // has actually completed its GPU upload, not just its image download.
  window.RBC27FieldMatchReady = (awayUid,homeUid,venue) => {
    const away=String(awayUid),home=String(homeUid);
    const nfl=window.RBC27H2HGameplay?.nflVenue;
    if(nfl)return window.RBC27FranchiseMatch.field(away,home)===nfl && activeKey===proFieldKey(nfl);
    return !!lastMatch && String(lastMatch.away)===away &&
      String(lastMatch.home)===home &&
      String(activeKey||"").startsWith(away+"|"+home+"|") &&
      String(activeKey).endsWith("|normal") &&
      (!venue || venue==="home" || String(activeKey).split("|")[4]===String(venue));
  };
  // Exhibition normally announces the teams through the GameMaker console.
  // Online's H/H initialization can omit that announcement: explicitly apply
  // the known matchup once the real match room is live instead of waiting
  // indefinitely for a log line that never arrives.
  window.RBC27EnsureOnlineMatchField = async (awayUid,homeUid,venue) => {
    const away=String(awayUid),home=String(homeUid);
    const nfl=window.RBC27H2HGameplay?.nflVenue;
    if (!/^\d+$/.test(away) || !/^\d+$/.test(home) ||
        (nfl ? window.RBC27FranchiseMatch.field(away,home)!==nfl : !files.has(away) || !files.has(home))) {
      throw new Error('[Field] Online match has invalid team field mapping '+away+' @ '+home);
    }
    if(window.RBC27FieldMatchReady(away,home,venue))return true;
    // Keep a matching native log's context; H/H league games use a regular
    // host stadium when the engine did not announce any neutral-site CID.
    const context=venue && venue !== 'home' ? {onlineVenue:venue} :
      lastMatch && String(lastMatch.away)===away &&
      String(lastMatch.home)===home ? lastMatch.context : {onlineVenue:'home'};
    lastMatch={away,home,context,retries:0};
    const request=++latestRequest;
    await applyMatch(away,home,context,request);
    return window.RBC27FieldMatchReady(away,home,venue);
  };


  // Empty style retains legacy neutral behavior (style 1). Style 2 skips
  // all endzone replacement; 3 uses Music City masks; 4 currently equals 1.
  function lookupStyle(key) {
    const value = styleCol >= 0 ? rows.get(key)?.[styleCol]?.trim() : '';
    return /^[1-4]$/.test(value || '') ? Number(value) : 1;
  }

  function parseColor(value) {
    const code = (value || '').trim().replace(/^[$#]/, '');
    return /^[a-f0-9]{6}$/i.test(code) ? '#' + code.toUpperCase() : null;
  }

  // Team-specific colors for special overlays: color = magenta mask,
  // color2 = green mask. These are always read from lookup.csv.
  function teamColors(uid) {
    const row = rows.get(uid);
    const primary = row ? parseColor(row[colorCol]) : null;
    const secondary = row ? parseColor(row[color2Col]) : null;
    if (!primary || !secondary) {
      console.warn('[Field] Missing color/color2 for UID ' + uid +
        '; using white for missing values.');
    }
    return { primary: primary || '#FFFFFF', secondary: secondary || '#FFFFFF' };
  }

  function bowlEndzoneName(uid) {
    const value = endzoneCol >= 0 ? rows.get(uid)?.[endzoneCol]?.trim() : '';
    return /^[A-Z0-9]+_ez_bowl\.png$/.test(value || '') ? value : null;
  }

  async function fetchTeamBowlEndzone(uid, role) {
    const file = bowlEndzoneName(uid);
    if (!file) {
      console.warn('[Field] No bowl endzone asset for ' + role + ' UID ' + uid);
      return null;
    }
    try {
      return await loadBowlImage(ENDZONE_ROOT + encodeURIComponent(file), null, 40);
    } catch (error) {
      console.warn('[Field] Failed bowl endzone ' + file + ':', error);
      return null;
    }
  }

  // Keep matchup messages buffered throughout slow GameMaker boot. A
  // 30-second deadline previously disabled all field changes permanently.
  let nextProgressLog = Date.now() + 30000;
  while (!refreshGpuAtlas()) {
    if (Date.now() >= nextProgressLog) {
      originals.info.call(console, '[Field] Still waiting for GameMaker atlas; field switching remains queued.');
      nextProgressLog = Date.now() + 30000;
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  console.log('[Field] GameMaker field texture is ready.');

  // GameMaker keeps the decoded atlas Image for the whole session, and
  // texSubImage2D only changes the GPU copy. Draw from that Image instead of
  // holding a second 2048x2048 canvas copy (~16 MB on phones).
  original = resource.Image;
  // Drop the pre-boot fallback if an early preview requested it.
  if (original.naturalWidth === 2048 && original.naturalHeight === 2048) sharedBasePromise = null;
  atlasWidth = resource._C_1;
  atlasHeight = resource._D_1;

  // A single reusable composition canvas avoids allocating a new 16 MB
  // backing store (and later garbage-collecting it) on each field change.
  // The preview has its own canvas so drawing a preview never overwrites
  // the source atlas while it is being copied.
  function releaseCompositionBuffers() {
    if (preparedAtlas) return;
    if (compositionBuffer) {
      compositionBuffer.width = compositionBuffer.height = 1;
      compositionBuffer = null;
    }
    if (previewBuffer) {
      previewBuffer.width = previewBuffer.height = 1;
      previewBuffer = null;
    }
  }
  function reusableAtlas(preview = false) {
    // Every new composition reuses the pixels, invalidating any earlier
    // pregame result that pointed at this buffer.
    if (!preview) preparedAtlas = null;
    let canvas = preview ? previewBuffer : compositionBuffer;
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = atlasWidth;
      canvas.height = atlasHeight;
      if (preview) previewBuffer = canvas;
      else compositionBuffer = canvas;
    }
    return canvas;
  }
  function resetAtlas(canvas, background) {
    const ctx = canvas.getContext('2d');
    ctx.globalAlpha = 1;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // 'copy' replaces transparent pixels as well, preventing old masks and
    // art from surviving into the new field's transparent regions.
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(background.tile ? background.base : background, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    if (background.tile) {
      ctx.imageSmoothingEnabled = false;
      for (const row of OVERLAY_FIELD_ROWS) {
        ctx.clearRect(FIELD_TILE_X, row, FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT);
        ctx.drawImage(background.tile, FIELD_TILE_X, row);
      }
    }
    return ctx;
  }

  // The home team supplies the LEFT slot and the away team the RIGHT slot.
  // Keep source and destination rows aligned for the five team-field variants.
  // Separately copy the REGULAR field artwork to the bowl/championship slot:
  // that slot is located at y=1481 rather than within the five regular rows.
  function overlayEndzone(targetCtx, sourceImage, rect) {
    if (sourceImage.tile) {
      // Standalone school designs are field 1, cropped at x=1.
      for (const row of OVERLAY_FIELD_ROWS) {
        targetCtx.drawImage(sourceImage.tile,
          rect.x - FIELD_TILE_X, rect.y - FIRST_FIELD_ROW, rect.w, rect.h,
          rect.x, rect.y + row - FIRST_FIELD_ROW, rect.w, rect.h);
      }
      return;
    }
    for (const row of FIELD_ROWS) {
      const y = rect.y + row - FIRST_FIELD_ROW;
      targetCtx.drawImage(
        sourceImage, rect.x, y, rect.w, rect.h,
        rect.x, y, rect.w, rect.h
      );
    }

    // Source: x=52/1153, y=277..445 on the team's normal field.
    // Destination: same x, y=1481..1649 on the neutral championship field.
    targetCtx.drawImage(
      sourceImage, rect.x, rect.y, rect.w, rect.h,
      rect.x, CHAMPIONSHIP_ENDZONE_Y, rect.w, rect.h
    );
  }

  function createNeutralAtlas(background, homeImage, awayImage) {
    const composed = reusableAtlas();
    const ctx = resetAtlas(composed, background);
    if (homeImage) overlayEndzone(ctx, homeImage, LEFT_ENDZONE);
    if (awayImage) overlayEndzone(ctx, awayImage, RIGHT_ENDZONE);
    return composed;
  }

  // Recolor exact magenta with lookup color and exact green with lookup color2.
  // The left half belongs to the
  // home team, the right half to the away team. All other pixels stay clear.
  function createMusicCityAtlas(background, overlayImage, homeUid, awayUid) {
    const composed = reusableAtlas();
    const ctx = resetAtlas(composed, background);

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = overlayImage.naturalWidth;
    maskCanvas.height = overlayImage.naturalHeight;
    const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
    maskCtx.drawImage(overlayImage, 0, 0);
    const pixels = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    const home = teamColors(homeUid);
    const away = teamColors(awayUid);
    function rgb(hex) {
      return [parseInt(hex.slice(1, 3), 16),
              parseInt(hex.slice(3, 5), 16),
              parseInt(hex.slice(5, 7), 16)];
    }
    const palettes = [
      { pink: rgb(home.primary), green: rgb(home.secondary) },
      { pink: rgb(away.primary), green: rgb(away.secondary) }
    ];
    const data = pixels.data;
    for (let y = 0; y < maskCanvas.height; y++) {
      for (let x = 0; x < maskCanvas.width; x++) {
        const i = (y * maskCanvas.width + x) * 4;
        if (!data[i + 3]) continue;
        const pink = data[i] === 255 && data[i + 1] === 0 && data[i + 2] === 255;
        const green = data[i] === 0 && data[i + 1] === 255 && data[i + 2] === 0;
        if (!pink && !green) continue;
        const color = palettes[x < maskCanvas.width / 2 ? 0 : 1][pink ? 'pink' : 'green'];
        data[i] = color[0];
        data[i + 1] = color[1];
        data[i + 2] = color[2];
      }
    }
    maskCtx.putImageData(pixels, 0, 0);
    // Keep all atlas field variants coherent, including the separate bowl
    // field at y=1448 whose endzones start at y=1481.
    for (const y of OVERLAY_FIELD_ROWS) ctx.drawImage(maskCanvas, 0, y);
    return composed;
  }

  // New bowl overlays have opaque green #17C823 for HOME and magenta #BA07AA
  // for AWAY. Unlike Music City these are NOT secondary team colors.
  function colorizeBowlMask(image, homeUid, awayUid) {
    const tile = document.createElement('canvas');
    tile.width = image.naturalWidth;
    tile.height = image.naturalHeight;
    const context = tile.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, tile.width, tile.height);
    const home = teamColors(homeUid).primary;
    const away = teamColors(awayUid).primary;
    const rgb = hex => [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
    const homeRgb = rgb(home);
    const awayRgb = rgb(away);
    for (let i = 0; i < pixels.data.length; i += 4) {
      if (pixels.data[i + 3] === 0) continue;
      const r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2];
      const target = r === 23 && g === 200 && b === 35 ? homeRgb :
        r === 186 && g === 7 && b === 170 ? awayRgb : null;
      if (!target) continue;
      pixels.data[i] = target[0];
      pixels.data[i + 1] = target[1];
      pixels.data[i + 2] = target[2];
      pixels.data[i + 3] = 255;
    }
    context.putImageData(pixels, 0, 0);
    return tile;
  }


  // Shrink long team lettering without discarding whole source columns.
  // High-quality sampling retains thin borders; snap back to the original
  // opaque palette to avoid translucent/blurred intermediate colors.
  const bowlLogoRasterCache = new WeakMap();
  function rasterizeBowlLogo(image, targetLength, targetWidth, direction) {
    const length = Math.max(1, Math.round(targetLength));
    const width = Math.max(1, Math.round(targetWidth));
    const cacheKey = length + ':' + width + ':' + direction;
    let imageCache = bowlLogoRasterCache.get(image);
    if (!imageCache) {
      imageCache = new Map();
      bowlLogoRasterCache.set(image, imageCache);
    }
    if (imageCache.has(cacheKey)) return imageCache.get(cacheKey);

    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = image.naturalWidth;
    sourceCanvas.height = image.naturalHeight;
    const originalCtx = sourceCanvas.getContext('2d', { willReadFrequently: true });
    originalCtx.imageSmoothingEnabled = false;
    originalCtx.drawImage(image, 0, 0);
    const sourcePixels = originalCtx.getImageData(
      0, 0, sourceCanvas.width, sourceCanvas.height).data;
    const palette = new Map();
    for (let i = 0; i < sourcePixels.length; i += 4) {
      if (sourcePixels[i + 3] < 16) continue;
      const color = (sourcePixels[i] << 16) |
        (sourcePixels[i + 1] << 8) | sourcePixels[i + 2];
      if (!palette.has(color)) palette.set(color, [
        sourcePixels[i], sourcePixels[i + 1], sourcePixels[i + 2]
      ]);
    }
    const colors = [...palette.values()];

    // Resize before rotating. This also keeps the lettering around 40px
    // across the endzone instead of reducing it to a skinny 12-16px strip.
    const reduced = document.createElement('canvas');
    reduced.width = length;
    reduced.height = width;
    const reducedCtx = reduced.getContext('2d', { willReadFrequently: true });
    reducedCtx.imageSmoothingEnabled = true;
    reducedCtx.imageSmoothingQuality = 'high';
    reducedCtx.drawImage(image, 0, 0, length, width);
    const reducedPixels = reducedCtx.getImageData(0, 0, length, width);
    const pixels = reducedPixels.data;
    for (let p = 0; p < pixels.length; p += 4) {
      if (pixels[p + 3] < 24 || colors.length === 0) {
        pixels[p + 3] = 0;
        continue;
      }
      let chosen = colors[0];
      let nearest = Infinity;
      for (const rgb of colors) {
        const dr = pixels[p] - rgb[0];
        const dg = pixels[p + 1] - rgb[1];
        const db = pixels[p + 2] - rgb[2];
        const distance = dr * dr + dg * dg + db * db;
        if (distance < nearest) {
          nearest = distance;
          chosen = rgb;
        }
      }
      pixels[p] = chosen[0];
      pixels[p + 1] = chosen[1];
      pixels[p + 2] = chosen[2];
      pixels[p + 3] = 255;
    }

    // Rotate by addressing pixels directly, not by a fractional canvas
    // transform that can remove another outline column.
    const rotated = document.createElement('canvas');
    rotated.width = width;
    rotated.height = length;
    const rotatedCtx = rotated.getContext('2d', { willReadFrequently: true });
    const rotatedPixels = rotatedCtx.getImageData(0, 0, width, length);
    for (let x = 0; x < length; ++x) {
      for (let y = 0; y < width; ++y) {
        const from = (y * length + x) * 4;
        const rx = direction > 0 ? width - 1 - y : y;
        const ry = direction > 0 ? x : length - 1 - x;
        const to = (ry * width + rx) * 4;
        for (let channel = 0; channel < 4; ++channel) {
          rotatedPixels.data[to + channel] = pixels[from + channel];
        }
      }
    }
    rotatedCtx.putImageData(rotatedPixels, 0, 0);
    imageCache.set(cacheKey, rotated);
    return rotated;
  }

  function stampBowlEndzone(ctx, rect, image, cfpLogo, showCfpLogo, direction) {
    const edge = 3;
    const gap = 4;
    const cfpLength = showCfpLogo && cfpLogo ? CFP_BADGE_LENGTH : 0;
    const teamLength = image ? Math.max(1, rect.h - 2 * edge -
      cfpLength - (cfpLength ? gap : 0)) : 0;
    const total = teamLength + cfpLength + (image && cfpLength ? gap : 0);
    let y = Math.round(rect.y + (rect.h - total) / 2);
    const centerX = rect.x + Math.floor(rect.w / 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
    ctx.clip();
    ctx.imageSmoothingEnabled = false;
    if (image) {
      const logo = rasterizeBowlLogo(image, teamLength,
        Math.min(image.naturalHeight, rect.w - 2 * edge), direction);
      ctx.drawImage(logo, Math.round(centerX - logo.width / 2), y);
      y += teamLength + (cfpLength ? gap : 0);
    }
    if (cfpLength) {
      const badge = rasterizeBowlLogo(cfpLogo, cfpLength,
        Math.min(CFP_BADGE_WIDTH, rect.w - 2 * edge), direction);
      ctx.drawImage(badge, Math.round(centerX - badge.width / 2), y);
    }
    ctx.restore();
  }


  // FBS bowl field atlases now contain the home/away placeholder colors
  // DIRECTLY in their own endzone pixels, so each venue retains its native
  // endzone outline instead of receiving a fixed-size mask.
  // Only visit the six field tile regions; leave unrelated atlas sprites alone.
  function recolorBowlFieldPixels(ctx, homeUid, awayUid, blackEndzones = false) {
    const primaryRgb = hex => [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
    // The CFP title uses the SAME exact-mask recolor as other FBS bowls,
    // but maps both team placeholders to black. Preserve the atlas art,
    // markings and venue-specific endzone shapes around those pixels.
    const homeRgb = blackEndzones ? [0, 0, 0] : primaryRgb(teamColors(homeUid).primary);
    const awayRgb = blackEndzones ? [0, 0, 0] : primaryRgb(teamColors(awayUid).primary);
    for (const fieldRow of OVERLAY_FIELD_ROWS) {
      const tile = ctx.getImageData(0, fieldRow, FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT);
      const pixels = tile.data;
      let changed = false;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i + 3] === 0) continue;
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        const color = r === 23 && g === 200 && b === 35 ? homeRgb :
          r === 186 && g === 7 && b === 170 ? awayRgb : null;
        if (!color) continue;
        pixels[i] = color[0];
        pixels[i + 1] = color[1];
        pixels[i + 2] = color[2];
        changed = true;
      }
      if (changed) ctx.putImageData(tile, 0, fieldRow);
    }
  }


  // The CFP's separate quarterfinal/semifinal artwork is painted into the
  // atlas, not rendered as a screen overlay. Missing optional art does not
  // replace the venue with a fallback or hide the normal team endzones.
  async function loadCfpRoundOverlay(cid) {
    const key = String(cid);
    const names = CFP_QUARTER_FINAL_CIDS.has(key) ?
      [CFP_QUARTER_FINAL_OVERLAY] :
      CFP_SEMIFINAL_CIDS.has(key) ? CFP_SEMIFINAL_OVERLAYS : [];
    for (const name of names) {
      let image;
      try {
        image = await loadBowlOverlay(name);
      } catch (error) {
        continue;
      }
      const tile = image.naturalWidth === FIELD_TILE_WIDTH &&
        image.naturalHeight === FIELD_TILE_HEIGHT;
      const atlas = image.naturalWidth === atlasWidth &&
        image.naturalHeight === atlasHeight;
      if (!tile && !atlas) {
        console.warn('[Field] CFP round overlay ' + name +
          ' must be 1300x237 (field tile) or ' +
          atlasWidth + 'x' + atlasHeight + ' (full atlas)');
        return null;
      }
      return image;
    }
    if (names.length) console.warn('[Field] No CFP round overlay for CID ' + cid +
      '; add html5game/fields/overlays/' + names[0]);
    return null;
  }

  function createBowlAtlas(background, roseImage, roundImage, homeImage,
                           awayImage, cfpImage, homeUid, awayUid, isNationalTitle,
                           showCfpLogo, regularCfpa = false) {
    const composed = reusableAtlas();
    const ctx = resetAtlas(composed, background);
    ctx.imageSmoothingEnabled = false;
    // Recolor only the colored placeholder pixels already in the venue atlas.
    // For CFP title games both placeholders become black, preserving the
    // original endzone geometry instead of painting a rectangular block.
    if (!regularCfpa) recolorBowlFieldPixels(ctx, homeUid, awayUid, isNationalTitle);
    const rose = roseImage ? colorizeBowlMask(roseImage, homeUid, awayUid) : null;
    const roundIsAtlas = Boolean(roundImage && roundImage.naturalWidth === atlasWidth &&
      roundImage.naturalHeight === atlasHeight);
    if (roundIsAtlas) ctx.drawImage(roundImage, 0, 0);
    for (const fieldRow of (regularCfpa ? FIELD_ROWS : OVERLAY_FIELD_ROWS)) {
      if (rose) ctx.drawImage(rose, BOWL_ENDZONE_X_OFFSET, fieldRow);
      if (roundImage && !roundIsAtlas) ctx.drawImage(roundImage, 0, fieldRow);
      for (const [rect, image, direction] of [
        [LEFT_ENDZONE, homeImage, -1], [RIGHT_ENDZONE, awayImage, 1]
      ]) {
        const actual = {
          x: rect.x + BOWL_ENDZONE_X_OFFSET,
          y: rect.y + fieldRow - FIRST_FIELD_ROW,
          w: rect.w, h: rect.h
        };
        // CFPA ships blank grass endzones rather than the FBS exact-color masks.
        // Fill only their interior; keep the custom sidelines and field markings.
        if (regularCfpa) {
          ctx.fillStyle = teamColors(direction === -1 ? homeUid : awayUid).primary;
          ctx.fillRect(actual.x, actual.y, actual.w - 1, actual.h);
        }
        stampBowlEndzone(ctx, actual, image, cfpImage, showCfpLogo, direction);
      }
    }
    return composed;
  }

  // Exhibition uses the ordinary field sprites even when a neutral venue is
  // selected. Copy the completed postseason tile into every regular slot so
  // the venue's placeholder school art never appears, in any field condition.
  // The console bowl preview uses this same display transformation.
  function makeBowlPreviewAtlas(source) {
    if (source.tile) return source; // already stamped into every native slot
    const preview = reusableAtlas(true);
    const ctx = resetAtlas(preview, source);
    ctx.imageSmoothingEnabled = false;
    for (const row of FIELD_ROWS) {
      ctx.drawImage(source,
        0, CHAMPIONSHIP_FIELD_ROW, FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT,
        0, row, FIELD_TILE_WIDTH, FIELD_TILE_HEIGHT);
    }
    return preview;
  }

  async function loadMapped(file, key, request, weatherLayers) {
    try {
      const img = await fetchAtlas(file);
      if (request !== latestRequest) return null;
      uploadAtlas(img, weatherLayers);
      activeKey = key;
      console.log(`[Field] ${key} → ${file}`);
      return true;
    } catch (error) {
      console.error(`[Field] Failed to load ${file}`, error);
      return false;
    }
  }

  async function applyMatch(awayUid, homeUid, context, request) {
    // Pro fixtures use temporary exhibition teams. Resolve their art before
    // the school fallback and discard late results after exit or a new match.
    const franchise = window.RBC27FranchiseMatch;
    const venue = franchise?.field(awayUid,homeUid);
    if (venue) {
      const key = proFieldKey(venue);
      if (activeKey === key) return;
      const current = () => request === latestRequest && franchise.field(awayUid,homeUid) === venue;
      try {
        const [base,tile,weather] = await Promise.all([
          sharedGenericAtlas(),franchiseTile(venue),loadWeatherTiles()
        ]);
        if (!current()) return;
        uploadAtlas({base,tile,proRows:franchise.hashRows},weather);
        activeKey = key;
        return;
      } catch (error) {
        if (!current()) return;
        console.warn('[Field] Franchise artwork unavailable, using generated field',error);
      }
    }
    // High schools use the home team's mapped standalone tile or legacy atlas; otherwise
    // generate the home school's endzones and midfield on the shared atlas.
    if (window.RBC27HighSchools && window.RBC27HighSchools.active()) {
      const team = window.RBC27HighSchools.fieldTeam(homeUid);
      const art = window.RBC27HighSchoolFields;
      const key = String(awayUid)+'|'+String(homeUid)+'|hs|'+(team && art?art.signature(team):'generic')+'|normal';
      preparedAtlas = null;
      const weatherLayers = await loadWeatherTiles();
      if (request !== latestRequest) return;
      try {
        if (!team || !art) throw new Error('High school team or field module unavailable');
        const file = await art.replacement(team);
        if (request !== latestRequest) return;
        if (file) {
          const customKey = key+'|'+file;
          if (activeKey === customKey) return;
          const loaded = await loadMapped(file,customKey,request,weatherLayers);
          if (request !== latestRequest || loaded) return;
          console.warn('[Field] High-school replacement failed; generating '+team.name);
        }
        if (activeKey === key) return;
        const [base] = await Promise.all([fetchAtlas(HIGH_SCHOOL_ATLAS),art.ready()]);
        if (request !== latestRequest) return;
        const composed = reusableAtlas();
        const ctx = resetAtlas(composed,base);
        // Bowl-style geometry, preserving the existing surrounding atlas art.
        art.decorate(ctx,team,{left:LEFT_ENDZONE,right:RIGHT_ENDZONE,
          firstRow:FIRST_FIELD_ROW,bowlRow:CHAMPIONSHIP_FIELD_ROW,rows:OVERLAY_FIELD_ROWS});
        uploadAtlas(composed, weatherLayers);
        activeKey = key;
        console.info('[Field] Generated high school field for '+team.name);
      } catch (error) {
        if (request !== latestRequest) return;
        console.warn('[Field] High school field generation failed; using generic field',error);
        const loaded = await loadMapped(HIGH_SCHOOL_ATLAS,key+'|fallback',request,weatherLayers);
        if (loaded === false && request === latestRequest && original) {
          uploadAtlas(original, weatherLayers);activeKey=key+'|fallback';
        }
      } finally {
        if (request === latestRequest) releaseCompositionBuffers();
      }
      return;
    }
    const picked = exhibitionArtChoice(context);
    const cid = picked?.cid || context?.cid || null;
    const category = context?.category || '';
    const neutral = picked ? picked.neutral : Boolean(context?.neutral);
    const previewBowl = Boolean(context?.previewBowl);
    const exhibitionPostseason = usesExhibitionPostseasonSlot(picked);
    const displayAtlas = source => (previewBowl || exhibitionPostseason) ? makeBowlPreviewAtlas(source) : source;

    // Regular-season neutral-site rivalry overrides, regardless of home/away
    // order. A real bowl/championship CID takes priority over rivalry artwork.
    const rivalryPair = [Number(awayUid), Number(homeUid)].sort((a, b) => a - b);
    const possibleRivalryKey = `rivalry:${rivalryPair[0]}:${rivalryPair[1]}`;
    // A user-selected venue is resolved by the same rule as pregame warming.
    const venueKey = picked?.key || null;
    const rivalryKey = !venueKey && !cid && files.has(possibleRivalryKey) ? possibleRivalryKey : null;

    const isFcsStitchedBowl = FCS_STITCHED_BOWLS.has(String(cid));
    const isSeededConferenceTitle = !picked && CONFERENCE_LEADER_FIELD_CIDS.has(String(cid));
    const isMacChampionship = !picked && String(cid) === MAC_CHAMPIONSHIP_CID;
    const useUnalteredConferenceField = isSeededConferenceTitle || isMacChampionship;
    const isVenueGame = picked ? picked.neutral : neutral || category === 'cc' || isPostseasonVenue(cid) || Boolean(rivalryKey) ||
      isFcsStitchedBowl || useUnalteredConferenceField;
    const competitionKey = cid && isVenueGame && `bowl:${cid}` !== CFPA_VENUE ? `bowl:${cid}` : null;
    const preferredKey = venueKey || competitionKey || rivalryKey;
    const style = isFcsStitchedBowl ? 1 : preferredKey && !/^\d+$/.test(preferredKey) ? lookupStyle(preferredKey) : 1;
    const specificFile = preferredKey ? files.get(preferredKey) : null;
    // Conference championship teams are not always shown in seed order.
    // Look up the top team from live league standings when available.
    const fieldUid = isSeededConferenceTitle ? conferenceHost(awayUid, homeUid) : null;
    const backgroundKey = venueKey || fieldUid ||
      (specificFile ? preferredKey :
        isVenueGame && files.has('neutral') ? 'neutral' : homeUid);
    const signature = [awayUid, homeUid, cid || '', isVenueGame, backgroundKey, style,
      ...(exhibitionPostseason ? ['exhibition-postseason'] : []), previewBowl ? 'preview' : 'normal'].join('|');
    if (signature === activeKey) { warmTiles.clear(); return; }
    const weatherLayers = await loadWeatherTiles();
    if (request !== latestRequest) return;
    const uploadMatchAtlas = source => uploadAtlas(source, weatherLayers);

    // The uniform screen may already have built the exact venue atlas.
    // One GPU upload replaces three downloads and a CPU recolor/stitch pass.
    if (!previewBowl && preparedAtlas?.signature === signature) {
      try {
        uploadMatchAtlas(displayAtlas(preparedAtlas.canvas));
        preparedAtlas = null;
        releaseCompositionBuffers();
        activeKey = signature;
        warmTiles.clear();
        console.info('[Field] Applied precomposed pregame field for', awayUid, '@', homeUid);
        return;
      } catch (error) {
        console.warn('[Field] Pregame atlas upload deferred; retrying normal path:', error);
      }
    }

    preparedAtlas = null;
    try {
      let background;
      let usedKey = null;
      let usedFile = null;
      // A missing or broken specific venue texture must not break the match.
      // For neutral games, prefer the shared neutral background over the
      // home-team field, so both custom endzones remain at a neutral venue.
      const candidates = [venueKey, fieldUid, preferredKey, isVenueGame ? 'neutral' : null, homeUid]
        .filter((key, i, list) => key && files.has(key) && list.indexOf(key) === i);
      for (const key of candidates) {
        const file = files.get(key);
        try {
          background = await fetchAtlas(file);
          usedKey = key;
          usedFile = file;
          break;
        } catch (error) {
          console.warn(`[Field] Venue texture ${key} (${file}) unavailable; trying next option.`, error);
        }
      }
      if (!background) {
        background = original;
        usedKey = 'original';
        usedFile = 'original GameMaker atlas';
      }
      if (request !== latestRequest) return;

      if (!isVenueGame) {
        uploadMatchAtlas(displayAtlas(background));
        activeKey = signature;
        console.log(`[Field] Home field ${homeUid} → ${usedFile}`);
        return;
      }

      if (useUnalteredConferenceField) {
        // MAC's built-in endzones and the six top-seed-hosted conference
        // championship fields stay completely untouched: no team endzone
        // sprites, copying, overlays or recoloring.
        uploadMatchAtlas(displayAtlas(background));
        activeKey = signature;
        console.log('[Field] Conference title ' + cid + ': field ' + usedFile +
          (isSeededConferenceTitle ? ' (standings #1 team ' + fieldUid + ')' :
            ' (MAC championship artwork)') + ', no endzone overlays');
        return;
      }

      if (style === 2) {
        // Venue artwork already contains the complete end zones.
        uploadMatchAtlas(displayAtlas(background));
        activeKey = signature;
        console.log(`[Field] Venue ${preferredKey || 'neutral'}: ${usedFile}, style 2 (unmodified endzones)`);
        return;
      }

      if (style === 3) {
        try {
          const overlay = await fetchMusicCityOverlay();
          if (request !== latestRequest) return;
          const composed = createMusicCityAtlas(background, overlay, homeUid, awayUid);
          uploadMatchAtlas(displayAtlas(composed));
          activeKey = signature;
          console.log(`[Field] Venue CID ${cid || 'none'}: ${usedFile}, style 3 (Music City team-color overlay), home ${homeUid}, away ${awayUid}`);
        } catch (error) {
          if (request !== latestRequest) return;
          console.error('[Field] Music City overlay unavailable, showing original venue texture:', error);
          uploadMatchAtlas(displayAtlas(background));
          activeKey = signature;
        }
        return;
      }

      // All FBS bowls use their dedicated 40px artwork, not stitched atlases.
      // CFP NY6 venues show both logos with team-colored endzones; only the
      // CFP national title game uses black endzones.
      // FCS Championship 4000 and Celebration Bowl 4001 both stay on the
      // original stitched-team-atlas system below.
      const bowlNumber = Number(cid);
      const isCfpa = picked?.key === CFPA_VENUE;
    const isFbsBowl = isCfpa || (cid && ((bowlNumber >= 1000 && bowlNumber < 4000) ||
        (bowlNumber >= 5000 && bowlNumber < 6000)));
      if (isFbsBowl && (style === 1 || style === 4)) {
        const nationalTitle = CFP_NATIONAL_TITLES.has(String(cid));
        const isRose = ROSE_BOWL_CIDS.has(String(cid));
        const showCfpLogo = isCfpa || nationalTitle || CFP_NY6_BOWLS.has(String(cid));
        try {
          const [roseImage, roundImage, cfpImage, homeImage, awayImage] = await Promise.all([
            isRose ? loadBowlOverlay(ROSE_BOWL_OVERLAY, 1300, 237) : Promise.resolve(null),
            loadCfpRoundOverlay(cid),
            showCfpLogo ? loadBowlOverlay(CFP_LOGO_OVERLAY, 30, 40) : Promise.resolve(null),
            fetchTeamBowlEndzone(homeUid, 'home'),
            fetchTeamBowlEndzone(awayUid, 'away')
          ]);
          if (request !== latestRequest) return;
          const composed = createBowlAtlas(background, roseImage, roundImage, homeImage,
            awayImage, cfpImage, homeUid, awayUid, nationalTitle, showCfpLogo, isCfpa);
          uploadMatchAtlas(displayAtlas(composed));
          activeKey = signature;
          console.log('[Field] FBS bowl CID ' + cid + ': ' + usedFile +
            ', team endzone assets, ' + (nationalTitle ? 'black CFP national title' :
              isRose ? 'Rose Bowl sideline overlay and field recolor' : 'field texture recolored directly') +
            (roundImage ? ', CFP round overlay baked in' : ''));
        } catch (error) {
          if (request !== latestRequest) return;
          console.error('[Field] FBS bowl artwork unavailable; showing venue background:', error);
          uploadMatchAtlas(displayAtlas(background));
          activeKey = signature;
        }
        return;
      }

      // FCS championship / Celebration Bowl and other neutral-site games
      // retain the original copy-from-team-field compositor.
      const loadEndzone = async (uid, role) => {
        const teamFile = files.get(uid);
        if (!teamFile) {
          console.warn(`[Field] No ${role} team texture for UID ${uid}; leaving base endzone.`);
          return null;
        }
        try {
          return await fetchAtlas(teamFile);
        } catch (error) {
          console.warn(`[Field] ${role} endzone unavailable for UID ${uid}:`, error);
          return null;
        }
      };
      const [homeImage, awayImage] = await Promise.all([
        loadEndzone(homeUid, 'home'), loadEndzone(awayUid, 'away')
      ]);
      if (request !== latestRequest) return;

      const composed = createNeutralAtlas(background, homeImage, awayImage);
      uploadMatchAtlas(displayAtlas(composed));
      activeKey = signature;
      console.log(`[Field] Neutral CID ${cid || 'none'}: ${usedKey} (${usedFile}), ` +
        `home endzone UID ${homeUid} (${homeImage ? files.get(homeUid) : 'unavailable'}), ` +
        `away endzone UID ${awayUid} (${awayImage ? files.get(awayUid) : 'unavailable'}), ` +
        `style ${style}, championship endzones at y=${CHAMPIONSHIP_ENDZONE_Y}`);
    } catch (error) {
      if (request !== latestRequest) return;
      console.error('[Field] Match atlas failed; scheduling recovery.', error);
      activeKey = null;
      // Preserve the intended field if WebGL temporarily disappears or an
      // asset upload is interrupted. A newer matchup cancels this retry.
      if (lastMatch) {
        const current = lastMatch;
        current.retries++;
        // Do not give up after three failures: slow devices can temporarily
        // lose their WebGL atlas during scene transitions. Only the latest
        // matchup may retry, and back off to avoid hammering bad assets.
        const retryDelay = Math.min(15000, 1200 * Math.min(current.retries, 10));
        setTimeout(() => {
          if (request !== latestRequest || lastMatch !== current) return;
          const next = ++latestRequest;
          void applyMatch(current.away,current.home,current.context,next);
        }, retryDelay);
      }
    } finally {
      // GPU upload copies the pixels synchronously; no full-size scratch
      // canvases need to survive the match. Never clear a newer prewarm.
      if (request === latestRequest) {
        warmTiles.clear();
        releaseCompositionBuffers();
      }
    }
  }

  // Process messages captured before GameMaker finished initializing.
  handleConsoleMessage = function (args) {
    const message = args.filter(arg => typeof arg === 'string').join(' ');
    const matchContext = message.match(/\[Field\] Match CID:\s*(\d+|none);\s*Neutral:\s*(true|false);\s*Category:\s*([^\s;]*)/i);
    if (matchContext) {
      pendingContext = {
        cid: matchContext[1].toLowerCase() === 'none' ? null : matchContext[1],
        neutral: matchContext[2].toLowerCase() === 'true',
        category: matchContext[3].toLowerCase()
      };
      return;
    }
    const oldBowl = message.match(/\[Field\] Bowl CID:\s*(\d+|none)\b/i);
    if (oldBowl) {
      if (!pendingContext) pendingContext = {
        cid: oldBowl[1].toLowerCase() === 'none' ? null : oldBowl[1],
        neutral: oldBowl[1].toLowerCase() !== 'none',
        category: 'b'
      };
      return;
    }
    const match = message.match(/Team\s+(\d+)\s*@\s*Team\s+(\d+)/i);
    if (!match) return;
    const context = pendingContext;
    pendingContext = null;
    lastMatch = {away:match[1],home:match[2],context:context,retries:0};
    const request = ++latestRequest;
    void applyMatch(match[1], match[2], context, request);
  };
  for (const args of startupConsoleMessages) handleConsoleMessage(args);
  startupConsoleMessages.length = 0;

  // In any live regular-season game, force a bowl preview in the visible
  // field sprite without advancing the schedule or changing game state.
  // Example: await window.forceBowlField(1000, 141, 142)
  // Arguments are bowl CID, away team UID, home team UID.
  bootstrap.impl = async (cid, awayUid, homeUid) => {
    const id = String(cid ?? '').trim();
    const away = String(awayUid ?? '').trim();
    const home = String(homeUid ?? '').trim();
    if (!/^\d+$/.test(id) || !rows.has('bowl:' + id) ||
        !/^\d+$/.test(away) || !/^\d+$/.test(home) ||
        !rows.has(away) || !rows.has(home)) {
      console.error('[Field] Invalid bowl/team IDs; example: forceBowlField(1000, 141, 142)');
      return false;
    }
    pendingContext = null;
    const context = { cid: id, neutral: true, category: 'b', previewBowl: true };
    lastMatch = {away:away,home:home,context:context,retries:0};
    const request = ++latestRequest;
    await applyMatch(away, home,context,request);
    const success = request === latestRequest && Boolean(activeKey?.endsWith('|preview'));
    if (success) console.info('[Field] Bowl preview active for CID ' + id +
      '. Restore with restoreOriginalFieldAtlas().');
    return success;
  };

  window.restoreOriginalFieldAtlas = () => {
    ++latestRequest;
    pendingContext = null;
    lastMatch = null;
    activeKey = null;
    preparedAtlas = null;
    lastPregameSignature = '';
    releaseCompositionBuffers();
    cachedImages.clear();
    warmTiles.clear();
    bowlImages.clear();
    uploadAtlas(original);
    console.log('[Field] Original atlas restored');
  };

  // A context restoration or runner atlas recreation invalidates earlier
  // pixel uploads. Check sparsely (not each frame) and reapply only on change.
  setInterval(() => {
    if (!lastMatch) return;
    const oldTexture = texture, oldGl = gl;
    if (!refreshGpuAtlas()) return;
    if (texture !== oldTexture || gl !== oldGl) {
      const current = lastMatch;
      current.retries = 0;
      activeKey = null;
      const request = ++latestRequest;
      void applyMatch(current.away,current.home,current.context,request);
    }
  }, 2000);

  bootstrap.phase = 'ready';
  bootstrap.resolve(true);
  console.log(`[Field] Watching matchup messages; ${files.size} file mappings loaded.`);
})().catch(error => {
  const state = window.__RBCFieldBootstrap;
  if (state) {
    state.phase = 'error';
    state.error = error instanceof Error ? error.message : String(error);
    state.resolve(false);
  }
  // A failed initialization must not permanently block a corrected reload.
  window.__RBCFieldSwitcherLoaded = false;
  console.error('[Field] Field switcher initialization failed:', error);
});
