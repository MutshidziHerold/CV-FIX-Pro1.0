const $ = (id) => document.getElementById(id);
let cvText = "";
let latestReport = null;
let pdfInsights = { imageCount: 0, fontSizes: [], pageCount: 0, layoutAvailable: false };

if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
}

document.querySelectorAll(".tab").forEach(tab => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t === tab));
    document.querySelectorAll(".panel").forEach(p => p.classList.toggle("active", p.id === `${tab.dataset.tab}-panel`));
  });
});

$("manual-toggle").addEventListener("click", () => {
  $("manual-area").classList.toggle("hidden");
  $("manual-toggle").querySelector("span").textContent = $("manual-area").classList.contains("hidden") ? "＋" : "−";
});
$("scan-text-btn").addEventListener("click", () => {
  const text = $("cv-text").value.trim();
  if (text.length < 80) return toast("Please paste more of your CV text before scanning.");
  cvText = text;
  runScan();
});
$("cv-file").addEventListener("change", e => {
  if (e.target.files[0]) handleFile(e.target.files[0]);
});
const drop = $("drop-zone");
["dragenter","dragover"].forEach(ev => drop.addEventListener(ev, e => {e.preventDefault();drop.classList.add("dragover");}));
["dragleave","drop"].forEach(ev => drop.addEventListener(ev, e => {e.preventDefault();drop.classList.remove("dragover");}));
drop.addEventListener("drop", e => {const f=e.dataTransfer.files[0];if(f)handleFile(f);});

async function handleFile(file) {
  if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) return toast("Please upload a PDF file.");
  if (file.size > 10 * 1024 * 1024) return toast("Your PDF is larger than 10 MB. Please choose a smaller file.");
  if (!window.pdfjsLib) return toast("PDF reader could not load. Please paste your CV text instead.");
  $("file-status").textContent = `Reading ${file.name}...`;
  try {
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjsLib.getDocument({data}).promise;
    let pages = [];
    pdfInsights = { imageCount: 0, fontSizes: [], pageCount: pdf.numPages, layoutAvailable: true };
    for (let i=1; i<=pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      content.items.forEach(item => { if (item.str && item.str.trim()) { const size = Math.hypot(item.transform?.[0] || 0, item.transform?.[1] || 0); if (size > 0) pdfInsights.fontSizes.push(size); } });
      try { const ops = await page.getOperatorList(); const paintOps = [pdfjsLib.OPS.paintImageXObject, pdfjsLib.OPS.paintJpegXObject, pdfjsLib.OPS.paintImageMaskXObject]; pdfInsights.imageCount += ops.fnArray.filter(fn => paintOps.includes(fn)).length; } catch (_) {}
      pages.push(content.items.map(item => item.str).join(" "));
    }
    cvText = pages.join("\n");
    if (cvText.trim().length < 60) {
      $("file-status").textContent = "No readable text found in this PDF.";
      return toast("This may be a scanned image PDF. Try a text-based PDF or paste your CV text.");
    }
    $("file-status").textContent = `✓ ${file.name} loaded · ${pdf.numPages} page(s)`;
    runScan();
  } catch (err) {
    console.error(err);
    $("file-status").textContent = "Could not read this PDF.";
    toast("We couldn't read that PDF. Please try another file.");
  }
}

const patterns = {
  contact: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test.bind(null),
  phone: /(?:\+?\d[\d\s().-]{7,}\d)/,
  summary: /\b(professional summary|profile|career summary|personal statement|objective)\b/i,
  experience: /\b(work experience|professional experience|employment history|experience)\b/i,
  education: /\b(education|academic background|qualifications)\b/i,
  skills: /\b(skills|core competencies|technical skills|key skills)\b/i,
  dates: /\b(19|20)\d{2}\b/,
  action: /\b(achieved|managed|developed|implemented|improved|created|led|analysed|analyzed|coordinated|delivered|increased|reduced|designed|supported|organised|organized|built|resolved|streamlined)\b/i,
  numbers: /\b\d+(?:\.\d+)?%?\b/
};

function analyse(text) {
  const t = text.replace(/\s+/g," ").trim();
  const headings = [patterns.experience, patterns.education, patterns.skills].filter(r=>r.test(t)).length;
  const misspellings = ["experiance","managment","responsibile","acheivement","acheived"," comunication","communcation","bussiness"," tehcnical","microsoft exel","proffesional","enviroment","analysys","recieve","seperate","definately","occured","adress","employement","qualifcation","qualificationss"];
  const spellingHits = misspellings.filter(w=>new RegExp(`\\b${escapeRegExp(w.trim())}\\b`,"i").test(t));
  const emojiCount = (t.match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu)||[]).length;
  const wordCount=t.split(/\s+/).filter(Boolean).length;
  const hasContact=/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(t)&&patterns.phone.test(t);
  const sectionOK=headings===3 && patterns.summary.test(t);
  const actionOK=patterns.action.test(t)&&patterns.numbers.test(t);
  const sizeValues=pdfInsights.fontSizes.filter(n=>n>0);
  const avgFont=sizeValues.length?sizeValues.reduce((a,b)=>a+b,0)/sizeValues.length:0;
  const oversized=sizeValues.filter(n=>n>22).length;
  const tiny=sizeValues.filter(n=>n<7).length;
  const extremeFonts=sizeValues.length>0 && (oversized/sizeValues.length>.08 || tiny/sizeValues.length>.12);
  const structureIssues=[];
  if(!patterns.experience.test(t))structureIssues.push("work experience section missing");
  if(!patterns.education.test(t))structureIssues.push("education section missing");
  if(!patterns.skills.test(t))structureIssues.push("skills section missing");
  if(!patterns.summary.test(t))structureIssues.push("professional profile missing");
  const keywordSet=["communication","problem solving","teamwork","leadership","project management","data analysis","reporting","Microsoft Excel","SQL","customer service","stakeholder management","requirements gathering","process improvement","documentation","time management"];
  const found=keywordSet.filter(k=>new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"),"i").test(t));
  const checks = [
    {name:"CV structure and organisation",weight:20,ok:sectionOK,partial:headings>=2,good:"Your CV has recognisable sections and a professional profile.",bad:"Organise your CV with clear Profile, Experience, Education and Skills sections.",mid:"Some key sections are present, but the structure needs improvement."},
    {name:"Spelling, grammar and punctuation",weight:20,ok:spellingHits.length===0 && /[.!?]/.test(t),partial:spellingHits.length<=2,good:"No common spelling errors were detected by the basic word checks.",bad:`Possible spelling errors found: ${spellingHits.join(", ")}. Review spelling and grammar throughout the CV.`,mid:"Review spelling, punctuation and sentence construction. A full grammar proofread is recommended."},
    {name:"ATS compatibility",weight:20,ok:headings>=3 && wordCount>=180 && wordCount<=1100 && emojiCount===0,partial:headings>=2 && wordCount>=100 && wordCount<=1400,good:"The text has standard sections and a practical length for ATS text extraction.",bad:"Use standard headings, selectable text and a simple single-column layout. Avoid placing key details in graphics or text boxes.",mid:"Some ATS-friendly signals are present. Simplify the layout and use standard section headings."},
    {name:"Font readability and formatting",weight:15,ok:pdfInsights.layoutAvailable?!extremeFonts && tiny===0:true,partial:pdfInsights.layoutAvailable?!extremeFonts:true,good:pdfInsights.layoutAvailable?"The extracted PDF font sizes appear reasonably consistent.":"Text-only review: visual font sizes cannot be assessed from pasted text.",bad:"Some text appears unusually large or very small. Use a consistent, readable font and sensible heading sizes.",mid:"Check font sizes and consistency visually. Use a simple professional font such as Arial, Calibri or Aptos."},
    {name:"Professional presentation and graphics",weight:10,ok:emojiCount===0 && (!pdfInsights.layoutAvailable || pdfInsights.imageCount<=1),partial:emojiCount<=2 && (!pdfInsights.layoutAvailable || pdfInsights.imageCount<=3),good:"No excessive emoji use or obvious image-heavy PDF content was detected.",bad:`Review decorative elements: ${emojiCount} emoji(s) and ${pdfInsights.imageCount} image object(s) detected in the PDF. Remove unnecessary graphics and keep important information as text.`,mid:"Limit emojis and decorative graphics. A small relevant logo or headshot is not automatically a problem."},
    {name:"Required information and completeness",weight:10,ok:hasContact && patterns.dates.test(t) && wordCount>=180,partial:hasContact || patterns.dates.test(t),good:"Contact details, date references and sufficient CV content were detected.",bad:"Include accurate contact details, education or employment dates, and relevant information about your experience.",mid:"Check that contact details, dates and relevant education or experience are complete."},
    {name:"Job description keyword matching",weight:5,ok:false,partial:false,good:"Job keywords can be assessed in the Job Match tab.",bad:"Use Job Match to compare your CV with a specific vacancy.",mid:"Use Job Match to compare your CV with a specific vacancy."}
  ];
  checks[6].ok=found.length>=4; checks[6].partial=found.length>=1;
  let score=0;
  checks.forEach(c=>score += c.weight*(c.ok?1:c.partial?.5:0));
  score=Math.round(score);
  const strengths=checks.filter(c=>c.ok).map(c=>c.good);
  const issues=checks.filter(c=>!c.ok).map(c=>c.partial?c.mid:c.bad);
  if(structureIssues.length) issues.push("Structure check: "+structureIssues.join(", ")+".");
  if(emojiCount) issues.push(`Remove or reduce the ${emojiCount} emoji(s) detected; use plain text headings and contact details.`);
  if(pdfInsights.layoutAvailable && pdfInsights.imageCount>0) issues.push(`PDF contains approximately ${pdfInsights.imageCount} image object(s). Check that no essential CV information is embedded in images.`);
  if(pdfInsights.layoutAvailable && extremeFonts) issues.push("The PDF contains unusually large or very small text compared with the rest of the document.");
  if(!pdfInsights.layoutAvailable) issues.push("Visual design checks (font size, font type and embedded images) require a PDF upload; pasted text does not contain that information.");
  if(strengths.length===0) strengths.push("The scan extracted CV text. Use the recommendations to improve it.");
  return {score,checks,strengths,issues,found,wordCount,charCount:t.length,diagnostics:{emojiCount,imageCount:pdfInsights.imageCount,fontSizesChecked:sizeValues.length,possibleSpellingErrors:spellingHits,pageCount:pdfInsights.pageCount,layoutAvailable:pdfInsights.layoutAvailable}};
}
function runScan() {
  const report=analyse(cvText);
  latestReport={...report,cvText,jobTitle:"",jobMatch:null};
  renderReport(report,"CV scan results");
  $("results").classList.remove("hidden");
  $("results").scrollIntoView({behavior:"smooth",block:"start"});
}
function renderReport(report,title) {
  $("report-title").textContent=title;
  $("score-number").textContent=report.score;
  $("score-ring").style.background=`conic-gradient(var(--gold) ${report.score*3.6}deg,#29262a 0deg)`;
  const label=report.score>=80?"Strong CV":report.score>=65?"Acceptable – improvements recommended":"Needs improvement – below 65%";
  $("score-label").textContent=label;
  $("score-summary").textContent=`We reviewed approximately ${report.wordCount} words and found ${report.issues.length} area(s) to improve.`;
  $("score-breakdown").innerHTML=report.checks.map(c=>{
    const points=Math.round(c.weight*(c.ok?1:c.partial?.5:0));
    return `<div class="metric"><div class="metric-top"><span>${escapeHTML(c.name)}</span><span>${points}/${c.weight}</span></div><div class="bar"><i style="width:${points/c.weight*100}%"></i></div></div>`;
  }).join("");
  $("strengths-list").innerHTML=report.strengths.map(x=>`<li>${escapeHTML(x)}</li>`).join("");
  $("issues-list").innerHTML=report.issues.length?report.issues.map(x=>`<li>${escapeHTML(x)}</li>`).join(""):"<li>No major gaps were detected in these basic checks. Keep tailoring your CV to each role.</li>";
  $("keyword-heading").textContent=report.jobMatch?"Job-specific keyword match":"General skills keyword check";
  $("keyword-summary").textContent=report.jobMatch?`Matched ${report.jobMatch.matched.length} of ${report.jobMatch.total} suggested keywords from the job description.`:"These are examples of commonly useful workplace and technical keywords. Only include skills you genuinely have.";
  const chips=report.jobMatch?[
    ...report.jobMatch.matched.map(k=>({k,yes:true})),
    ...report.jobMatch.missing.slice(0,18).map(k=>({k,yes:false}))
  ]:report.found.map(k=>({k,yes:true}));
  $("keyword-chips").innerHTML=chips.length?chips.map(x=>`<span class="chip ${x.yes?"":"missing"}">${x.yes?"✓ ":"＋ "}${escapeHTML(x.k)}</span>`).join(""):"<span class='muted'>No example keywords detected yet.</span>";
}
$("match-btn").addEventListener("click",()=>{
  if(cvText.length<60){toast("Upload or paste your CV in the CV Scan tab first.");document.querySelector('[data-tab="scan"]').click();return;}
  const job=$("job-description").value.trim();
  if(job.length<50)return toast("Please paste a fuller job description to get a useful comparison.");
  const words=job.toLowerCase().match(/[a-z][a-z+#.-]{2,}/g)||[];
  const stop=new Set("the and for with you your are will this that from have has our their they about into work role job candidate ability skills experience required requirements responsibilities including preferred".split(" "));
  const freq={};words.forEach(w=>{if(!stop.has(w))freq[w]=(freq[w]||0)+1;});
  const terms=Object.entries(freq).sort((a,b)=>b[1]-a[1]).map(x=>x[0]).filter(w=>w.length>2).slice(0,30);
  const matched=terms.filter(k=>new RegExp(`\\b${escapeRegExp(k)}\\b`,"i").test(cvText));
  const missing=terms.filter(k=>!matched.includes(k));
  const percent=terms.length?Math.round(matched.length/terms.length*100):0;
  const base=analyse(cvText);
  const result={...base,jobMatch:{matched,missing,total:terms.length,percent}};
  latestReport={...result,cvText,jobTitle:$("job-title").value.trim()||"Target role",jobDescription:job};
  renderReport(result,"Job match results");
  $("score-label").textContent=percent>=70?"Strong keyword overlap":percent>=45?"Some keyword overlap":"Low keyword overlap";
  $("score-summary").textContent=`Your CV contains ${matched.length} of ${terms.length} key terms identified in this job description (${percent}% keyword overlap).`;
  $("results").classList.remove("hidden");
  $("results").scrollIntoView({behavior:"smooth",block:"start"});
});
$("reset-btn").addEventListener("click",()=>{
  cvText="";latestReport=null;$("cv-file").value="";$("cv-text").value="";$("file-status").textContent="or drag and drop your PDF here";
  $("results").classList.add("hidden");$("job-description").value="";$("job-title").value="";
  document.querySelector('[data-tab="scan"]').click();window.scrollTo({top:0,behavior:"smooth"});
});
$("download-btn").addEventListener("click",()=>{
  if(!latestReport)return;
  const r=latestReport;
  const lines=["CV FIX PRO — CV ANALYSIS REPORT","================================",`Overall estimated score: ${r.score}/100`,`Words analysed: ${r.wordCount}`,`Minimum recommended benchmark: 65% (not an employer ATS pass mark)`,`Target role: ${r.jobTitle||"General CV scan"}`,"","STRENGTHS",...r.strengths.map(x=>"- "+x),"","AREAS TO IMPROVE",...r.issues.map(x=>"- "+x)];
  if(r.jobMatch)lines.push("","JOB KEYWORD MATCH",`Keyword overlap: ${r.jobMatch.percent}%`,"Matched: "+r.jobMatch.matched.join(", "),"Consider adding (only if accurate): "+r.jobMatch.missing.join(", "));
  lines.push("","Note: This is an educational estimate, not a score from an employer's ATS.");
  const blob=new Blob([lines.join("\n")],{type:"text/plain"});
  const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download="CV-Fix-Pro-Report.txt";a.click();URL.revokeObjectURL(a.href);
});
$("copy-btn").addEventListener("click",async()=>{
  if(!latestReport)return;
  const r=latestReport;const text=`CV FIX PRO SCORE: ${r.score}/100 (65% recommended benchmark)\n\nStrengths:\n${r.strengths.join("\n")}\n\nImprovements:\n${r.issues.join("\n")}`;
  try{await navigator.clipboard.writeText(text);toast("Summary copied.");}catch(e){toast("Copy isn't available in this browser.");}
});
function escapeHTML(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function escapeRegExp(s){return s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");}
let toastTimer;function toast(msg){const el=$("toast");el.textContent=msg;el.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove("show"),3000);}
