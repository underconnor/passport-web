import { Fragment, useEffect, useRef, useState, type PointerEvent } from "react";
import { api, ApiError, errorMessage } from "./api";
import "./study-survey.css";

export const surveyPath = "/surveys/winter-study";
const endpoint = "/surveys/winter-study";
const returnKey = "passport-survey-return";
export function rememberSurveyReturn() { try { sessionStorage.setItem(returnKey, String(Date.now())); } catch {} }
const initialSurvey = (() => {
  const direct = window.location.pathname.replace(/\/$/, "") === surveyPath;
  try {
    const saved = Number(sessionStorage.getItem(returnKey));
    sessionStorage.removeItem(returnKey);
    if (!direct && saved > 0 && Date.now() - saved < 10*60_000 && window.location.pathname === "/") {
      window.history.replaceState(null, "", surveyPath + window.location.search);
      return true;
    }
  } catch {}
  return direct;
})();
export function surveyInitialPath() { return initialSurvey; }

type Answer = { slots: number[]; unavailable: boolean; updatedAt: string };
type Definition = { title: string; question: string; timezone: string; days: string[]; startHour: number; slotsPerDay: number; slotMinutes: number; consentVersion: string };
type Form = { survey: Definition; identity: { displayName: string; studentId: string; membershipStatus: string }; response: Answer | null };
const membership = (s: string) => s === "active" ? "회원" : s === "revoked" ? "비회원" : "명부 확인 필요";
const time = (t: number) => String(11 + Math.floor(t/2)).padStart(2,"0") + ":" + (t%2 ? "30" : "00");

export function StudySurvey({ csrfToken, onUnauthorized, onReauthenticate }: { csrfToken: string; onUnauthorized: (failure: ApiError) => void; onReauthenticate: () => void }) {
  const [form,setForm] = useState<Form|null>(null);
  const [selected,setSelected] = useState<Set<number>>(new Set());
  const [unavailable,setUnavailable] = useState(false);
  const [consent,setConsent]=useState(false);
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [authRequired,setAuthRequired] = useState(false);
  const [saved,setSaved] = useState(false);
  const [attempt,setAttempt] = useState(0);
  const active = useRef<AbortController|null>(null);
  const mousePainted = useRef(false);
  const drag = useRef<{base:Set<number>; anchor:number; value:boolean; pointer:number}|null>(null);
  const unauthorized = useRef(onUnauthorized); unauthorized.current = onUnauthorized;
  function failure(e: unknown) {
    if(e instanceof ApiError && e.status===401) unauthorized.current(e);
    if(e instanceof ApiError && ["university_login_required","survey_student_id_required"].includes(e.code)) { setAuthRequired(true); setError("학교 인증 또는 학번을 갱신한 뒤 설문에 참여해 주세요."); }
    else setError(errorMessage(e));
  }
  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    setLoading(true); setForm(null); setError(""); setAuthRequired(false);
    api<Form>(endpoint,{signal:controller.signal}).then(v=>{
      if(controller.signal.aborted)return;
      setForm(v); setSelected(new Set(v.response?.slots??[])); setUnavailable(v.response?.unavailable??false); setSaved(Boolean(v.response));setConsent(Boolean(v.response));
    }).catch(e=>{if(!controller.signal.aborted)failure(e)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return ()=>controller.abort();
  }, [attempt]);
  useEffect(()=>()=>active.current?.abort(),[]);
  const disabled = busy || unavailable;
  function toggle(id:number) {
    if(disabled)return;
    setSaved(false); setSelected(prev=>{const next=new Set(prev); if(next.has(id))next.delete(id);else next.add(id);return next;});
  }
  function start(event:PointerEvent<HTMLDivElement>) {
    if(disabled || event.pointerType==="touch" || event.button!==0)return;
    const cell=(event.target as HTMLElement).closest<HTMLElement>("[data-slot]");
    if(!cell)return;
    const id=Number(cell.dataset.slot);
    event.preventDefault();
    mousePainted.current=true;
    drag.current={base:new Set(selected),anchor:id,value:!selected.has(id),pointer:event.pointerId};
    event.currentTarget.setPointerCapture(event.pointerId); paint(id);
  }
  function paint(id:number) {
    const d=drag.current;if(!d)return;
    const result=new Set(d.base);
    const aDay=Math.floor(d.anchor/24), bDay=Math.floor(id/24), aTime=d.anchor%24, bTime=id%24;
    for(let day=Math.min(aDay,bDay);day<=Math.max(aDay,bDay);day++)for(let t=Math.min(aTime,bTime);t<=Math.max(aTime,bTime);t++){const slot=day*24+t;if(d.value)result.add(slot);else result.delete(slot);}
    setSaved(false);setSelected(result);
  }
  function move(event:PointerEvent<HTMLDivElement>){if(!drag.current||drag.current.pointer!==event.pointerId)return;const cell=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>("[data-slot]");if(cell)paint(Number(cell.dataset.slot));}
  function stop(){drag.current=null;}
  function toggleDay(day:number) { if(disabled)return;setSaved(false);setSelected(prev=>{const next=new Set(prev);const all=Array.from({length:24},(_,i)=>day*24+i);const clear=all.every(x=>next.has(x));for(const i of all)clear?next.delete(i):next.add(i);return next;}); }
  async function submit() {
    if(!form||busy||!consent||(!unavailable&&!selected.size))return;
    setBusy(true);setError("");setSaved(false);
    const controller=new AbortController();active.current=controller;
    try {
      const {response}=await api<{response:Answer}>(endpoint,{method:"PUT",csrfToken,body:{slots:unavailable?[]:[...selected].sort((a,b)=>a-b),unavailable,consentAccepted:true,consentVersion:form.survey.consentVersion},signal:controller.signal});
      if(!controller.signal.aborted){setSelected(new Set(response.slots));setUnavailable(response.unavailable);setSaved(true);setForm({...form,response});}
    } catch(e){if(!controller.signal.aborted)failure(e)} finally{if(!controller.signal.aborted)setBusy(false)}
  }
  if(loading)return <section className="panel" aria-busy="true">설문을 불러오는 중…</section>;
  if(!form || authRequired)return <section className="panel survey-shell"><p role="alert">{error||"설문을 불러오지 못했습니다."}</p>{authRequired?<button onClick={onReauthenticate}>학교 인증 확인</button>:<button onClick={()=>setAttempt(v=>v+1)}>다시 시도</button>}</section>;
  return <section className="survey-shell" aria-labelledby="study-title">
    <header className="survey-intro"><span className="survey-kicker">OVERWORLD · STUDY</span><h2 id="study-title">{form.survey.title}</h2><p>방학 중 스터디 일정을 함께 정해요. 참여할 수 있는 시간대를 모두 선택해 주세요.</p></header>
    <div className="survey-person" aria-label="학교 인증 정보">
      <div><span>이름</span><strong>{form.identity.displayName}</strong></div><div><span>학번</span><strong>{form.identity.studentId}</strong></div><div><span>소모임 회원 여부</span><strong>{membership(form.identity.membershipStatus)}</strong></div>
      <small>학교 인증 정보로 자동 입력되며 수정할 수 없습니다.</small>
    </div>
    <div className="survey-question"><div className="survey-question-head"><div><h3>{form.survey.question}</h3><p>평일 · 한국시간(KST) · 30분 단위</p></div><button type="button" disabled={disabled||selected.size===0} onClick={()=>{setSelected(new Set());setSaved(false)}}>지우기</button></div>
    <div className="survey-legend"><span><i/>참여 가능</span><span>클릭하거나 드래그해 선택</span></div>
    <div className="survey-grid" aria-label="주간 시간표" onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      <span className="survey-tz">KST</span>{form.survey.days.map((day,d)=><button className="survey-day" key={day} type="button" disabled={disabled} onClick={()=>toggleDay(d)} aria-label={day+"요일 전체 선택 또는 해제"}>{day}</button>)}
      {Array.from({length:24},(_,t)=><Fragment key={t}><span className={"survey-time "+(t%2?"muted":"")}>{time(t)}</span>{form.survey.days.map((day,d)=>{const id=d*24+t;return <button key={id} type="button" className={"survey-cell "+(selected.has(id)?"selected":"")+(t%2?" half":"")} data-slot={id} aria-label={day+"요일 "+time(t)+"–"+time(t+1)} aria-pressed={selected.has(id)} disabled={disabled} onClick={event=>{if(event.detail===0||!mousePainted.current)toggle(id);mousePainted.current=false;}} onTouchStart={()=>{mousePainted.current=false}}/>} )}</Fragment>)}
      <span className="survey-time">23:00</span>
    </div>
    <label className="survey-unavailable"><input type="checkbox" checked={unavailable} disabled={busy} onChange={e=>{setUnavailable(e.target.checked);if(e.target.checked)setSelected(new Set());setSaved(false)}}/>참여 어려움 (희망하지 않음)</label></div>
    <div className="survey-submit"><p>이름·학번·소모임 회원 여부·선택 시간은 스터디 일정 조율에만 이용하며 담당 운영진만 확인합니다. 일정 조율 완료 후에는 운영진에게 응답 삭제 또는 동의 철회를 요청할 수 있습니다. 동의하지 않아도 기존 서비스 이용에 영향이 없습니다.</p>
      <label className="survey-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>{setConsent(e.target.checked);setSaved(false)}}/>개인정보 수집·이용에 동의합니다.</label>
      {error&&<p className="notice notice-error" role="alert">{error}</p>}
      {saved&&<p className="survey-success" role="status">응답을 저장했습니다. 다시 수정할 수 있어요.</p>}
      <div className="survey-submit-row"><span>{unavailable?"참여 어려움":selected.size+"개 시간대 선택"}</span><button className="primary" type="button" disabled={busy||!consent||(!unavailable&&!selected.size)} onClick={()=>void submit()}>{busy?"저장 중…":form.response?"응답 수정":"응답 제출"}</button></div>
    </div>
  </section>;
}
