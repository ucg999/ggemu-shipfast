(()=>{'use strict';window.MaryPace={holdDelay(ms,amount=0){return amount>=10?0:ms<800?300:ms<1600?180:ms<2800?80:ms<4000?20:0;},holdPulse(amount){return amount>=10?[34,34]:[80,40];}};})();
