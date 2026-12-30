import { Fragment, useEffect, useRef, useState, type PointerEvent } from "react";
import { api, ApiError, errorMessage } from "./api";
import "./study-survey.css";

type Answer = { slots: number[]; unavailable: boolean; updatedAt: string };
type Definition = { id: string; open: boolean; title: string; question: string; timezone: string; days: string[]; startHour: number; slotsPerDay: number; slotMinutes: number; consentVersion: string };
type Form = { survey: Definition; identity: { displayName: string; studentId: string; membershipStatus: string }; response: Answer | null };
const membership = (s: string) => s === "active" ? "회원" : s === "revoked" ? "비회원" : "명부 확인 필요";
const time = (t: number) => String(11 + Math.floor(t/2)).padStart(2,"0") + ":" + (t%2 ? "30" : "00");

export function StudySurvey({ id, csrfToken, onUnauthorized, onReauthenticate }: { id: string; csrfToken: string; onUnauthorized: (failure: ApiError) => void; onReauthenticate: () => void }) {
  const endpoint = "/surveys/"+id;
  const [form,setForm] = useState<Form|null>(null);
  const [selected,setSelected] = useState<Set<number>>(new Set());
  const [unavailable,setUnavailable] = useState(false);
  const consentDialog = useRef<HTMLDialogElement>(null);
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
    else if(e instanceof ApiError && e.code==="survey_closed") {setError("이 설문은 마감되었습니다.");setAttempt(v=>v+1);}
    else if(e instanceof ApiError && e.code==="survey_not_found")setError("존재하지 않는 설문 링크입니다.");
    else setError(errorMessage(e));
  }
  useEffect(() => {
    const controller = new AbortController();
    active.current = controller;
    setLoading(true); setForm(null); setError(""); setAuthRequired(false);
    api<Form>(endpoint,{signal:controller.signal}).then(v=>{
      if(controller.signal.aborted)return;
      setForm(v); setSelected(new Set(v.response?.slots??[])); setUnavailable(v.response?.unavailable??false); setSaved(Boolean(v.response));
    }).catch(e=>{if(!controller.signal.aborted)failure(e)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return ()=>controller.abort();
  }, [attempt,id]);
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
  function requestSubmit() {
    if(form?.response) void submit();
    else consentDialog.current?.showModal();
  }
  async function submit() {
    if(!form||!form.survey.open||busy||(!unavailable&&!selected.size))return;
    setBusy(true);setError("");setSaved(false);
    const controller=new AbortController();active.current=controller;
    try {
      const {response}=await api<{response:Answer}>(endpoint,{method:"PUT",csrfToken,body:{slots:unavailable?[]:[...selected].sort((a,b)=>a-b),unavailable,consentAccepted:true,consentVersion:form.survey.consentVersion},signal:controller.signal});
      if(!controller.signal.aborted){setSelected(new Set(response.slots));setUnavailable(response.unavailable);setSaved(true);setForm({...form,response});}
    } catch(e){if(!controller.signal.aborted)failure(e)} finally{if(!controller.signal.aborted)setBusy(false)}
  }
  if(loading)return <section className="panel" aria-busy="true">설문을 불러오는 중…</section>;
  if(!form || authRequired)return <section className="panel survey-shell"><p role="alert">{error||"설문을 불러오지 못했습니다."}</p>{authRequired?<button onClick={onReauthenticate}>학교 인증 확인</button>:<button onClick={()=>setAttempt(v=>v+1)}>다시 시도</button>}</section>;
  if(!form.survey.open)return <section className="survey-shell"><header className="survey-intro"><h2>{form.survey.title}</h2><p>이 설문은 마감되었습니다.</p>{form.response&&<p>제출한 응답은 저장되어 있습니다.</p>}</header></section>;
  return <section className="survey-shell" aria-labelledby="study-title">
    <header className="survey-intro"><h2 id="study-title">{form.survey.title}</h2></header>
    <div className="survey-person" aria-labelledby="survey-person-title">
      <h3 id="survey-person-title">회원정보</h3>
      <div><span>학번</span><strong>{form.identity.studentId}</strong></div><div><span>이름</span><strong>{form.identity.displayName}</strong></div><div><span>소모임 회원 여부</span><strong>{membership(form.identity.membershipStatus)}</strong></div>
    </div>
    <div className="survey-question"><div className="survey-question-head"><h3>{form.survey.question}</h3><button type="button" disabled={disabled||selected.size===0} onClick={()=>{setSelected(new Set());setSaved(false)}}>지우기</button></div>
    <div className="survey-grid" aria-label="주간 시간표" onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      <span aria-hidden="true"/>{form.survey.days.map((day,d)=><button className="survey-day" key={day} type="button" disabled={disabled} onClick={()=>toggleDay(d)} aria-label={day+"요일 전체 선택 또는 해제"}>{day}</button>)}
      {Array.from({length:24},(_,t)=><Fragment key={t}><span className={"survey-time "+(t%2?"muted":"")}>{time(t)}</span>{form.survey.days.map((day,d)=>{const id=d*24+t;return <button key={id} type="button" className={"survey-cell "+(selected.has(id)?"selected":"")+(t%2?" half":"")} data-slot={id} aria-label={day+"요일 "+time(t)+"–"+time(t+1)} aria-pressed={selected.has(id)} disabled={disabled} onClick={event=>{if(event.detail===0||!mousePainted.current)toggle(id);mousePainted.current=false;}} onTouchStart={()=>{mousePainted.current=false}}/>} )}</Fragment>)}
      <span className="survey-time">23:00</span>
    </div>
    <label className="survey-unavailable"><input type="checkbox" checked={unavailable} disabled={busy} onChange={e=>{setUnavailable(e.target.checked);if(e.target.checked)setSelected(new Set());setSaved(false)}}/>참여 어려움 (희망하지 않음)</label></div>
    <div className="survey-submit">
      {error&&<p className="notice notice-error" role="alert">{error}</p>}
      {saved&&<p className="survey-success" role="status">응답을 저장했습니다.</p>}
      <button className="primary survey-submit-button" type="button" disabled={busy||(!unavailable&&!selected.size)} onClick={requestSubmit}>{busy?"저장 중…":form.response?"응답 수정":"제출"}</button>
      <dialog className="survey-confirm" ref={consentDialog} aria-labelledby="survey-confirm-title">
        <h3 id="survey-confirm-title">응답 제출</h3>
        <p>이름·학번·소모임 회원 여부·선택 시간은 일정 조율에만 이용되며 담당 운영진만 확인합니다. 일정 조율 후 운영진에게 삭제 또는 동의 철회를 요청할 수 있습니다. 동의하지 않아도 기존 서비스 이용에 영향이 없습니다.</p>
        <div className="survey-confirm-actions"><button type="button" onClick={()=>consentDialog.current?.close()}>취소</button><button className="primary" type="button" onClick={()=>{consentDialog.current?.close();void submit()}}>동의하고 제출</button></div>
      </dialog>
    </div>
  </section>;
}
