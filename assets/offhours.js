/* 24/7 ON-CHAIN & OFF-HOURS MARKET WATCH (HYPERLIQUID READ-ONLY) */
(function(){
"use strict";

var API_URL="https://api.hyperliquid.xyz/info";
var SNAPSHOT_RAW_URL="https://raw.githubusercontent.com/mokmok222/mokmok222.github.io/data-live/offhours_live.json";
var SNAPSHOT_API_URL="https://api.github.com/repos/mokmok222/mokmok222.github.io/contents/offhours_live.json?ref=data-live";
var REFRESH_MS=30000;
var THIN_VOL_USD=1000000;
var WIDE_SPREAD_PCT=0.15;

/* Verified NYSE full-day holiday calendar (2026-2027, America/New_York) */
var NYSE_HOLIDAYS={
  "2026-12-25":"圣诞节",
  "2027-01-01":"元旦",
  "2027-01-18":"马丁路德金纪念日",
  "2027-02-15":"总统日",
  "2027-03-26":"耶稣受难日",
  "2027-05-31":"阵亡将士纪念日",
  "2027-06-18":"六月节调休",
  "2027-07-05":"独立日调休",
  "2027-09-06":"劳工节",
  "2027-11-25":"感恩节",
  "2027-12-24":"圣诞节调休"
};

var MACRO_ITEMS=[
  {id:"SP500",dex:"xyz",coin:"xyz:SP500",label:"标普 500",unit:"pts",dec:2,baseKey:"macro:spx",note:"CTA 长线门槛 7,159"},
  {id:"NDX100",dex:"xyz",coin:"xyz:XYZ100",label:"纳指 100 代理",unit:"pts",dec:1,baseKey:"oh:NDX",note:"对标 ^NDX"},
  {id:"WTI",dex:"xyz",coin:"xyz:CL",label:"WTI 原油",unit:"$",dec:2,baseKey:"macro:wti",note:"纽约轻质原油"},
  {id:"BRENT",dex:"xyz",coin:"xyz:BRENTOIL",label:"布伦特原油",unit:"$",dec:2,baseKey:"macro:brent",note:"北海布伦特"},
  {id:"GOLD",dex:"xyz",coin:"xyz:GOLD",label:"黄金",unit:"$",dec:2,baseKey:"oh:GOLD",note:"对标 COMEX 金期"},
  {id:"SILVER",dex:"xyz",coin:"xyz:SILVER",label:"白银",unit:"$",dec:2,baseKey:"oh:SILVER",note:"对标 COMEX 银期"},
  {id:"COPPER",dex:"xyz",coin:"xyz:COPPER",label:"铜",unit:"$",dec:3,baseKey:"oh:COPPER",note:"对标精炼铜期货"},
  {id:"TLT",dex:"xyz",coin:"xyz:TLT",label:"20+年美债 ETF",unit:"$",dec:2,baseKey:"oh:TLT",note:"长端利率温度计"},
  {id:"BTC",dex:"",coin:"BTC",label:"比特币",unit:"$",dec:0,baseKey:"oh:BTC",note:"对应 IBIT 跳空参考"},
  {id:"JPY",dex:"xyz",coin:"xyz:JPY",label:"美元／日元",unit:"",dec:2,baseKey:"macro:usdjpy",note:"套息交易风向"},
  {id:"EUR",dex:"xyz",coin:"xyz:EUR",label:"欧元／美元",unit:"",dec:4,baseKey:"oh:EUR",note:"美元强弱镜像"}
];

var EQUITY_ITEMS=[
  /* Magnificent 7 */
  {tick:"NVDA",dex:"xyz",coin:"xyz:NVDA",name:"英伟达",group:"mag7",groupLabel:"科技七巨头",baseKey:"extra:NVDA",sub:"AI 算力核心"},
  {tick:"AAPL",dex:"xyz",coin:"xyz:AAPL",name:"苹果",group:"mag7",groupLabel:"科技七巨头",baseKey:"oh:AAPL",sub:"大盘权重锚"},
  {tick:"MSFT",dex:"xyz",coin:"xyz:MSFT",name:"微软",group:"mag7",groupLabel:"科技七巨头",baseKey:"oh:MSFT",sub:"云与企业软件"},
  {tick:"GOOGL",dex:"xyz",coin:"xyz:GOOGL",name:"谷歌",group:"mag7",groupLabel:"科技七巨头",baseKey:"oh:GOOGL",fallbackBase:"radar:GOOG",sub:"TPU 现金流甲方 · 关注狙击区"},
  {tick:"AMZN",dex:"xyz",coin:"xyz:AMZN",name:"亚马逊",group:"mag7",groupLabel:"科技七巨头",baseKey:"oh:AMZN",sub:"AWS 与消费"},
  {tick:"META",dex:"xyz",coin:"xyz:META",name:"Meta",group:"mag7",groupLabel:"科技七巨头",baseKey:"oh:META",sub:"广告与 AI 资本开支"},
  {tick:"TSLA",dex:"xyz",coin:"xyz:TSLA",name:"特斯拉",group:"mag7",groupLabel:"科技七巨头",baseKey:"oh:TSLA",sub:"高弹性情绪指标"},

  /* Semiconductors & 3x ETFs */
  {tick:"SKHY",dex:"xyz",coin:"xyz:SKHY",name:"SK 海力士 ADS",group:"semi",groupLabel:"半导体与 3× ETF",baseKey:"oh:SKHY",sub:"美股 Nasdaq ADS（韩股折美元合约为 xyz:SKHX）"},
  {tick:"MU",dex:"xyz",coin:"xyz:MU",name:"美光科技",group:"semi",groupLabel:"半导体与 3× ETF",baseKey:"oh:MU",sub:"HBM 与存储周期"},
  {tick:"TSM",dex:"xyz",coin:"xyz:TSM",name:"台积电",group:"semi",groupLabel:"半导体与 3× ETF",baseKey:"radar:TSM",sub:"CoWoS 物理代工咽喉"},
  {tick:"SOXL",dex:"xyz",coin:"xyz:SOXL",name:"半导体 3× 做多",group:"semi",groupLabel:"半导体与 3× ETF",baseKey:"oh:SOXL",sub:"3 倍杠杆 ETF 情绪镜像"},
  {tick:"SOXS",dex:"xyz",coin:"xyz:SOXS",name:"半导体 3× 做空",group:"semi",groupLabel:"半导体与 3× ETF",baseKey:"oh:SOXS",sub:"3 倍反向 ETF 情绪镜像"},

  /* Active Position Underlying & Watchlist */
  {tick:"ANT",dex:"xyz",coin:"xyz:ANT",name:"Anthropic",group:"watch",groupLabel:"持仓底层与猎物池",baseKey:"radar:ANT",sub:"实盘 ANTD（-2×）底层 · 硬止损 $175",isHoldingUnderlying:true},
  {tick:"SPCX",dex:"xyz",coin:"xyz:SPCX",name:"SpaceX",group:"watch",groupLabel:"持仓底层与猎物池",baseKey:"oh:SPCX",sub:"太空板块 · 参考狙击区 $130–$140"},
  {tick:"RKLB",dex:"xyz",coin:"xyz:RKLB",name:"Rocket Lab",group:"watch",groupLabel:"持仓底层与猎物池",baseKey:"radar:RKLB",sub:"太空运力咽喉 · 狙击区 $50–$56"},
  {tick:"CRCL",dex:"xyz",coin:"xyz:CRCL",name:"Circle",group:"watch",groupLabel:"持仓底层与猎物池",baseKey:"radar:CRCL",sub:"稳定币龙头 · 狙击区 $45–$50"},
  {tick:"COIN",dex:"xyz",coin:"xyz:COIN",name:"Coinbase",group:"watch",groupLabel:"持仓底层与猎物池",baseKey:"extra:COIN",sub:"合规加密交易平台"},
  {tick:"MSTR",dex:"xyz",coin:"xyz:MSTR",name:"Strategy",group:"watch",groupLabel:"持仓底层与猎物池",baseKey:"radar:MSTR",sub:"BTC 杠杆财库代理"},
  {tick:"HOOD",dex:"xyz",coin:"xyz:HOOD",name:"Robinhood",group:"watch",groupLabel:"持仓底层与猎物池",baseKey:"extra:HOOD",sub:"零售交易与链上化"},
  {tick:"STRC",dex:"xyz",coin:"xyz:STRC",name:"Strategy 优先股",group:"watch",groupLabel:"持仓底层与猎物池",baseKey:"oh:STRC",sub:"参考狙击区 $86.50–$88.50"}
];

var state={
  dailyMarket:null,
  markets:{xyz:{},core:{}},
  lastFetchAt:null,
  snapshotAt:null,
  sourceMode:"", /* direct | snapshot */
  status:"idle", /* idle | loading | ok | err */
  errorMsg:"",
  directErr:"",
  autoRefresh:true,
  filterGroup:"all",
  sortBy:"default",
  bannerDismissed:false,
  pollTimer:null,
  clockTimer:null,
  inFlight:false
};

function esc(s){
  return String(s==null?"":s)
    .replace(/&/g,"&amp;")
    .replace(/</g,"&lt;")
    .replace(/>/g,"&gt;")
    .replace(/"/g,"&quot;");
}

function pad2(n){return n<10?"0"+n:""+n;}

/* Timezone helpers (DST-safe via Intl.DateTimeFormat) */
var nyFmt=new Intl.DateTimeFormat("en-US",{
  timeZone:"America/New_York",
  year:"numeric",month:"2-digit",day:"2-digit",
  weekday:"short",hour:"2-digit",minute:"2-digit",second:"2-digit",
  hourCycle:"h23"
});
var hkFmt=new Intl.DateTimeFormat("en-GB",{
  timeZone:"Asia/Hong_Kong",
  year:"numeric",month:"2-digit",day:"2-digit",
  hour:"2-digit",minute:"2-digit",second:"2-digit",
  hourCycle:"h23"
});

var WD_MAP={Sun:0,Mon:1,Tue:2,Wed:3,Thu:4,Fri:5,Sat:6};

function getNyParts(dateObj){
  var parts=nyFmt.formatToParts(dateObj||new Date());
  var out={};
  for(var i=0;i<parts.length;i++){
    out[parts[i].type]=parts[i].value;
  }
  var hr=parseInt(out.hour,10);
  if(hr===24)hr=0;
  return {
    year:parseInt(out.year,10),
    month:parseInt(out.month,10),
    day:parseInt(out.day,10),
    weekday:WD_MAP[out.weekday],
    hour:hr,
    minute:parseInt(out.minute,10),
    second:parseInt(out.second,10),
    dateStr:out.year+"-"+out.month+"-"+out.day
  };
}

function formatHkTime(dateObj){
  var parts=hkFmt.formatToParts(dateObj||new Date());
  var o={};
  for(var i=0;i<parts.length;i++)o[parts[i].type]=parts[i].value;
  return o.month+"-"+o.day+" "+o.hour+":"+o.minute+":"+o.second+" HKT";
}

function etWallToUtcMs(y,m,d,hh,mm){
  var guess=Date.UTC(y,m-1,d,hh+5,mm,0);
  for(var k=0;k<2;k++){
    var p=getNyParts(new Date(guess));
    var shown=Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);
    var target=Date.UTC(y,m-1,d,hh,mm,0);
    var diff=target-shown;
    if(diff===0)break;
    guess+=diff;
  }
  return guess;
}

function addDaysYmd(y,m,d,delta){
  var t=new Date(Date.UTC(y,m-1,d+delta));
  return {
    y:t.getUTCFullYear(),
    m:t.getUTCMonth()+1,
    d:t.getUTCDate(),
    wd:t.getUTCDay(),
    str:t.getUTCFullYear()+"-"+pad2(t.getUTCMonth()+1)+"-"+pad2(t.getUTCDate())
  };
}

function getSessionInfo(nowDate){
  var now=nowDate||new Date();
  var nowMs=now.getTime();
  var ny=getNyParts(now);
  var mins=ny.hour*60+ny.minute;
  var holidayName=NYSE_HOLIDAYS[ny.dateStr]||"";
  var isWeekend=(ny.weekday===0||ny.weekday===6);

  var equityState="closed";
  var badgeText="美股休市 · 链上内部定价";
  var badgeClass="off";
  var explain="美股现货与盘前盘后均已闭市，Trade.xyz 改由链上订单簿 30 分钟平滑定价并受偏离限幅约束。";

  if(holidayName){
    equityState="holiday";
    badgeText="美股公休（"+holidayName+"）· 链上参考";
    badgeClass="off";
    explain="今日为美股法定休市日（"+holidayName+"），链上 24/7 合约继续报价，流动性较正常交易日偏薄。";
  }else if(isWeekend){
    if(ny.weekday===0&&mins>=20*60){
      equityState="overnight";
      badgeText="周日夜盘 · 外部参考恢复";
      badgeClass="ext";
      explain="美东周日 20:00 后美股夜盘窗口开启，现货市场仍未开盘，链上价格持续同步参考。";
    }else{
      equityState="weekend";
      badgeText="周末休市 · 链上内部定价";
      badgeClass="off";
    }
  }else{
    if(mins>=9*60+30&&mins<16*60){
      equityState="regular";
      badgeText="美股盘中 · 24/7 实时同步";
      badgeClass="open";
      explain="当前为美股常规交易时段，Trade.xyz 合约锚定外部实时价格，本页全天候可用。";
    }else if((mins>=4*60&&mins<9*60+30)||(mins>=16*60&&mins<20*60)){
      equityState="extended";
      badgeText=(mins<9*60+30?"美股盘前":"美股盘后")+" · 外部参考定价";
      badgeClass="ext";
      explain="当前处于美股延长交易时段，链上永续持续报价并与盘前盘后参考价联动。";
    }else if(ny.weekday===5&&mins>=20*60){
      equityState="weekend";
      badgeText="周末休市 · 链上内部定价";
      badgeClass="off";
    }else{
      equityState="overnight";
      badgeText="美股夜盘 · 链上连续报价";
      badgeClass="ext";
      explain="当前为亚洲日间／美股夜盘时段，本页全天候刷新，可用于观察跨时段情绪变化。";
    }
  }

  /* Next NYSE cash open (09:30 ET on a non-weekend, non-holiday day) */
  var nextEquityMs=null;
  var nextEquityLabel="";
  for(var off=0;off<10;off++){
    var cand=addDaysYmd(ny.year,ny.month,ny.day,off);
    if(cand.wd===0||cand.wd===6||NYSE_HOLIDAYS[cand.str])continue;
    var openMs=etWallToUtcMs(cand.y,cand.m,cand.d,9,30);
    if(openMs>nowMs){
      nextEquityMs=openMs;
      nextEquityLabel=pad2(cand.m)+"/"+pad2(cand.d)+" 09:30 ET";
      break;
    }
  }

  /* CME Futures status: Sun 18:00 ET -> Fri 17:00 ET, daily break 17:00-18:00 ET */
  var cmeOpen=true;
  if(holidayName)cmeOpen=false;
  else if(ny.weekday===6)cmeOpen=false;
  else if(ny.weekday===5&&mins>=17*60)cmeOpen=false;
  else if(ny.weekday===0&&mins<18*60)cmeOpen=false;
  else if(ny.weekday>=1&&ny.weekday<=4&&mins>=17*60&&mins<18*60)cmeOpen=false;

  var nextCmeMs=null;
  if(!cmeOpen){
    for(var cOff=0;cOff<7;cOff++){
      var cc=addDaysYmd(ny.year,ny.month,ny.day,cOff);
      if(cc.wd===6||cc.wd===5)continue;
      if(cc.wd!==0&&NYSE_HOLIDAYS[cc.str])continue;
      var cOpen=etWallToUtcMs(cc.y,cc.m,cc.d,18,0);
      if(cOpen>nowMs){
        nextCmeMs=cOpen;
        break;
      }
    }
  }

  /* Interbank FX: Sun 17:00 ET -> Fri 17:00 ET */
  var fxOpen=true;
  if(ny.weekday===6)fxOpen=false;
  else if(ny.weekday===5&&mins>=17*60)fxOpen=false;
  else if(ny.weekday===0&&mins<17*60)fxOpen=false;

  var nextFxMs=null;
  if(!fxOpen){
    for(var fOff=0;fOff<7;fOff++){
      var fc=addDaysYmd(ny.year,ny.month,ny.day,fOff);
      if(fc.wd!==0)continue;
      var fOpen=etWallToUtcMs(fc.y,fc.m,fc.d,17,0);
      if(fOpen>nowMs){
        nextFxMs=fOpen;
        break;
      }
    }
  }

  return {
    ny:ny,
    isOffHours:(equityState==="weekend"||equityState==="holiday"),
    isCashClosed:(equityState!=="regular"),
    equityState:equityState,
    badgeText:badgeText,
    badgeClass:badgeClass,
    explain:explain,
    nextEquityMs:nextEquityMs,
    nextEquityLabel:nextEquityLabel,
    cmeOpen:cmeOpen,
    nextCmeMs:nextCmeMs,
    fxOpen:fxOpen,
    nextFxMs:nextFxMs
  };
}

function fmtCountdown(targetMs,nowMs){
  if(!targetMs)return "—";
  var sec=Math.max(0,Math.floor((targetMs-nowMs)/1000));
  var days=Math.floor(sec/86400);
  var hrs=Math.floor((sec%86400)/3600);
  var mins=Math.floor((sec%3600)/60);
  var rem=sec%60;
  if(days>0)return days+"天 "+pad2(hrs)+":"+pad2(mins)+":"+pad2(rem);
  return pad2(hrs)+":"+pad2(mins)+":"+pad2(rem);
}

/* Formatting helpers */
function fmtPrice(v,dec,unit){
  if(v==null||!isFinite(v))return "—";
  var s=v.toLocaleString("en-US",{minimumFractionDigits:dec,maximumFractionDigits:dec});
  if(unit==="$")return "$"+s;
  return s;
}

function fmtPct(v,dec){
  if(v==null||!isFinite(v))return "—";
  var d=dec==null?2:dec;
  var sign=v>0?"+":(v<0?"\u2212":"");
  return sign+Math.abs(v).toFixed(d)+"%";
}

function dirClass(v){
  if(v==null||!isFinite(v)||Math.abs(v)<0.005)return "flat";
  return v>0?"pos":"neg";
}

function fmtCompactUsd(v){
  if(v==null||!isFinite(v))return "—";
  if(v>=1e9)return "$"+(v/1e9).toFixed(2)+"B";
  if(v>=1e6)return "$"+(v/1e6).toFixed(2)+"M";
  if(v>=1e3)return "$"+(v/1e3).toFixed(1)+"K";
  return "$"+v.toFixed(0);
}

/* Resolve official close baseline from daily_market.json */
function getBaseline(key,fallbackKey){
  var dm=state.dailyMarket;
  if(!dm)return null;
  function lookup(k){
    if(!k)return null;
    var idx=k.indexOf(":");
    if(idx<0)return null;
    var ns=k.slice(0,idx),sym=k.slice(idx+1);
    if(ns==="macro"&&dm.macro&&dm.macro[sym]&&typeof dm.macro[sym].close==="number"){
      return {close:dm.macro[sym].close,date:dm.macro[sym].date||dm.as_of_date};
    }
    if(ns==="oh"&&dm.offhours_baselines&&dm.offhours_baselines[sym]&&typeof dm.offhours_baselines[sym].close==="number"){
      return {close:dm.offhours_baselines[sym].close,date:dm.offhours_baselines[sym].date||dm.as_of_date};
    }
    if(ns==="extra"&&dm.extra_watchlist&&dm.extra_watchlist[sym]&&typeof dm.extra_watchlist[sym].close==="number"){
      return {close:dm.extra_watchlist[sym].close,date:dm.extra_watchlist[sym].date||dm.as_of_date};
    }
    if(ns==="radar"&&Array.isArray(dm.radar)){
      for(var i=0;i<dm.radar.length;i++){
        if(dm.radar[i].tick===sym&&typeof dm.radar[i].now==="number"){
          return {close:dm.radar[i].now,date:dm.radar[i].date||dm.as_of_date,zone:dm.radar[i].zone};
        }
      }
    }
    return null;
  }
  return lookup(key)||lookup(fallbackKey);
}

function getRadarItem(tick){
  var dm=state.dailyMarket;
  if(!dm||!Array.isArray(dm.radar))return null;
  for(var i=0;i<dm.radar.length;i++){
    if(dm.radar[i].tick===tick)return dm.radar[i];
  }
  return null;
}

function buildMarketEntry(rawName,maxLeverage,c){
  var markPx=parseFloat(c.markPx);
  var oraclePx=parseFloat(c.oraclePx);
  var prevDayPx=parseFloat(c.prevDayPx);
  var midPx=c.midPx!=null?parseFloat(c.midPx):NaN;
  var dayNtlVlm=parseFloat(c.dayNtlVlm);
  var oiBase=parseFloat(c.openInterest);
  var oiUsd=(isFinite(oiBase)&&isFinite(markPx))?oiBase*markPx:NaN;
  var fundingHr=parseFloat(c.funding);
  var fundingApr=isFinite(fundingHr)?fundingHr*8760*100:NaN;
  var spreadPct=NaN;
  if(Array.isArray(c.impactPxs)&&c.impactPxs.length>=2&&isFinite(markPx)&&markPx>0){
    var p0=parseFloat(c.impactPxs[0]);
    var p1=parseFloat(c.impactPxs[1]);
    if(isFinite(p0)&&isFinite(p1)){
      spreadPct=(Math.abs(p1-p0)/markPx)*100;
    }
  }
  var basisBps=(isFinite(markPx)&&isFinite(oraclePx)&&oraclePx>0)?((markPx-oraclePx)/oraclePx)*10000:NaN;
  var chg24h=(isFinite(markPx)&&isFinite(prevDayPx)&&prevDayPx>0)?((markPx/prevDayPx)-1)*100:NaN;
  var isThin=(!isFinite(dayNtlVlm)||dayNtlVlm<THIN_VOL_USD)||(isFinite(spreadPct)&&spreadPct>WIDE_SPREAD_PCT);
  return {
    name:rawName,
    maxLeverage:maxLeverage,
    markPx:markPx,
    oraclePx:oraclePx,
    midPx:midPx,
    prevDayPx:prevDayPx,
    dayNtlVlm:dayNtlVlm,
    oiUsd:oiUsd,
    fundingHr:fundingHr,
    fundingApr:fundingApr,
    spreadPct:spreadPct,
    basisBps:basisBps,
    chg24h:chg24h,
    isThin:isThin
  };
}

function indexMarketEntry(map,dexName,rawName,entry){
  map[rawName]=entry;
  if(dexName&&rawName.indexOf(dexName+":")===0){
    map[rawName.slice(dexName.length+1)]=entry;
  }else if(dexName){
    map[dexName+":"+rawName]=entry;
  }
}

/* Parse Hyperliquid metaAndAssetCtxs response into lookup map */
function parseMetaCtxs(payload,dexName){
  var map={};
  if(!Array.isArray(payload)||payload.length<2)return map;
  var meta=payload[0]||{};
  var ctxs=payload[1]||[];
  var univ=Array.isArray(meta.universe)?meta.universe:[];
  for(var i=0;i<univ.length;i++){
    var u=univ[i];
    var c=ctxs[i];
    if(!u||!c||u.isDelisted)continue;
    var rawName=String(u.name||"");
    var entry=buildMarketEntry(rawName,u.maxLeverage,c);
    indexMarketEntry(map,dexName,rawName,entry);
  }
  return map;
}

/* Parse compact GitHub Actions snapshot dict into lookup map */
function parseSnapshotDict(dictObj,dexName){
  var map={};
  if(!dictObj||typeof dictObj!=="object")return map;
  var keys=Object.keys(dictObj);
  for(var i=0;i<keys.length;i++){
    var k=keys[i];
    var c=dictObj[k];
    if(!c||typeof c!=="object")continue;
    var rawName=String(c.name||k);
    var entry=buildMarketEntry(rawName,c.maxLeverage,c);
    indexMarketEntry(map,dexName,rawName,entry);
    if(k!==rawName)indexMarketEntry(map,dexName,k,entry);
  }
  return map;
}

function getMarket(dex,coin){
  var bucket=dex==="xyz"?state.markets.xyz:state.markets.core;
  if(!bucket)return null;
  if(bucket[coin])return bucket[coin];
  var colon=coin.indexOf(":");
  if(colon>=0&&bucket[coin.slice(colon+1)])return bucket[coin.slice(colon+1)];
  return null;
}

function postHyperliquid(bodyObj){
  var ctrl=typeof AbortController!=="undefined"?new AbortController():null;
  var tid=ctrl?setTimeout(function(){ctrl.abort();},8000):null;
  /* Avoid cache:no-store on cross-origin POST so Safari/WebKit will not inject disallowed preflight headers */
  return fetch(API_URL,{
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify(bodyObj),
    signal:ctrl?ctrl.signal:undefined
  }).then(function(res){
    if(tid)clearTimeout(tid);
    if(!res.ok)throw new Error("HTTP "+res.status);
    return res.json();
  },function(err){
    if(tid)clearTimeout(tid);
    throw err;
  });
}

function fetchJsonGet(url,headersObj){
  var ctrl=typeof AbortController!=="undefined"?new AbortController():null;
  var tid=ctrl?setTimeout(function(){ctrl.abort();},9000):null;
  var opts={method:"GET",signal:ctrl?ctrl.signal:undefined};
  if(headersObj)opts.headers=headersObj;
  return fetch(url,opts).then(function(res){
    if(tid)clearTimeout(tid);
    if(!res.ok)throw new Error("HTTP "+res.status);
    return res.json();
  },function(err){
    if(tid)clearTimeout(tid);
    throw err;
  });
}

function fetchSnapshotFallback(){
  var bust="?t="+Math.floor(Date.now()/60000);
  return fetchJsonGet(SNAPSHOT_RAW_URL+bust)
    .catch(function(){
      return fetchJsonGet(SNAPSHOT_API_URL,{"Accept":"application/vnd.github.raw"});
    });
}

function settle(promise){
  return promise.then(
    function(val){return {ok:true,val:val};},
    function(err){return {ok:false,err:err};}
  );
}

function fetchLiveQuotes(){
  if(state.inFlight)return;
  state.inFlight=true;
  state.status="loading";
  state.errorMsg="";
  renderStatusHeader();

  /* Omit dex field for main perp dex (empty string is rejected by some Hyperliquid endpoints) */
  Promise.all([
    settle(postHyperliquid({type:"metaAndAssetCtxs",dex:"xyz"})),
    settle(postHyperliquid({type:"metaAndAssetCtxs"}))
  ]).then(function(res){
    var xyzRes=res[0],coreRes=res[1];
    var xyzMap=xyzRes.ok?parseMetaCtxs(xyzRes.val,"xyz"):{};
    var coreMap=coreRes.ok?parseMetaCtxs(coreRes.val,""):{};
    var hasDirect=(Object.keys(xyzMap).length>0)||(Object.keys(coreMap).length>0);

    if(hasDirect){
      if(Object.keys(xyzMap).length>0)state.markets.xyz=xyzMap;
      if(Object.keys(coreMap).length>0)state.markets.core=coreMap;
      state.lastFetchAt=new Date();
      state.sourceMode="direct";
      state.status="ok";
      state.directErr="";
      state.errorMsg="";
      state.inFlight=false;
      renderAll();
      return;
    }

    var dErr=(!xyzRes.ok&&xyzRes.err&&xyzRes.err.message)?xyzRes.err.message:((!coreRes.ok&&coreRes.err&&coreRes.err.message)?coreRes.err.message:"直连受限");
    state.directErr=dErr;

    return fetchSnapshotFallback().then(function(snap){
      if(!snap||typeof snap!=="object")throw new Error("快照格式异常");
      var sXyz=parseSnapshotDict(snap.xyz,"xyz");
      var sCore=parseSnapshotDict(snap.core,"");
      if(Object.keys(sXyz).length===0&&Object.keys(sCore).length===0){
        throw new Error("快照无有效报价");
      }
      state.markets.xyz=sXyz;
      state.markets.core=sCore;
      state.lastFetchAt=new Date();
      state.snapshotAt=snap.generated_at_utc?new Date(snap.generated_at_utc):new Date();
      state.sourceMode="snapshot";
      state.status="ok";
      state.errorMsg="";
      state.inFlight=false;
      renderAll();
    });
  }).catch(function(err){
    state.status="err";
    var snapErr=(err&&err.message)?err.message:"云端快照暂不可用";
    state.errorMsg="直连："+(state.directErr||"受阻")+" · 快照兜底："+snapErr;
    state.inFlight=false;
    renderAll();
  });
}

/* DOM Mounting & Rendering */
function ensureSkeleton(){
  var panel=document.getElementById("panel-offhours");
  if(!panel||panel.dataset.ohInit==="1")return;
  panel.dataset.ohInit="1";
  panel.innerHTML=
    '<div class="oh-hero" id="ohHero"></div>'+
    '<div class="oh-info" id="ohInfo" hidden></div>'+
    '<div class="oh-error" id="ohError" hidden></div>'+
    '<div class="card">'+
      '<div class="card-head">'+
        '<h2><span class="sec">OH-01</span>宏观跨资产温度计</h2>'+
        '<span class="card-hint" id="ohMacroHint">Trade.xyz HIP-3 与原生永续 · 自动对照上日官方收市价</span>'+
      '</div>'+
      '<div class="oh-macro-grid" id="ohMacroGrid"></div>'+
    '</div>'+
    '<div class="card" id="ohFocusCard" hidden>'+
      '<div class="card-head">'+
        '<h2><span class="sec">OH-02</span>实盘持仓底层追踪</h2>'+
        '<span class="card-hint">以链上底层标的价格推算参考区间 · 不代表杠杆 ETF 真实挂牌价</span>'+
      '</div>'+
      '<div id="ohFocusBody"></div>'+
    '</div>'+
    '<div class="card">'+
      '<div class="card-head">'+
        '<h2><span class="sec">OH-03</span>七巨头 · 半导体与 3× ETF · 猎物池实时监控</h2>'+
        '<span class="card-hint">24H 成交额低于 $1M 或冲击价差超 0.15% 自动标注薄盘</span>'+
      '</div>'+
      '<div class="oh-toolbar">'+
        '<div class="oh-filters" id="ohFilters" role="group" aria-label="标的分组筛选">'+
          '<button type="button" class="oh-fbtn" data-oh-group="all" aria-pressed="true">全部（20）</button>'+
          '<button type="button" class="oh-fbtn" data-oh-group="mag7" aria-pressed="false">七巨头（7）</button>'+
          '<button type="button" class="oh-fbtn" data-oh-group="semi" aria-pressed="false">半导体与 3×（5）</button>'+
          '<button type="button" class="oh-fbtn" data-oh-group="watch" aria-pressed="false">持仓与猎物池（8）</button>'+
        '</div>'+
        '<div class="oh-sort-wrap">'+
          '<label for="ohSortSelect">排序</label>'+
          '<select id="ohSortSelect" class="oh-sort">'+
            '<option value="default">按默认分组</option>'+
            '<option value="gap_desc">较官收涨幅从高到低</option>'+
            '<option value="gap_asc">较官收跌幅从深到浅</option>'+
            '<option value="d24_desc">链上 24H 从高到低</option>'+
            '<option value="vol_desc">24H 成交额从高到低</option>'+
          '</select>'+
        '</div>'+
      '</div>'+
      '<div class="oh-table-wrap">'+
        '<table class="oh-table">'+
          '<thead><tr>'+
            '<th>标的 / 链上合约</th>'+
            '<th>链上标记价</th>'+
            '<th>较官收跳空</th>'+
            '<th>链上 24H</th>'+
            '<th>24H 成交额 / OI</th>'+
            '<th>年化资金费率</th>'+
          '</tr></thead>'+
          '<tbody id="ohEquityBody"></tbody>'+
        '</table>'+
      '</div>'+
      '<div class="oh-unlisted" id="ohUnlisted"></div>'+
    '</div>'+
    '<div class="oh-disc">'+
      '<h3>数据口径与风控边界声明</h3>'+
      '<ul>'+
        '<li><b>全天候只读参考：</b>本页数据由浏览器直接读取 Hyperliquid 公开只读接口（Trade.xyz HIP-3 及原生永续），平日美股交易时段、盘前盘后、亚洲夜盘与周末假日均可查看，非 NYSE／Nasdaq／CME 官方结算价。</li>'+
        '<li><b>休市定价限制：</b>传统交易所休市期间，Trade.xyz 改由链上内部订单簿经 30 分钟平滑驱动并设偏离限幅（Discovery Bounds），极端事件下可能触及限幅停滞，待周一开市再二次跳空。</li>'+
        '<li><b>薄盘与预言机风险：</b>周末与假日成交深度显著薄于平日，且链上预言机存在异常插针先例；务必结合 24H 成交额与买卖冲击价差判断信号质量。</li>'+
        '<li><b>纯备忘合规边界：</b>本页面仅作个人行情观察与风控备忘，不接入钱包、不提供下单或导流链接，不构成任何投资建议或虚拟资产交易招揽。</li>'+
      '</ul>'+
    '</div>';

  /* Bind filter & sort controls */
  var filterBtns=panel.querySelectorAll("[data-oh-group]");
  for(var i=0;i<filterBtns.length;i++){
    (function(btn){
      btn.addEventListener("click",function(){
        state.filterGroup=btn.getAttribute("data-oh-group")||"all";
        for(var j=0;j<filterBtns.length;j++){
          filterBtns[j].setAttribute("aria-pressed",filterBtns[j]===btn?"true":"false");
        }
        renderEquityTable();
      });
    })(filterBtns[i]);
  }
  var sortSel=document.getElementById("ohSortSelect");
  if(sortSel){
    sortSel.addEventListener("change",function(){
      state.sortBy=sortSel.value||"default";
      renderEquityTable();
    });
  }
}

function renderBanner(){
  var banner=document.getElementById("offhoursBanner");
  var tabBtn=document.getElementById("tab-offhours");
  var sess=getSessionInfo(new Date());

  /* Update subtle status dot on 5th tab */
  if(tabBtn){
    var dot=tabBtn.querySelector(".tab-dot");
    if(!dot){
      dot=document.createElement("span");
      dot.className="tab-dot";
      tabBtn.appendChild(dot);
    }
    dot.className="tab-dot "+(sess.isOffHours?"off":"live");
  }

  if(!banner)return;
  var onOffhoursTab=tabBtn&&tabBtn.getAttribute("aria-selected")==="true";
  if(!sess.isOffHours||onOffhoursTab||state.bannerDismissed){
    banner.hidden=true;
    return;
  }
  var nowMs=Date.now();
  var eqCd=fmtCountdown(sess.nextEquityMs,nowMs);
  banner.hidden=false;

  if(banner.dataset.ohMounted!=="1"){
    banner.dataset.ohMounted="1";
    banner.innerHTML=
      '<div class="oh-banner-left">'+
        '<span class="oh-banner-tag" id="ohBannerTag"></span>'+
        '<span>距美股现货开盘（<span id="ohBannerNext"></span>）约 <b class="mono" id="ohBannerCd"></b> · 可查看 24/7 链上参考行情</span>'+
      '</div>'+
      '<div class="oh-banner-actions">'+
        '<button type="button" class="oh-banner-btn" id="ohJumpBtn">进入 24/7 链上行情</button>'+
        '<button type="button" class="oh-banner-close" id="ohDismissBanner" aria-label="关闭提示">\u00d7</button>'+
      '</div>';
    var jump=document.getElementById("ohJumpBtn");
    if(jump){
      jump.addEventListener("click",function(){
        if(tabBtn)tabBtn.click();
      });
    }
    var dismiss=document.getElementById("ohDismissBanner");
    if(dismiss){
      dismiss.addEventListener("click",function(){
        state.bannerDismissed=true;
        banner.hidden=true;
      });
    }
  }
  var tagEl=document.getElementById("ohBannerTag");
  var nextEl=document.getElementById("ohBannerNext");
  var cdEl=document.getElementById("ohBannerCd");
  if(tagEl)tagEl.textContent=sess.badgeText;
  if(nextEl)nextEl.textContent=sess.nextEquityLabel;
  if(cdEl)cdEl.textContent=eqCd;
}

function renderStatusHeader(){
  var hero=document.getElementById("ohHero");
  if(!hero)return;
  var now=new Date();
  var nowMs=now.getTime();
  var sess=getSessionInfo(now);
  var dm=state.dailyMarket;
  var baseDate=(dm&&dm.as_of_date)?dm.as_of_date:"加载中";

  if(hero.dataset.ohMounted!=="1"){
    hero.dataset.ohMounted="1";
    hero.innerHTML=
      '<div class="oh-hero-top">'+
        '<div>'+
          '<div class="oh-title-row">'+
            '<h2><span class="sec">24/7 CHAIN</span>休市与全天候链上观察</h2>'+
            '<span class="oh-badge" id="ohSessBadge"></span>'+
          '</div>'+
          '<p class="oh-sub"><span id="ohSessExplain"></span> 官方基准收市日：<b class="mono" id="ohBaseDate"></b>。</p>'+
        '</div>'+
        '<div class="oh-controls">'+
          '<span class="oh-conn" id="ohConn"><span class="oh-conn-dot"></span><span id="ohConnText"></span></span>'+
          '<button type="button" class="oh-ctrl-btn primary" id="ohRefreshBtn">立即刷新</button>'+
          '<button type="button" class="oh-ctrl-btn" id="ohAutoBtn"></button>'+
        '</div>'+
      '</div>'+
      '<div class="oh-clocks">'+
        '<div class="oh-clock">'+
          '<div class="oh-clock-k">美股现货（NYSE / Nasdaq）</div>'+
          '<div class="oh-clock-v" id="ohClkEq"></div>'+
          '<div class="oh-clock-sub" id="ohClkEqSub"></div>'+
        '</div>'+
        '<div class="oh-clock">'+
          '<div class="oh-clock-k">CME 股指与原油黄金期货</div>'+
          '<div class="oh-clock-v" id="ohClkCme"></div>'+
          '<div class="oh-clock-sub" id="ohClkCmeSub"></div>'+
        '</div>'+
        '<div class="oh-clock">'+
          '<div class="oh-clock-k">外汇市场（FX）</div>'+
          '<div class="oh-clock-v" id="ohClkFx"></div>'+
          '<div class="oh-clock-sub" id="ohClkFxSub"></div>'+
        '</div>'+
        '<div class="oh-clock">'+
          '<div class="oh-clock-k">美东当前时间</div>'+
          '<div class="oh-clock-v" id="ohClkNy"></div>'+
          '<div class="oh-clock-sub" id="ohClkHk"></div>'+
        '</div>'+
      '</div>';

    var refBtn0=document.getElementById("ohRefreshBtn");
    if(refBtn0){
      refBtn0.addEventListener("click",function(){fetchLiveQuotes();});
    }
    var autoBtn0=document.getElementById("ohAutoBtn");
    if(autoBtn0){
      autoBtn0.addEventListener("click",function(){
        state.autoRefresh=!state.autoRefresh;
        syncPolling();
        renderStatusHeader();
      });
    }
  }

  var connCls="oh-conn";
  var connText="等待连接";
  if(state.status==="loading"){connCls+=" loading";connText="正在拉取 Hyperliquid";}
  else if(state.status==="ok"&&state.sourceMode==="direct"){connCls+=" ok";connText="直连实时 · "+formatHkTime(state.lastFetchAt);}
  else if(state.status==="ok"&&state.sourceMode==="snapshot"){connCls+=" snap";connText="云端快照 · "+formatHkTime(state.snapshotAt||state.lastFetchAt);}
  else if(state.status==="err"){connCls+=" err";connText="连接受阻";}

  var eqCdText=sess.equityState==="regular"?"交易进行中":fmtCountdown(sess.nextEquityMs,nowMs);
  var eqSub=sess.equityState==="regular"?"美东 09:30–16:00":"下次开盘 "+sess.nextEquityLabel;
  var cmeText=sess.cmeOpen?"交易进行中":fmtCountdown(sess.nextCmeMs,nowMs);
  var cmeSub=sess.cmeOpen?"商品与股指期货开市":"周日 18:00 ET 重开";
  var fxText=sess.fxOpen?"交易进行中":fmtCountdown(sess.nextFxMs,nowMs);
  var fxSub=sess.fxOpen?"银行间外汇开市":"周日 17:00 ET 重开";
  var nyTimeStr=pad2(sess.ny.month)+"-"+pad2(sess.ny.day)+" "+pad2(sess.ny.hour)+":"+pad2(sess.ny.minute)+":"+pad2(sess.ny.second)+" ET";

  var badgeEl=document.getElementById("ohSessBadge");
  if(badgeEl){badgeEl.className="oh-badge "+sess.badgeClass;badgeEl.textContent=sess.badgeText;}
  var expEl=document.getElementById("ohSessExplain");
  if(expEl)expEl.textContent=sess.explain;
  var bdEl=document.getElementById("ohBaseDate");
  if(bdEl)bdEl.textContent=baseDate;
  var connEl=document.getElementById("ohConn");
  if(connEl)connEl.className=connCls;
  var connTxtEl=document.getElementById("ohConnText");
  if(connTxtEl)connTxtEl.textContent=connText;
  var refBtn=document.getElementById("ohRefreshBtn");
  if(refBtn)refBtn.disabled=state.inFlight;
  var autoBtn=document.getElementById("ohAutoBtn");
  if(autoBtn)autoBtn.textContent=state.autoRefresh?"自动 30s：开":"自动 30s：暂停";

  var e1=document.getElementById("ohClkEq");if(e1)e1.textContent=eqCdText;
  var e2=document.getElementById("ohClkEqSub");if(e2)e2.textContent=eqSub;
  var c1=document.getElementById("ohClkCme");if(c1)c1.textContent=cmeText;
  var c2=document.getElementById("ohClkCmeSub");if(c2)c2.textContent=cmeSub;
  var f1=document.getElementById("ohClkFx");if(f1)f1.textContent=fxText;
  var f2=document.getElementById("ohClkFxSub");if(f2)f2.textContent=fxSub;
  var n1=document.getElementById("ohClkNy");if(n1)n1.textContent=nyTimeStr;
  var n2=document.getElementById("ohClkHk");if(n2)n2.textContent="香港 "+formatHkTime(now);
}

function renderError(){
  var box=document.getElementById("ohError");
  var info=document.getElementById("ohInfo");
  if(info){
    if(state.status==="ok"&&state.sourceMode==="snapshot"){
      info.hidden=false;
      info.innerHTML=
        '<b>已自动切换至云端快照兜底（方案 B）：</b>当前浏览器直连 Hyperliquid 受限，页面已无缝读取 GitHub 云端最新快照（快照时间 <span class="mono">'+esc(formatHkTime(state.snapshotAt||state.lastFetchAt))+'</span>，休市期间每 15 分钟自动更新）。';
    }else{
      info.hidden=true;
    }
  }
  if(!box)return;
  if(state.status!=="err"){
    box.hidden=true;
    return;
  }
  box.hidden=false;
  box.innerHTML=
    '<b>无法获取 Hyperliquid 链上报价（'+esc(state.errorMsg)+'）</b><br>'+
    '浏览器直连与云端快照兜底均未成功，页面不虚构任何估价。请稍后点击右上角“立即刷新”重试。';
}

function renderMacroGrid(){
  var grid=document.getElementById("ohMacroGrid");
  if(!grid)return;
  var html="";
  for(var i=0;i<MACRO_ITEMS.length;i++){
    var item=MACRO_ITEMS[i];
    var m=getMarket(item.dex,item.coin);
    var base=getBaseline(item.baseKey);
    var pxStr=m?fmtPrice(m.markPx,item.dec,item.unit):"—";
    var gap=(m&&base&&base.close>0)?((m.markPx/base.close)-1)*100:null;
    var gapStr=gap!=null?fmtPct(gap,2):"—";
    var d24=m?m.chg24h:null;
    var d24Str=d24!=null?fmtPct(d24,2):"—";
    var tileDir=gap!=null?(gap>0.02?" up":(gap<-0.02?" down":"")):(d24!=null?(d24>0.02?" up":(d24<-0.02?" down":"")):"");
    var thinCls=(m&&m.isThin)?" thin":"";
    var baseLabel=base?("对 "+base.date.slice(5).replace("-","/")+" 官收"):"官收待同步";

    html+=
      '<div class="oh-tile'+tileDir+thinCls+'">'+
        '<div class="oh-tile-head">'+
          '<span class="oh-tile-name">'+esc(item.label)+'</span>'+
          '<span class="oh-tile-sym">'+esc(item.coin)+'</span>'+
        '</div>'+
        '<div class="oh-tile-px">'+esc(pxStr)+'</div>'+
        '<div class="oh-tile-deltas">'+
          '<span class="oh-tile-gap '+dirClass(gap)+'">'+esc(gapStr)+'</span>'+
          '<span class="oh-tile-d24">24H '+esc(d24Str)+'</span>'+
        '</div>'+
        '<div class="oh-tile-meta">'+
          '<span>量 '+esc(m?fmtCompactUsd(m.dayNtlVlm):"—")+'</span>'+
          '<span>OI '+esc(m?fmtCompactUsd(m.oiUsd):"—")+'</span>'+
        '</div>'+
        '<div class="oh-tile-note">'+
          esc(baseLabel)+(base?" "+esc(fmtPrice(base.close,item.dec,item.unit)):"")+
          (m&&m.isThin?' · <span class="oh-tag thin">薄盘</span>':'')+
          (item.note?" · "+esc(item.note):"")+
        '</div>'+
      '</div>';
  }
  grid.innerHTML=html;
}

function renderActiveFocus(){
  var card=document.getElementById("ohFocusCard");
  var body=document.getElementById("ohFocusBody");
  if(!card||!body)return;
  var dm=state.dailyMarket;
  var positions=(dm&&dm.portfolio&&Array.isArray(dm.portfolio.active_positions))?dm.portfolio.active_positions:[];
  if(!positions.length){
    card.hidden=true;
    return;
  }
  var pos=positions[0];
  var und=pos.underlying||"ANT";
  var m=getMarket("xyz","xyz:"+und);
  card.hidden=false;

  var undClose=typeof pos.underlying_close==="number"?pos.underlying_close:null;
  var gapPct=(m&&undClose&&undClose>0)?((m.markPx/undClose)-1)*100:null;
  var distStop=(m&&pos.underlying_stop)?((pos.underlying_stop/m.markPx)-1)*100:null;

  var lev=typeof pos.leverage==="number"?pos.leverage:-2;
  var etfClose=typeof pos.close==="number"?pos.close:null;
  var estEtf=(etfClose!=null&&gapPct!=null)?etfClose*(1+(lev*(gapPct/100))):null;
  var estRet=(estEtf!=null&&pos.entry_price)?((estEtf/pos.entry_price)-1)*100:null;

  var stopTxt=Array.isArray(pos.stop_range)?("$"+pos.stop_range[0].toFixed(2)+"–$"+pos.stop_range[1].toFixed(2)):"—";
  var tgtTxt=Array.isArray(pos.target_range)?("$"+pos.target_range[0].toFixed(2)+"–$"+pos.target_range[1].toFixed(2)):"—";

  body.innerHTML=
    '<div class="oh-focus">'+
      '<div class="oh-focus-head">'+
        '<div class="oh-focus-title">'+esc(pos.ticker)+'（'+esc(pos.name)+'） · 底层 '+esc(und)+' 链上实时投影</div>'+
        '<span class="oh-tag hold">现仓权重约 '+esc(pos.weight_pct!=null?pos.weight_pct.toFixed(1)+"%":"—")+'</span>'+
      '</div>'+
      '<div class="oh-focus-grid">'+
        '<div class="oh-focus-box">'+
          '<div class="oh-focus-k">xyz:'+esc(und)+' 链上标记价</div>'+
          '<div class="oh-focus-v">'+esc(m?fmtPrice(m.markPx,2,"$"):"—")+'</div>'+
          '<div class="oh-focus-sub">24H 量 '+esc(m?fmtCompactUsd(m.dayNtlVlm):"—")+' · OI '+esc(m?fmtCompactUsd(m.oiUsd):"—")+'</div>'+
        '</div>'+
        '<div class="oh-focus-box">'+
          '<div class="oh-focus-k">底层较上日官收跳空</div>'+
          '<div class="oh-focus-v '+dirClass(gapPct)+'">'+esc(fmtPct(gapPct,2))+'</div>'+
          '<div class="oh-focus-sub">上日官收 '+esc(undClose!=null?fmtPrice(undClose,2,"$"):"—")+' · 距硬止损 $'+esc(pos.underlying_stop!=null?pos.underlying_stop.toFixed(0):"—")+'：'+esc(distStop!=null?fmtPct(distStop,1):"—")+'</div>'+
        '</div>'+
        '<div class="oh-focus-box">'+
          '<div class="oh-focus-k">'+esc(pos.ticker)+'（'+esc(lev)+'×）理论参考价</div>'+
          '<div class="oh-focus-v">'+esc(estEtf!=null?fmtPrice(estEtf,2,"$"):"—")+'</div>'+
          '<div class="oh-focus-sub">上日官收 '+esc(etfClose!=null?fmtPrice(etfClose,2,"$"):"—")+' · 理论估算，非挂牌价</div>'+
        '</div>'+
        '<div class="oh-focus-box">'+
          '<div class="oh-focus-k">估算持仓浮盈（成本 $'+esc(pos.entry_price!=null?pos.entry_price.toFixed(3):"—")+'）</div>'+
          '<div class="oh-focus-v '+dirClass(estRet)+'">'+esc(fmtPct(estRet,2))+'</div>'+
          '<div class="oh-focus-sub">硬尾损 '+esc(stopTxt)+' · 减半参考 '+esc(tgtTxt)+'</div>'+
        '</div>'+
      '</div>'+
      '<p class="oh-focus-note">备注：'+esc(pos.notes||"")+'。以上 '+esc(pos.ticker)+' 参考价仅按 '+esc(lev)+'× 线性估算，未计杠杆每日重置耗损、ETF 折溢价及开盘流动性冲击。</p>'+
    '</div>';
}

function renderEquityTable(){
  var tbody=document.getElementById("ohEquityBody");
  var unlisted=document.getElementById("ohUnlisted");
  if(!tbody)return;

  var rows=[];
  for(var i=0;i<EQUITY_ITEMS.length;i++){
    var item=EQUITY_ITEMS[i];
    if(state.filterGroup!=="all"&&item.group!==state.filterGroup)continue;
    var m=getMarket(item.dex,item.coin);
    var base=getBaseline(item.baseKey,item.fallbackBase);
    var radarInfo=getRadarItem(item.tick==="GOOGL"?"GOOG":item.tick);
    var gap=(m&&base&&base.close>0)?((m.markPx/base.close)-1)*100:null;
    rows.push({
      item:item,
      m:m,
      base:base,
      radarInfo:radarInfo,
      gap:gap,
      d24:m?m.chg24h:null,
      vol:m?m.dayNtlVlm:null
    });
  }

  if(state.sortBy==="gap_desc"){
    rows.sort(function(a,b){return (b.gap==null?-1e9:b.gap)-(a.gap==null?-1e9:a.gap);});
  }else if(state.sortBy==="gap_asc"){
    rows.sort(function(a,b){return (a.gap==null?1e9:a.gap)-(b.gap==null?1e9:b.gap);});
  }else if(state.sortBy==="d24_desc"){
    rows.sort(function(a,b){return (b.d24==null?-1e9:b.d24)-(a.d24==null?-1e9:a.d24);});
  }else if(state.sortBy==="vol_desc"){
    rows.sort(function(a,b){return (b.vol==null?-1:b.vol)-(a.vol==null?-1:a.vol);});
  }

  var html="";
  var lastGroup="";
  var showGroupHeaders=(state.filterGroup==="all"&&state.sortBy==="default");

  for(var r=0;r<rows.length;r++){
    var row=rows[r];
    var it=row.item;
    var m=row.m;
    var base=row.base;

    if(showGroupHeaders&&it.group!==lastGroup){
      lastGroup=it.group;
      html+='<tr class="oh-sec-row"><td colspan="6">'+esc(it.groupLabel)+'</td></tr>';
    }

    var inZone=false;
    var zoneStr="";
    if(row.radarInfo&&Array.isArray(row.radarInfo.zone)){
      var z0=row.radarInfo.zone[0],z1=row.radarInfo.zone[1];
      zoneStr="狙击区 $"+z0+"–$"+z1;
      if(m&&isFinite(m.markPx)&&m.markPx>=z0&&m.markPx<=z1)inZone=true;
    }

    var pxStr=m?fmtPrice(m.markPx,2,"$"):"—";
    var basisStr=(m&&isFinite(m.basisBps))?("基差 "+(m.basisBps>=0?"+":"\u2212")+Math.abs(m.basisBps).toFixed(0)+" bps"):"";
    var baseSub=base?("官收 "+fmtPrice(base.close,2,"$")+" ("+base.date.slice(5).replace("-","/")+")"):"官收待同步";
    var d24Str=m?fmtPct(m.chg24h,2):"—";
    var spreadSub=(m&&isFinite(m.spreadPct))?("价差 "+m.spreadPct.toFixed(2)+"%"):"";
    var fundApr=(m&&isFinite(m.fundingApr))?fmtPct(m.fundingApr,1):"—";
    var fundHr=(m&&isFinite(m.fundingHr))?((m.fundingHr>=0?"+":"\u2212")+Math.abs(m.fundingHr*100).toFixed(4)+"%/h"):"";

    html+=
      '<tr class="'+(m&&m.isThin?"oh-row-thin":"")+'">'+
        '<td>'+
          '<div class="oh-sym-line">'+
            '<span class="oh-sym-main">'+esc(it.tick)+'</span>'+
            '<span class="oh-sym-cn">'+esc(it.name)+'</span>'+
            '<span class="oh-tag cat">'+esc(it.coin)+'</span>'+
            (it.isHoldingUnderlying?'<span class="oh-tag hold">持仓底层</span>':'')+
            (inZone?'<span class="oh-tag zone">进入狙击区</span>':'')+
            (m&&m.isThin?'<span class="oh-tag thin">薄盘</span>':'')+
          '</div>'+
          '<div class="oh-sym-sub">'+esc(it.sub)+(zoneStr&&!inZone?" · "+esc(zoneStr):"")+'</div>'+
        '</td>'+
        '<td>'+
          '<b class="mono">'+esc(pxStr)+'</b>'+
          (basisStr?'<span class="oh-subval">'+esc(basisStr)+'</span>':'')+
        '</td>'+
        '<td>'+
          '<span class="oh-gap-pill '+dirClass(row.gap)+'">'+esc(fmtPct(row.gap,2))+'</span>'+
          '<span class="oh-subval">'+esc(baseSub)+'</span>'+
        '</td>'+
        '<td>'+
          '<span class="mono '+dirClass(row.d24)+'">'+esc(d24Str)+'</span>'+
        '</td>'+
        '<td>'+
          '<span class="mono">'+esc(m?fmtCompactUsd(m.dayNtlVlm):"—")+'</span>'+
          '<span class="oh-subval">OI '+esc(m?fmtCompactUsd(m.oiUsd):"—")+(spreadSub?" · "+esc(spreadSub):"")+'</span>'+
        '</td>'+
        '<td>'+
          '<span class="mono">'+esc(fundApr)+'</span>'+
          (fundHr?'<span class="oh-subval">'+esc(fundHr)+'</span>':'')+
        '</td>'+
      '</tr>';
  }
  tbody.innerHTML=html;

  if(unlisted){
    unlisted.innerHTML=
      '<b>未列入主表之猎物池说明：</b>'+
      '<code>ANTD</code>（-2× 反向 ETF）、<code>PL</code>、<code>AKAM</code>、<code>RBRK</code>、<code>VCLT</code>／<code>LQD</code> 目前在 Hyperliquid 暂无对应永续合约；'+
      '<code>VST</code> 仅在 Paragon（<code>para:VST</code>）挂牌且假期成交极薄，故不纳入主表以免误导。'+
      ' <code>xyz:SKHY</code> 跟踪 SK Hynix 美股 Nasdaq ADS（与韩股折美元合约 <code>xyz:SKHX</code> 报价单位不同）。';
  }
}

function renderAll(){
  ensureSkeleton();
  renderBanner();
  renderStatusHeader();
  renderError();
  renderMacroGrid();
  renderActiveFocus();
  renderEquityTable();
}

function isTabActive(){
  var p=document.getElementById("panel-offhours");
  return !!(p&&p.classList.contains("active"));
}

function syncPolling(){
  if(state.pollTimer){
    clearInterval(state.pollTimer);
    state.pollTimer=null;
  }
  if(state.autoRefresh&&isTabActive()&&document.visibilityState==="visible"){
    state.pollTimer=setInterval(function(){
      if(isTabActive()&&document.visibilityState==="visible"){
        fetchLiveQuotes();
      }
    },REFRESH_MS);
  }
}

function onTabActivated(){
  ensureSkeleton();
  renderAll();
  if(state.status==="idle"||!state.lastFetchAt||(Date.now()-state.lastFetchAt.getTime()>15000)){
    fetchLiveQuotes();
  }
  syncPolling();
}

function init(){
  ensureSkeleton();

  /* Attach shared daily_market.json baseline if already loaded */
  if(window.__MOKMOK_DAILY_MARKET){
    state.dailyMarket=window.__MOKMOK_DAILY_MARKET;
  }else{
    fetch("./data/daily_market.json?t="+Math.floor(Date.now()/60000),{cache:"no-store"})
      .then(function(r){return r.ok?r.json():null;})
      .then(function(d){
        if(d){
          state.dailyMarket=d;
          renderAll();
        }
      })
      .catch(function(){});
  }

  window.addEventListener("mokmok:marketdata",function(ev){
    if(ev&&ev.detail){
      state.dailyMarket=ev.detail;
      renderAll();
    }
  });

  /* Watch tab switches */
  var tabBtns=document.querySelectorAll("[data-tab]");
  for(var i=0;i<tabBtns.length;i++){
    tabBtns[i].addEventListener("click",function(){
      setTimeout(function(){
        renderBanner();
        if(isTabActive()){
          onTabActivated();
        }else{
          syncPolling();
        }
      },0);
    });
  }

  /* Pause background polling when tab hidden, resume cleanly on focus */
  document.addEventListener("visibilitychange",function(){
    if(document.visibilityState==="visible"&&isTabActive()){
      if(!state.lastFetchAt||(Date.now()-state.lastFetchAt.getTime()>REFRESH_MS)){
        fetchLiveQuotes();
      }
    }
    syncPolling();
  });

  /* Live 1-second local countdown update */
  state.clockTimer=setInterval(function(){
    renderBanner();
    if(isTabActive()){
      renderStatusHeader();
    }
  },1000);

  /* Support direct #offhours anchor bookmark */
  if(location.hash==="#offhours"){
    var ohTab=document.getElementById("tab-offhours");
    if(ohTab)ohTab.click();
  }else{
    renderAll();
  }
}

if(document.readyState==="loading"){
  document.addEventListener("DOMContentLoaded",init);
}else{
  init();
}
})();
