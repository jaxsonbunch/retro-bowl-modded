/* The native CPU power-bar stage checks rounded equality with a random
 * target. Some kicker increments skip that rounded value on every cycle.
 * Honor a target crossing too, without touching punts or field goals.
 * Split out of html5game/v2/special-teams-ai.js (Dec 2026 cleanup); code unchanged.
 */
(function(root) {
  'use strict';
  if(!root || root.__rbc27KickoffPowerGuard)return;
  var originalUpdate=root.gml_Script_s_update_ball_fieldgoal;
  if(typeof originalUpdate!=='function')return;
  var recovered=0;
  function controller() {
    if(!root.GetWithArray||!root.YYASSET_REF)return null;
    try {
      var arr=root.GetWithArray(root.YYASSET_REF(0x69));
      if(Array.isArray(arr))return arr[0]||null;
      if(arr&&typeof arr==='object')
        for(var k in arr)if(Object.prototype.hasOwnProperty.call(arr,k))return arr[k];
    }catch(_){}
    return null;
  }
  root.gml_Script_s_update_ball_fieldgoal=function(ball,other) {
    var cont=controller();
    var nativeKickoff=!!(cont&&ball&&!cont.rbLivePunt&&
      Number(cont.gmlstate)===2&&Number(cont.gmldown)===99&&
      Number(cont.gmlkicking)===3&&Number(ball.gmlstate)===0);
    if(!nativeKickoff)return originalUpdate.apply(this,arguments);
    var target=Number(ball.gmlcpu_kickpow);
    if(!Number.isFinite(target)||target<20||target>55) {
      target=48;
      ball.gmlcpu_kickpow=target;
    }
    var previousPower=Number(ball.gmlkickpow);
    var result=originalUpdate.apply(this,arguments);
    var currentPower=Number(ball.gmlkickpow);
    if(Number(ball.gmlstate)===0&&Number.isFinite(previousPower)&&
       Number.isFinite(currentPower)&&currentPower>previousPower&&
       previousPower<=target&&currentPower>=target) {
      ball.gmlstate=1;recovered++;
      console.info('[RBC27 kickoff] CPU power-bar target overshoot recovered');
    }
    return result;
  };
  var scripts=root.JSON_game&&root.JSON_game.Scripts;
  if(Array.isArray(scripts))
    for(var i=0;i<scripts.length;i++)
      if(scripts[i]===originalUpdate)
        scripts[i]=root.gml_Script_s_update_ball_fieldgoal;
  root.__rbc27KickoffPowerGuard=true;
  root.RBC27KickoffPowerGuard={debug:function(){return {recovered:recovered};}};
  console.info('[RBC27 kickoff] Native CPU kick release guard installed');
})(typeof window!=='undefined'?window:null);
