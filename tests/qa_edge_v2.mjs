import { start } from "./qa_lib.mjs"; import fs from "node:fs";
const S = await start();
try {
 const page = await S.open(1400,900);
 const res = await page.evaluate(async ()=>{ await (await import("/tests/qa_real.js?t="+Date.now())).open({template:"weather"});
  const p=document.querySelector("dratek-eink-panel");
  const cards=p._displayTemplateCards();
  const SC={ blank:()=>"", unavailable:()=>"unavailable", unknown:()=>"unknown", dash:()=>"–", nul:()=>null, long:()=>"Velmi dlouhý název bez omezení který nikdy nekončí a pokračuje dál a dál 12345", longword:()=>"A".repeat(60), neg:()=>"-1234567,89 kWh", huge:()=>"99999999999 W", zero:()=>"0", nan:()=>"NaN" };
  const sizes=[[296,128],[400,300],[800,480],[128,296],[480,800],[1600,1200]];
  const out=[];
  for (const card of cards) {
   for (const [sn,fn] of Object.entries(SC)) {
    let specs; try { specs=p._templateSvgSpecs(card, (i,fb)=>fn(i,fb), 296,128); } catch(e){ out.push([card.id,sn,"specs-exc",String(e.message)]); continue; }
    const f=specs[card.id]; if(!f) continue;
    let rows; try { rows=f(); } catch(e){ out.push([card.id,sn,"design-exc",String(e.stack).slice(0,200)]); continue; }
    const row=(rows||[]).find(r=>r.v2); if(!row) continue;
    for (const [w,h] of sizes) { globalThis.__DRATEK_V2_AUDIT=[]; p._blockV2(row,{x:0,y:0,w,h}); const a=globalThis.__DRATEK_V2_AUDIT; for(const e of a) if(e.issues&&e.issues.length) out.push([card.id,sn,w+"x"+h,e.pal,e.issues.slice(0,3).join(" | ").slice(0,200)]); }
   }
  }
  return out; });
 fs.writeFileSync(process.argv[2]||"/tmp/claude-568/-data-projects/267d183f-70b3-5a82-952c-dd881ca541b8/scratchpad/edge_before.json", JSON.stringify(res,null,1));
 console.log(res.length); const by={}; for(const r of res){ const k=r[0]+" "+r[4]?.slice?.(0,60); by[k]=(by[k]||0)+1;} console.log(Object.entries(by).slice(0,60).map(e=>e[1]+" "+e[0]).join("\n"));
} finally { await S.stop(); }
