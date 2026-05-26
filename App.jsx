import React, { useEffect, useMemo, useRef, useState } from "react";
import { WifiOff, Mic, XCircle, Download, RefreshCcw, Search, Link2, Plus, Settings2, AlertCircle, CheckCircle2 } from "lucide-react";

import Button from "./components/ui/Button.jsx";
import Input from "./components/ui/Input.jsx";
import Textarea from "./components/ui/Textarea.jsx";
import Label from "./components/ui/Label.jsx";
import Badge from "./components/ui/Badge.jsx";
import Progress from "./components/ui/Progress.jsx";
import Separator from "./components/ui/Separator.jsx";
import Select from "./components/ui/Select.jsx";
import { Card, CardContent, CardHeader, CardTitle } from "./components/ui/Card.jsx";

const API_BASE = "/api";

function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }
function pad2(n){ const x=Math.floor(n); return x<10?`0${x}`:`${x}`; }
function formatTime(seconds){
  if(!Number.isFinite(seconds)) return "00:00";
  const s=Math.max(0, Math.floor(seconds));
  const h=Math.floor(s/3600);
  const m=Math.floor((s%3600)/60);
  const sec=s%60;
  return h>0?`${pad2(h)}:${pad2(m)}:${pad2(sec)}`:`${pad2(m)}:${pad2(sec)}`;
}
function ragFromScore(scorePct){
  const s=Number(scorePct);
  if(!Number.isFinite(s)) return "";
  if(s<60) return "Red";
  if(s>=60 && s<=69) return "Amber";
  return "Green";
}
function ragColor(rag){
  switch((rag||"").toLowerCase()){
    case 'red': return 'bg-red-100 text-red-800 border-red-200';
    case 'amber': return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'green': return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    default: return 'bg-slate-100 text-slate-800 border-slate-200';
  }
}
function confidenceBadgeColor(level){
  switch(level){
    case 'High': return 'bg-emerald-100 text-emerald-900 border-emerald-200';
    case 'Medium': return 'bg-amber-100 text-amber-900 border-amber-200';
    case 'Low': return 'bg-slate-100 text-slate-800 border-slate-200';
    default: return 'bg-red-50 text-red-800 border-red-200';
  }
}
function sentimentHintFromText(t){
  const text=(t||"").toLowerCase();
  const pos=["good","clear","confident","strong","excellent","well","aligned","implemented","answered","understanding","potential","decent","effective"];
  const neg=["struggle","unable","poor","not able","didn't","couldn't","confused","nervous","fillers","basic","weak","vague","incorrect","improper","incomplete","not precise","not to the point","noise","could not hear"];
  let p=0,n=0;
  for(const w of pos) if(text.includes(w)) p+=1;
  for(const w of neg) if(text.includes(w)) n+=1;
  return {p,n};
}
function polarityFromText(t){
  const {p,n}=sentimentHintFromText(t);
  if(p-n>=2) return 'Positive';
  if(n-p>=2) return 'Negative';
  return 'Neutral';
}
function normalizeText(text){
  return (text||"")
    .toLowerCase()
    .replace(/[\u2019']/g,"'")
    .replace(/[^a-z0-9\s']/g,' ')
    .replace(/\s+/g,' ')
    .trim();
}
function tokenize(text){
  return normalizeText(text).split(' ').map(t=>t.trim()).filter(Boolean);
}
function bigrams(tokens){
  const out=[];
  for(let i=0;i<tokens.length-1;i++) out.push(tokens[i]+" "+tokens[i+1]);
  return out;
}
function jaccard(aTokens,bTokens){
  const a=new Set(aTokens), b=new Set(bTokens);
  if(!a.size || !b.size) return 0;
  let inter=0;
  for(const t of a) if(b.has(t)) inter+=1;
  const union=a.size+b.size-inter;
  return union?inter/union:0;
}
function cosineSim(vecA, vecB){
  let dot=0, a2=0, b2=0;
  for(const k in vecA){
    const av=vecA[k];
    a2+=av*av;
    dot+=av*(vecB[k]||0);
  }
  for(const k in vecB) b2+=vecB[k]*vecB[k];
  if(a2===0 || b2===0) return 0;
  return dot/(Math.sqrt(a2)*Math.sqrt(b2));
}
function tf(tokens){
  const m=Object.create(null);
  for(const t of tokens) m[t]=(m[t]||0)+1;
  const len=tokens.length||1;
  for(const k in m) m[k]=m[k]/len;
  return m;
}
function buildIdf(docsTokens){
  const df=Object.create(null);
  const N=docsTokens.length||1;
  for(const toks of docsTokens){
    const seen=new Set(toks);
    for(const t of seen) df[t]=(df[t]||0)+1;
  }
  const idf=Object.create(null);
  for(const t in df) idf[t]=Math.log(1+N/(1+df[t]));
  return idf;
}
function tfidf(tokens,idf){
  const tfMap=tf(tokens);
  const out=Object.create(null);
  for(const t in tfMap) out[t]=tfMap[t]*(idf[t]||0);
  return out;
}
function detectDimension(claimText){
  const t=normalizeText(claimText);
  const rules=[
    {dim:'Hands-on', keys:['hands on','hands-on','practice','implementation','implemented','performed','demo','coding','configured']},
    {dim:'Knowledge', keys:['concept','basics','fundamental','understanding','scenario','module','terminology','client copy','security','roles','user']},
    {dim:'Communication', keys:['communication','articulation','clarity','to the point','precise','confident','fillers','english','present','explain']},
    {dim:'Attitude', keys:['attitude','professional','eye contact','nervous','polite']},
    {dim:'Noise/Audio', keys:['noise','could not hear','audio','disturbance','mic','background']},
    {dim:'Out-of-scope?', keys:['out of scope','out-of-syllabus','not in syllabus','not covered','curriculum']},
  ];
  for(const r of rules){ for(const k of r.keys){ if(t.includes(k)) return r.dim; } }
  return 'General';
}
function confidenceFromScore(score){
  if(score>=0.45) return 'High';
  if(score>=0.28) return 'Medium';
  if(score>=0.18) return 'Low';
  return 'None';
}
function rubricLabel(score){
  const s=Number(score);
  if(!Number.isFinite(s)) return '';
  if(s>=4.5) return 'Strong';
  if(s>=3.5) return 'Good';
  if(s>=2.5) return 'Developing';
  return 'Needs improvement';
}
function average(nums){
  const valid=nums.filter(x=>Number.isFinite(x));
  if(!valid.length) return NaN;
  return valid.reduce((a,b)=>a+b,0)/valid.length;
}

function getMockTranscriptSegments(){
  return [
    { id: 'm1', startSec: 12, endSec: 48, speaker: 'Evaluator', text: 'Please walk me through your project contribution and the key modules you worked on.' },
    { id: 'm2', startSec: 49, endSec: 110, speaker: 'Candidate', text: 'I worked on role administration and user provisioning. For the project, I implemented basic workflows and documented the approach.' },
    { id: 'm3', startSec: 111, endSec: 170, speaker: 'Evaluator', text: 'Explain client copy concepts and how you would monitor the system health.' },
    { id: 'm4', startSec: 171, endSec: 245, speaker: 'Candidate', text: 'I am not fully sure about the client copy steps. For monitoring, I can check basic logs, but I need to revisit the exact transactions.' },
    { id: 'm5', startSec: 246, endSec: 320, speaker: 'Evaluator', text: 'Any closing notes on what you would improve next?' },
    { id: 'm6', startSec: 321, endSec: 390, speaker: 'Candidate', text: 'I will improve hands-on practice and reduce fillers while explaining concepts more clearly.' },
  ];
}

export default function App(){
  const videoRef = useRef(null);

  const [videoFile, setVideoFile] = useState(null);
  const [videoUrl, setVideoUrl] = useState('');
  const [videoMeta, setVideoMeta] = useState({ durationSec: NaN });
  const [maxPlayedSec, setMaxPlayedSec] = useState(0);

  const [meta, setMeta] = useState({ candidateId: '', candidateName: '', cohort: '', track: '', evaluatorName: '' });
  const [evaluator, setEvaluator] = useState({ scorePct: '', evaluatorRag: '', feedbackText: '' });
  const [rubric, setRubric] = useState({ knowledge: 3, handsOn: 3, communication: 3, attitude: 3 });

  const [evidence, setEvidence] = useState([]);
  const [newEvidence, setNewEvidence] = useState({ category: 'Knowledge', note: '', severity: 2 });

  const [transcriptionStatus, setTranscriptionStatus] = useState('Not started');
  const [transcriptSegments, setTranscriptSegments] = useState([]);
  const [transcriptQuery, setTranscriptQuery] = useState('');

  const [demoFallbackEnabled, setDemoFallbackEnabled] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(false);

  const [evidenceLinks, setEvidenceLinks] = useState([]);
  const [mappingMode, setMappingMode] = useState('Enhanced');
  const [pollEverySec, setPollEverySec] = useState(5);
  const [maxPollAttempts, setMaxPollAttempts] = useState(36);
  const cancelPollRef = useRef(false);

  const expectedRag = useMemo(()=>ragFromScore(evaluator.scorePct),[evaluator.scorePct]);

  const ragMismatch = useMemo(()=>{
    if(!expectedRag || !evaluator.evaluatorRag) return false;
    return expectedRag.toLowerCase() !== evaluator.evaluatorRag.toLowerCase();
  },[expectedRag, evaluator.evaluatorRag]);

  const sentiment = useMemo(()=>sentimentHintFromText(evaluator.feedbackText),[evaluator.feedbackText]);

  const feedbackVsScoreMismatch = useMemo(()=>{
    const s=Number(evaluator.scorePct);
    if(!Number.isFinite(s)) return false;
    const positive = sentiment.p - sentiment.n;
    if(s<60 && positive>=2) return true;
    if(s>=70 && positive<=-2) return true;
    return false;
  },[evaluator.scorePct, sentiment]);

  const watchPct = useMemo(()=>{
    const d=Number(videoMeta.durationSec);
    if(!Number.isFinite(d) || d<=0) return 0;
    return clamp((maxPlayedSec/d)*100,0,100);
  },[maxPlayedSec, videoMeta.durationSec]);

  const coveragePct = useMemo(()=>{
    const d=Number(videoMeta.durationSec);
    if(!Number.isFinite(d) || d<=0) return 0;
    const bucket=300;
    const totalBuckets=Math.max(1, Math.ceil(d/bucket));
    const covered=new Set(
      evidence.map(e=>Number(e.timeSec)).filter(t=>Number.isFinite(t) && t>=0).map(t=>Math.floor(t/bucket))
    );
    return clamp((covered.size/totalBuckets)*100,0,100);
  },[evidence, videoMeta.durationSec]);

  const issues = useMemo(()=>{
    const list=[];
    const s=Number(evaluator.scorePct);
    if(evaluator.scorePct!=='' && !Number.isFinite(s)) list.push('Score must be a number (0-100).');
    if(Number.isFinite(s) && (s<0 || s>100)) list.push('Score must be between 0 and 100.');
    if(evaluator.evaluatorRag && !['Red','Amber','Green'].includes(evaluator.evaluatorRag)) list.push('Evaluator RAG must be Red, Amber, or Green.');
    if(ragMismatch) list.push('Evaluator RAG does not match the score-based RAG rule (Red<60, Amber 60-69, Green≥70).');
    if(feedbackVsScoreMismatch) list.push('Evaluator feedback tone appears inconsistent with the numeric score (heuristic check).');
    if(videoUrl && watchPct<85) list.push('Video watch coverage is below 85% — consider reviewing the remaining segments.');
    if(videoUrl && coveragePct<60) list.push('Evidence coverage is below 60% of 5-min buckets — add timestamped notes across the video.');
    if(evaluator.feedbackText.trim().length<40) list.push('Evaluator feedback is quite short — add specific observations (knowledge/hands-on/communication).');
    if(!evidence.length) list.push('No timestamped evidence captured yet — add a few key moments to support the rating.');
    if((transcriptionStatus==='Succeeded' || transcriptionStatus==='Demo Mode') && !transcriptSegments.length) list.push('Transcription completed but no segments were loaded.');

    const totalClaims=evidenceLinks.length;
    if(totalClaims){
      const none=evidenceLinks.filter(x=>!x.matches?.length).length;
      const contradictions=evidenceLinks.filter(x=>x.hasContradiction).length;
      const low=evidenceLinks.filter(x=>x.bestConfidence==='Low' || x.bestConfidence==='None').length;
      if(none) list.push(`${none}/${totalClaims} feedback claim(s) have no supporting transcript evidence (based on similarity search).`);
      if(low) list.push(`${low}/${totalClaims} feedback claim(s) have only low-confidence evidence. Consider manual review.`);
      if(contradictions) list.push(`${contradictions}/${totalClaims} claim(s) show possible contradiction between feedback tone and matched transcript segments.`);
    }
    return list;
  },[evaluator, ragMismatch, feedbackVsScoreMismatch, videoUrl, watchPct, coveragePct, evidence.length, transcriptionStatus, transcriptSegments.length, evidenceLinks]);

  const appSummary = useMemo(()=>{
    const avgRubric=average([rubric.knowledge, rubric.handsOn, rubric.communication, rubric.attitude]);
    const band=rubricLabel(avgRubric);
    return [
      `Candidate: ${meta.candidateName || '(not provided)'} (${meta.candidateId || 'ID not provided'})`,
      `Track/Cohort: ${meta.track || '(not provided)'} / ${meta.cohort || '(not provided)'}`,
      `Rubric: ${band}${Number.isFinite(avgRubric) ? ` (avg ${avgRubric.toFixed(1)}/5)` : ''}`,
      expectedRag ? `Score-based RAG (rule): ${expectedRag} (${evaluator.scorePct}% )` : 'Score-based RAG (rule): (score not provided)',
      `Review coverage: watched ~${Math.round(watchPct)}% • evidence coverage ~${Math.round(coveragePct)}%`,
      transcriptSegments.length ? `Transcript segments: ${transcriptSegments.length} (English)` : 'Transcript: not generated yet',
      isDemoMode ? 'Demo Mode: ON (mock transcript used)' : 'Demo Mode: OFF',
    ].join('\n');
  },[meta, rubric, expectedRag, evaluator.scorePct, watchPct, coveragePct, transcriptSegments.length, isDemoMode]);

  const appFeedback = useMemo(()=>{
    const avgRubric=average([rubric.knowledge, rubric.handsOn, rubric.communication, rubric.attitude]);
    const band=rubricLabel(avgRubric);

    const strengths=[]; const gaps=[];
    const dims=[
      {k:'knowledge', label:'Concept clarity'},
      {k:'handsOn', label:'Hands-on application'},
      {k:'communication', label:'Communication'},
      {k:'attitude', label:'Professional attitude'},
    ];
    for(const d of dims){
      const v=Number(rubric[d.k]);
      if(!Number.isFinite(v)) continue;
      if(v>=4) strengths.push(d.label);
      if(v<=2) gaps.push(d.label);
    }

    const topEvidence=[...evidence].sort((a,b)=>(b.severity||0)-(a.severity||0)).slice(0,4);
    const evidenceLine=topEvidence.length ? topEvidence.map(e=>`${formatTime(e.timeSec)} — ${e.category}: ${e.note}`).join('\n') : 'No timestamped evidence captured yet.';

    return [
      'App Feedback (draft)',
      '—',
      'Overall assessment:',
      Number.isFinite(avgRubric)
        ? `Based on rubric ratings and review notes, the candidate is ${band.toLowerCase()} overall. ${strengths.length ? `Strengths observed in: ${strengths.join(', ')}.` : ''} ${gaps.length ? `Key gaps in: ${gaps.join(', ')}.` : ''}`
        : 'Provide rubric ratings to generate an overall assessment.',
      '',
      'Evidence highlights:',
      evidenceLine,
    ].join('\n');
  },[rubric, evidence]);

  useEffect(()=>{
    if(!videoFile) return;
    const url=URL.createObjectURL(videoFile);
    setVideoUrl(url);
    return ()=>URL.revokeObjectURL(url);
  },[videoFile]);

  const onLoadedMetadata=()=>{
    const v=videoRef.current; if(!v) return;
    setVideoMeta({ durationSec: v.duration });
  };

  const onTimeUpdate=()=>{
    const v=videoRef.current; if(!v) return;
    setMaxPlayedSec(prev=>Math.max(prev, v.currentTime||0));
  };

  const addEvidenceNow=()=>{
    const v=videoRef.current;
    const timeSec=v?.currentTime ?? 0;
    const note=newEvidence.note.trim();
    if(!note) return;
    setEvidence(prev=>[
      ...prev,
      { id: (crypto?.randomUUID?crypto.randomUUID():`${Date.now()}_${Math.random()}`), timeSec, category: newEvidence.category, note, severity: Number(newEvidence.severity)||2 }
    ]);
    setNewEvidence(x=>({ ...x, note: '' }));
  };

  const startTranscriptionEnglish = async ()=>{
    if(!meta.candidateId){ alert('Please enter Candidate ID before starting transcription'); return; }
    cancelPollRef.current=false;
    setIsDemoMode(false);

    try{
      setTranscriptionStatus('Starting');
      const startRes=await fetch(`${API_BASE}/cases/${encodeURIComponent(meta.candidateId)}/transcription/start`, {
        method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ language:'en-US' })
      });
      if(!startRes.ok) throw new Error('Failed to start transcription');

      let status='Running';
      let attempts=0;
      setTranscriptionStatus(status);

      while((status==='Running' || status==='Starting') && !cancelPollRef.current){
        attempts+=1;
        if(attempts>maxPollAttempts) throw new Error('Polling limit reached');
        await new Promise(res=>setTimeout(res, Math.max(2,pollEverySec)*1000));

        const statusRes=await fetch(`${API_BASE}/cases/${encodeURIComponent(meta.candidateId)}/transcription/status`);
        if(!statusRes.ok) throw new Error('Failed to fetch transcription status');
        const statusData=await statusRes.json();
        status = statusData.status || statusData.state || status;
        setTranscriptionStatus(status);
        if(status==='Failed') throw new Error('Transcription failed');
        if(status==='Succeeded' || status==='Completed') break;
      }

      if(cancelPollRef.current){ setTranscriptionStatus('Cancelled'); return; }

      const resultRes=await fetch(`${API_BASE}/cases/${encodeURIComponent(meta.candidateId)}/transcription/result`);
      if(!resultRes.ok) throw new Error('Failed to fetch transcription result');
      const resultData=await resultRes.json();

      const segs=(resultData.segments||[]).map((s,idx)=>({
        id: s.id || `seg_${idx}`,
        startSec: Number(s.startSec ?? s.offsetSec ?? 0),
        endSec: Number(s.endSec ?? (Number(s.startSec ?? 0) + Number(s.durationSec ?? 0)) ?? 0),
        speaker: s.speaker || s.speakerId || '',
        text: s.text || s.displayText || '',
      }));

      setTranscriptSegments(segs);
      setTranscriptionStatus('Succeeded');
      setEvidenceLinks([]);
    } catch(err){
      console.warn('Transcription backend failed:', err);
      if(!demoFallbackEnabled){
        setTranscriptionStatus('Failed');
        alert('Transcription failed and demo fallback is disabled.');
        return;
      }
      setIsDemoMode(true);
      setTranscriptSegments(getMockTranscriptSegments());
      setTranscriptionStatus('Demo Mode');
      setEvidenceLinks([]);
    }
  };

  const cancelTranscriptionPolling = ()=>{ cancelPollRef.current=true; };

  const filteredSegments = useMemo(()=>{
    const q=transcriptQuery.trim().toLowerCase();
    if(!q) return transcriptSegments;
    return transcriptSegments.filter(s=>(s.text||'').toLowerCase().includes(q) || (s.speaker||'').toLowerCase().includes(q));
  },[transcriptSegments, transcriptQuery]);

  const buildEvidenceLinks = ()=>{
    const fb=evaluator.feedbackText.trim();
    if(!fb || !transcriptSegments.length){ setEvidenceLinks([]); return; }

    const parts = fb.split(/\n|\.|;|\*/).map(p=>p.trim()).filter(p=>p.length>=10).slice(0,16);

    const transcriptTokens = transcriptSegments.map(s=>tokenize(s.text));
    const idf = buildIdf(transcriptTokens);
    const transcriptVecs = transcriptTokens.map(toks=>tfidf(toks, idf));

    const links=[];
    for(const part of parts){
      const claimTokens=tokenize(part);
      const claimBigrams=bigrams(claimTokens);
      const claimVec=tfidf(claimTokens, idf);
      const claimPol=polarityFromText(part);
      const dim=detectDimension(part);

      const scored = transcriptSegments.map((seg,idx)=>{
        const segTokens=transcriptTokens[idx];
        const segBigrams=bigrams(segTokens);
        const jac1=jaccard(claimTokens, segTokens);
        const jac2=jaccard(claimBigrams, segBigrams);
        const cos=cosineSim(claimVec, transcriptVecs[idx]);
        const score = mappingMode==='Basic' ? 0.6*jac1 + 0.4*cos : 0.45*cos + 0.35*jac1 + 0.2*jac2;
        const segPol=polarityFromText(seg.text);
        const contradiction = (claimPol==='Positive' && segPol==='Negative') || (claimPol==='Negative' && segPol==='Positive');
        return { seg, score, segPol, contradiction };
      }).sort((a,b)=>b.score-a.score);

      const top=scored.filter(x=>x.score>=0.12).slice(0,4);
      const best=top[0];
      const bestScore=best?best.score:0;
      const bestConf=confidenceFromScore(bestScore);
      const hasContradiction = top.some(x=>x.contradiction);

      links.push({
        claim: part,
        dimension: dim,
        claimPolarity: claimPol,
        bestScore: Number(bestScore.toFixed(2)),
        bestConfidence: bestConf,
        hasContradiction,
        matches: top.map(t=>({
          id: t.seg.id,
          startSec: t.seg.startSec,
          endSec: t.seg.endSec,
          speaker: t.seg.speaker,
          text: t.seg.text,
          score: Number(t.score.toFixed(2)),
          segmentPolarity: t.segPol,
          contradiction: t.contradiction,
          confidence: confidenceFromScore(t.score),
        })),
      });
    }
    setEvidenceLinks(links);
  };

  const evidenceSummary = useMemo(()=>{
    if(!evidenceLinks.length) return null;
    const dims={};
    for(const l of evidenceLinks){
      const k=l.dimension||'General';
      dims[k]=dims[k]||{ total:0, none:0, contradictions:0, weak:0 };
      dims[k].total+=1;
      if(!l.matches?.length) dims[k].none+=1;
      if(l.hasContradiction) dims[k].contradictions+=1;
      if(l.bestConfidence==='Low' || l.bestConfidence==='None') dims[k].weak+=1;
    }
    return dims;
  },[evidenceLinks]);

  const exportReport = ()=>{
    const payload={
      meta,
      video:{ fileName: videoFile?.name||'', durationSec:Number(videoMeta.durationSec), watchPct:Math.round(watchPct), evidenceCoveragePct:Math.round(coveragePct) },
      evaluator:{ ...evaluator, expectedRagRule: expectedRag },
      transcription:{ language:'en-US', status: transcriptionStatus, demoMode: isDemoMode, segmentCount: transcriptSegments.length, segments: transcriptSegments },
      rubric,
      evidence: evidence.slice().sort((a,b)=>a.timeSec-b.timeSec).map(e=>({ ...e, time: formatTime(e.timeSec) })),
      evidenceIntelligence:{ mappingMode, links: evidenceLinks },
      validation:{ issues, ragRule:'Red < 60, Amber 60-69, Green >= 70' },
      appOutput:{ summary: appSummary, feedback: appFeedback },
      exportedAt: new Date().toISOString(),
    };
    const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob);
    const a=document.createElement('a');
    a.href=url;
    a.download=`video-eval-review_${meta.candidateId || 'candidate'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const resetAll = ()=>{
    setVideoFile(null);
    setVideoUrl('');
    setVideoMeta({ durationSec: NaN });
    setMaxPlayedSec(0);
    setMeta({ candidateId:'', candidateName:'', cohort:'', track:'', evaluatorName:'' });
    setEvaluator({ scorePct:'', evaluatorRag:'', feedbackText:'' });
    setRubric({ knowledge:3, handsOn:3, communication:3, attitude:3 });
    setEvidence([]);
    setNewEvidence({ category:'Knowledge', note:'', severity:2 });
    setTranscriptionStatus('Not started');
    setTranscriptSegments([]);
    setTranscriptQuery('');
    setEvidenceLinks([]);
    setIsDemoMode(false);
    cancelPollRef.current=false;
  };

  const transcriptionRunning = ['Starting','Running'].includes(transcriptionStatus);

  return (
    <div className='min-h-screen bg-slate-50 p-4 md:p-8'>
      <div className='mx-auto max-w-6xl space-y-6'>
        <div className='flex flex-col gap-2 md:flex-row md:items-end md:justify-between'>
          <div>
            <h1 className='text-2xl md:text-3xl font-semibold text-slate-900'>Video Evaluation Review App</h1>
            <p className='text-slate-600'>Production build: backend transcription when available, demo fallback when not.</p>
          </div>
          <div className='flex gap-2'>
            <Button variant='outline' onClick={resetAll}><RefreshCcw className='h-4 w-4' /> Reset</Button>
            <Button onClick={exportReport}><Download className='h-4 w-4' /> Export JSON</Button>
          </div>
        </div>

        {isDemoMode ? (
          <div className='flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-amber-900'>
            <WifiOff className='h-5 w-5 mt-0.5' />
            <div className='space-y-1'>
              <div className='font-semibold'>Demo Mode is ON</div>
              <div className='text-sm'>Backend endpoints were not reachable. A safe mock transcript was loaded so your demo continues without errors.</div>
            </div>
          </div>
        ) : null}

        <div className='grid grid-cols-1 lg:grid-cols-3 gap-6'>
          <Card className='lg:col-span-2'>
            <CardHeader><CardTitle>1) Video review + transcript</CardTitle></CardHeader>
            <CardContent className='space-y-4'>
              <div className='grid grid-cols-1 md:grid-cols-2 gap-4'>
                <div className='space-y-2'>
                  <Label>Upload recording (mp4/webm)</Label>
                  <Input type='file' accept='video/*' onChange={(e)=>setVideoFile(e.target.files?.[0]||null)} />
                  <p className='text-xs text-slate-500'>Tip: For demos, local upload is easiest.</p>
                </div>
                <div className='space-y-2'>
                  <Label>Or paste a video URL (optional)</Label>
                  <Input placeholder='https://...' value={videoFile ? '' : videoUrl} onChange={(e)=>setVideoUrl(e.target.value)} disabled={!!videoFile} />
                  <p className='text-xs text-slate-500'>Note: Hosted links may block playback due to auth/CORS.</p>
                </div>
              </div>

              {videoUrl ? (
                <div className='space-y-3'>
                  <video ref={videoRef} src={videoUrl} controls className='w-full rounded-2xl bg-black' onLoadedMetadata={onLoadedMetadata} onTimeUpdate={onTimeUpdate} />

                  <div className='grid grid-cols-1 md:grid-cols-3 gap-4'>
                    <Card><CardContent className='p-4 space-y-1'><div className='text-xs text-slate-500'>Duration</div><div className='text-lg font-semibold'>{formatTime(videoMeta.durationSec)}</div></CardContent></Card>
                    <Card><CardContent className='p-4 space-y-2'><div className='flex items-center justify-between'><div className='text-xs text-slate-500'>Watched</div><div className='text-xs font-medium'>{Math.round(watchPct)}%</div></div><Progress value={watchPct} /></CardContent></Card>
                    <Card><CardContent className='p-4 space-y-2'><div className='flex items-center justify-between'><div className='text-xs text-slate-500'>Evidence coverage</div><div className='text-xs font-medium'>{Math.round(coveragePct)}%</div></div><Progress value={coveragePct} /></CardContent></Card>
                  </div>

                  <Separator />

                  <div className='flex flex-col gap-3 rounded-2xl border bg-white p-4'>
                    <div className='flex flex-col md:flex-row md:items-center md:justify-between gap-3'>
                      <div className='space-y-1'>
                        <div className='text-sm font-medium text-slate-800'>Transcript (English)</div>
                        <div className='text-xs text-slate-500'>Status: <span className='font-medium'>{transcriptionStatus}</span> • Language: en-US</div>
                      </div>
                      <div className='flex flex-wrap gap-2'>
                        <Button variant='outline' onClick={startTranscriptionEnglish} disabled={!videoUrl || transcriptionRunning}><Mic className='h-4 w-4' /> Start transcription</Button>
                        <Button variant='outline' onClick={cancelTranscriptionPolling} disabled={!transcriptionRunning}><XCircle className='h-4 w-4' /> Cancel</Button>
                        <Button onClick={buildEvidenceLinks} disabled={!evaluator.feedbackText.trim() || !transcriptSegments.length}><Link2 className='h-4 w-4' /> Link feedback to evidence</Button>
                      </div>
                    </div>

                    <div className='grid grid-cols-1 md:grid-cols-12 gap-3 items-end'>
                      <div className='md:col-span-7 space-y-2'>
                        <Label>Search transcript</Label>
                        <div className='relative'>
                          <Search className='absolute left-3 top-2.5 h-4 w-4 text-slate-400' />
                          <Input value={transcriptQuery} onChange={(e)=>setTranscriptQuery(e.target.value)} placeholder='Search by keyword or speaker…' className='pl-9' />
                        </div>
                      </div>
                      <div className='md:col-span-5 space-y-2'>
                        <Label className='flex items-center gap-2'><Settings2 className='h-4 w-4' /> Demo & Mapping</Label>
                        <div className='grid grid-cols-2 gap-2'>
                          <Select value={mappingMode} onChange={(e)=>setMappingMode(e.target.value)}>
                            <option value='Enhanced'>Enhanced</option>
                            <option value='Basic'>Basic</option>
                          </Select>
                          <Button variant='outline' onClick={()=>setTranscriptQuery('')}>Clear</Button>
                        </div>
                        <div className='flex items-center justify-between rounded-2xl border bg-slate-50 p-2'>
                          <div className='text-xs text-slate-700'>Demo fallback</div>
                          <Button variant={demoFallbackEnabled ? 'default' : 'outline'} size='sm' onClick={()=>setDemoFallbackEnabled(v=>!v)}>
                            {demoFallbackEnabled ? 'Enabled' : 'Disabled'}
                          </Button>
                        </div>
                        <div className='grid grid-cols-2 gap-2'>
                          <div className='space-y-1'><div className='text-[11px] text-slate-500'>Poll every (sec)</div><Input type='number' min={2} max={60} value={pollEverySec} onChange={(e)=>setPollEverySec(Number(e.target.value)||5)} className='h-9' /></div>
                          <div className='space-y-1'><div className='text-[11px] text-slate-500'>Max attempts</div><Input type='number' min={5} max={120} value={maxPollAttempts} onChange={(e)=>setMaxPollAttempts(Number(e.target.value)||36)} className='h-9' /></div>
                        </div>
                      </div>

                      <div className='md:col-span-12 space-y-2'>
                        <div className='flex items-center justify-between'><div className='text-sm font-medium text-slate-800'>Transcript segments</div><div className='text-xs text-slate-500'>Showing {filteredSegments.length}/{transcriptSegments.length}</div></div>
                        {!transcriptSegments.length ? (
                          <div className='rounded-2xl border border-dashed bg-white p-6 text-sm text-slate-600'>Run transcription to populate segments.</div>
                        ) : (
                          <div className='space-y-2'>
                            {filteredSegments.map((s)=>(
                              <div key={s.id} className='rounded-2xl border bg-white p-3'>
                                <div className='flex flex-wrap items-center gap-2'>
                                  <Button variant='outline' size='sm' onClick={()=>jumpTo(s.startSec)}>{formatTime(s.startSec)}</Button>
                                  <Badge className='bg-slate-100'>{s.speaker || 'Speaker'}</Badge>
                                  <div className='text-xs text-slate-500'>{formatTime(s.startSec)}–{formatTime(s.endSec)}</div>
                                </div>
                                <div className='mt-2 text-sm text-slate-700'>{s.text}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {evidenceLinks.length ? (
                      <>
                        <Separator />
                        <div className='space-y-3'>
                          <div className='flex items-center justify-between'><div className='text-sm font-medium text-slate-800'>Feedback ↔ Evidence (Upgraded)</div><Badge>{evidenceLinks.length} claim(s)</Badge></div>

                          {evidenceSummary ? (
                            <div className='grid grid-cols-1 md:grid-cols-3 gap-3'>
                              {Object.entries(evidenceSummary).map(([k,v])=>(
                                <div key={k} className='rounded-2xl border bg-white p-3'>
                                  <div className='text-xs text-slate-500'>Dimension</div>
                                  <div className='text-sm font-semibold text-slate-900'>{k}</div>
                                  <div className='mt-2 text-xs text-slate-700'>Total: {v.total} • No evidence: {v.none} • Weak: {v.weak} • Contradictions: {v.contradictions}</div>
                                </div>
                              ))}
                            </div>
                          ) : null}

                          <div className='space-y-2'>
                            {evidenceLinks.map((l,idx)=>(
                              <div key={idx} className='rounded-2xl border bg-white p-3'>
                                <div className='text-sm font-medium text-slate-900'>Claim: <span className='font-normal'>{l.claim}</span></div>
                                <div className='mt-1 flex flex-wrap gap-2 items-center'>
                                  <Badge className='bg-slate-100'>{l.dimension}</Badge>
                                  <Badge className={`border ${confidenceBadgeColor(l.bestConfidence)}`}>{l.bestConfidence} ({l.bestScore})</Badge>
                                  <Badge className='border bg-white'>Tone: {l.claimPolarity}</Badge>
                                  {l.hasContradiction ? (<Badge className='border bg-red-50 text-red-800 border-red-200'>Possible contradiction</Badge>) : null}
                                </div>
                                <div className='mt-3 space-y-2'>
                                  {l.matches?.length ? (
                                    l.matches.map((m)=>(
                                      <div key={`${m.id}_${m.startSec}`} className='rounded-2xl bg-slate-50 p-3'>
                                        <div className='flex flex-wrap items-center gap-2'>
                                          <Button size='sm' variant='outline' onClick={()=>jumpTo(m.startSec)}>{formatTime(m.startSec)}</Button>
                                          <Badge className='bg-slate-100'>{m.speaker || 'Speaker'}</Badge>
                                          <Badge className={`border ${confidenceBadgeColor(m.confidence)}`}>match {m.score}</Badge>
                                          <Badge className='border bg-white'>Tone: {m.segmentPolarity}</Badge>
                                          {m.contradiction ? (<Badge className='border bg-red-50 text-red-800 border-red-200'>Contradiction</Badge>) : null}
                                        </div>
                                        <div className='mt-2 text-sm text-slate-700'>{m.text}</div>
                                      </div>
                                    ))
                                  ) : (
                                    <div className='text-sm text-slate-600'>No supporting transcript segments found for this claim. Please review manually.</div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                          <div className='text-xs text-slate-500'>Evidence intelligence uses token overlap + bigram overlap + TF-IDF cosine similarity. Contradiction flags are heuristic.</div>
                        </div>
                      </>
                    ) : null}
                  </div>

                  <Separator />

                  <div className='grid grid-cols-1 md:grid-cols-12 gap-3 items-end'>
                    <div className='md:col-span-3 space-y-2'>
                      <Label>Category</Label>
                      <Select value={newEvidence.category} onChange={(e)=>setNewEvidence(x=>({ ...x, category: e.target.value }))}>
                        <option value='Knowledge'>Knowledge</option>
                        <option value='Hands-on'>Hands-on</option>
                        <option value='Communication'>Communication</option>
                        <option value='Attitude'>Attitude</option>
                        <option value='Out-of-scope?'>Out-of-scope?</option>
                      </Select>
                    </div>
                    <div className='md:col-span-7 space-y-2'>
                      <Label>Evidence note (timestamp captured from current playback position)</Label>
                      <Input value={newEvidence.note} onChange={(e)=>setNewEvidence(x=>({ ...x, note: e.target.value }))} placeholder='e.g., struggled to explain client copy steps; needed prompts' />
                    </div>
                    <div className='md:col-span-2 space-y-2'>
                      <Label>Severity</Label>
                      <Select value={String(newEvidence.severity)} onChange={(e)=>setNewEvidence(x=>({ ...x, severity: Number(e.target.value) }))}>
                        <option value='1'>1 (minor)</option>
                        <option value='2'>2 (medium)</option>
                        <option value='3'>3 (major)</option>
                      </Select>
                    </div>
                    <div className='md:col-span-12 flex justify-end'>
                      <Button onClick={addEvidenceNow} disabled={!newEvidence.note.trim()}><Plus className='h-4 w-4' /> Add evidence at {formatTime(videoRef.current?.currentTime || 0)}</Button>
                    </div>
                  </div>

                  <div className='space-y-2'>
                    <div className='flex items-center justify-between'><div className='text-sm font-medium text-slate-800'>Evidence log</div><div className='text-xs text-slate-500'>{evidence.length} item(s)</div></div>
                    <div className='space-y-2'>
                      {evidence.slice().sort((a,b)=>a.timeSec-b.timeSec).map((e)=>(
                        <div key={e.id} className='flex flex-col md:flex-row md:items-center md:justify-between gap-2 rounded-2xl border bg-white p-3'>
                          <div className='min-w-0'>
                            <div className='flex items-center gap-2'>
                              <Button variant='outline' size='sm' onClick={()=>jumpTo(e.timeSec)}>{formatTime(e.timeSec)}</Button>
                              <Badge className={`border ${ragColor(e.severity===3?'Red':e.severity===2?'Amber':'Green')}`}>Sev {e.severity}</Badge>
                              <Badge className='bg-slate-100'>{e.category}</Badge>
                            </div>
                            <div className='mt-1 text-sm text-slate-700 truncate'>{e.note}</div>
                          </div>
                          <div className='flex gap-2 justify-end'><Button variant='ghost' size='sm' onClick={()=>removeEvidence(e.id)}>Remove</Button></div>
                        </div>
                      ))}
                      {!evidence.length ? (
                        <div className='rounded-2xl border border-dashed bg-white p-6 text-sm text-slate-600'>Add timestamped notes while you review to support decisions and reduce disputes.</div>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : (
                <div className='rounded-2xl border border-dashed bg-white p-8 text-slate-600'>Upload a video to start the review.</div>
              )}
            </CardContent>
          </Card>

          <div className='space-y-6'>
            <Card>
              <CardHeader><CardTitle>2) Candidate & evaluator details</CardTitle></CardHeader>
              <CardContent className='space-y-4'>
                <div className='grid grid-cols-1 gap-3'>
                  <div className='space-y-2'><Label>Candidate ID</Label><Input value={meta.candidateId} onChange={(e)=>setMeta(x=>({ ...x, candidateId: e.target.value }))} /></div>
                  <div className='space-y-2'><Label>Candidate name</Label><Input value={meta.candidateName} onChange={(e)=>setMeta(x=>({ ...x, candidateName: e.target.value }))} /></div>
                  <div className='grid grid-cols-2 gap-3'>
                    <div className='space-y-2'><Label>Cohort</Label><Input value={meta.cohort} onChange={(e)=>setMeta(x=>({ ...x, cohort: e.target.value }))} /></div>
                    <div className='space-y-2'><Label>Track</Label><Input value={meta.track} onChange={(e)=>setMeta(x=>({ ...x, track: e.target.value }))} /></div>
                  </div>
                  <div className='space-y-2'><Label>Evaluator</Label><Input value={meta.evaluatorName} onChange={(e)=>setMeta(x=>({ ...x, evaluatorName: e.target.value }))} /></div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>3) Evaluator submission</CardTitle></CardHeader>
              <CardContent className='space-y-4'>
                <div className='grid grid-cols-2 gap-3'>
                  <div className='space-y-2'><Label>Score (%)</Label><Input value={evaluator.scorePct} onChange={(e)=>setEvaluator(x=>({ ...x, scorePct: e.target.value }))} placeholder='e.g., 68' /></div>
                  <div className='space-y-2'>
                    <Label>Evaluator RAG</Label>
                    <Select value={evaluator.evaluatorRag} onChange={(e)=>setEvaluator(x=>({ ...x, evaluatorRag: e.target.value }))}>
                      <option value=''>Select</option>
                      <option value='Red'>Red</option>
                      <option value='Amber'>Amber</option>
                      <option value='Green'>Green</option>
                    </Select>
                  </div>
                </div>

                <div className='flex items-center justify-between rounded-2xl border bg-white p-3'>
                  <div>
                    <div className='text-xs text-slate-500'>Score-based RAG rule</div>
                    <div className='text-sm font-medium'>Red &lt; 60 | Amber 60–69 | Green ≥ 70</div>
                  </div>
                  <div className='flex items-center gap-2'>
                    <Badge className={`border ${ragColor(expectedRag)}`}>Expected: {expectedRag || '—'}</Badge>
                    <Badge className={`border ${ragColor(evaluator.evaluatorRag)}`}>Evaluator: {evaluator.evaluatorRag || '—'}</Badge>
                  </div>
                </div>

                <div className='space-y-2'>
                  <Label>Evaluator feedback</Label>
                  <Textarea value={evaluator.feedbackText} onChange={(e)=>setEvaluator(x=>({ ...x, feedbackText: e.target.value }))} placeholder='Paste the evaluator feedback here…' className='min-h-[120px]' />
                  <div className='text-xs text-slate-500'>Quick check: positive keywords {sentiment.p}, negative keywords {sentiment.n} (heuristic).</div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>4) App rubric (reviewer-assigned)</CardTitle></CardHeader>
              <CardContent className='space-y-4'>
                {[{key:'knowledge',label:'Concept clarity'},{key:'handsOn',label:'Hands-on application'},{key:'communication',label:'Communication'},{key:'attitude',label:'Professional attitude'}].map((d)=>(
                  <div key={d.key} className='space-y-2'>
                    <div className='flex items-center justify-between'><Label>{d.label}</Label><div className='text-xs text-slate-600'>{rubric[d.key]}/5</div></div>
                    <input type='range' min={1} max={5} step={0.5} value={rubric[d.key]} onChange={(e)=>setRubric(x=>({ ...x, [d.key]: Number(e.target.value) }))} className='w-full' />
                    <div className='text-xs text-slate-500'>{rubricLabel(rubric[d.key])}</div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>5) Validation & output</CardTitle></CardHeader>
              <CardContent className='space-y-4'>
                <div className='space-y-2'>
                  <div className='flex items-center justify-between'><div className='text-sm font-medium'>Checks</div><Badge>{issues.length} issue(s)</Badge></div>
                  <div className='space-y-2'>
                    {issues.map((msg,idx)=>(
                      <div key={idx} className='flex gap-2 rounded-2xl border bg-white p-3 text-sm'>
                        <AlertCircle className='h-4 w-4 text-amber-600 mt-0.5' />
                        <div className='text-slate-700'>{msg}</div>
                      </div>
                    ))}
                    {!issues.length ? (
                      <div className='flex gap-2 rounded-2xl border bg-white p-3 text-sm'>
                        <CheckCircle2 className='h-4 w-4 text-emerald-600 mt-0.5' />
                        <div className='text-slate-700'>No issues detected. Export the report for audit trail.</div>
                      </div>
                    ) : null}
                  </div>
                </div>

                <Separator />

                <div className='space-y-2'><div className='text-sm font-medium'>App summary</div><Textarea value={appSummary} readOnly className='min-h-[140px]' /></div>
                <div className='space-y-2'><div className='text-sm font-medium'>App feedback (draft)</div><Textarea value={appFeedback} readOnly className='min-h-[200px]' /></div>

                <div className='text-xs text-slate-500'>Note: The app highlights evidence and flags mismatches/contradictions; final review decisions remain with the human reviewer.</div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
