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
  const grid = useRef<HTMLDivElement>(null);
  const currentSelection = useRef(selected); currentSelection.current=selected;
  const [busy,setBusy] = useState(false);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [authRequired,setAuthRequired] = useState(false);

  const [attempt,setAttempt] = useState(0);
  const active = useRef<AbortController|null>(null);
  const drag = useRef<{base:Set<number>; anchor:number; value:boolean; pointer:number}|null>(null);
  const unauthorized = useRef(onUnauthorized); unauthorized.current = onUnauthorized;
  function failure(e: unknown) {
    if(e instanceof ApiError && e.status===401) unauthorized.current(e);
    if(e instanceof ApiError && ["university_login_required","survey_student_id_required"].includes(e.code)) { setAuthRequired(true); setError("학교 인증 또는 학번을 갱신한 뒤 설문에 참여해 주세요."); }
    else if(e instanceof ApiError && e.code==="survey_already_submitted"){setAttempt(v=>v+1);}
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
      setForm(v); setSelected(new Set(v.response?.slots??[])); setUnavailable(v.response?.unavailable??false); 
    }).catch(e=>{if(!controller.signal.aborted)failure(e)}).finally(()=>{if(!controller.signal.aborted)setLoading(false)});
    return ()=>controller.abort();
  }, [attempt,id]);
  useEffect(()=>()=>active.current?.abort(),[]);
  const disabled = busy || unavailable || Boolean(form?.response);
  const disabledRef = useRef(disabled); disabledRef.current=disabled;
  function toggle(id:number) {
    if(disabled)return;
     setSelected(prev=>{const next=new Set(prev); if(next.has(id))next.delete(id);else next.add(id);return next;});
  }
  function start(event:PointerEvent<HTMLDivElement>) {
    if(disabled || event.pointerType==="touch" || !event.isPrimary || event.button!==0)return;
    const cell=(event.target as HTMLElement).closest<HTMLElement>("[data-slot]");
    if(!cell)return;
    const id=Number(cell.dataset.slot);
    event.preventDefault();
    beginPaint(id,event.pointerId);
    event.currentTarget.setPointerCapture(event.pointerId); paint(id);
  }
  function beginPaint(id:number,pointer:number) {
    const base = new Set(currentSelection.current);
    drag.current={base,anchor:id,value:!base.has(id),pointer};
  }
  function paint(id:number) {
    const d=drag.current;if(!d)return;
    const result=new Set(d.base);
    const aDay=Math.floor(d.anchor/24), bDay=Math.floor(id/24), aTime=d.anchor%24, bTime=id%24;
    for(let day=Math.min(aDay,bDay);day<=Math.max(aDay,bDay);day++)for(let t=Math.min(aTime,bTime);t<=Math.max(aTime,bTime);t++){const slot=day*24+t;if(d.value)result.add(slot);else result.delete(slot);}
    setSelected(result);
  }
  function move(event:PointerEvent<HTMLDivElement>){if(!drag.current||drag.current.pointer!==event.pointerId)return;const cell=document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLElement>("[data-slot]");if(cell)paint(Number(cell.dataset.slot));}
  function stop(event:PointerEvent<HTMLDivElement>){if(drag.current?.pointer===event.pointerId)drag.current=null;}
  // A quick touch swipe scrolls normally. A stationary hold arms a paint gesture,
  // and only its first actual movement cancels scrolling.
  useEffect(()=>{
    const el=grid.current;if(!el)return;
    let gesture:{identifier:number;id:number;x:number;y:number;armed:boolean;painting:boolean;scrolling:boolean;timer:ReturnType<typeof setTimeout>}|null=null;
    const clear=()=>{if(gesture)clearTimeout(gesture.timer);gesture=null;drag.current=null;delete el.dataset.touchSelecting;};
    const startTouch=(e:TouchEvent)=>{
      if(gesture){clear();return;}
      const cell=(e.target as HTMLElement).closest<HTMLElement>("[data-slot]");
      if(disabledRef.current||!cell||e.touches.length!==1)return;
      const touch=e.touches[0]!;
      gesture={identifier:touch.identifier,id:Number(cell.dataset.slot),x:touch.clientX,y:touch.clientY,armed:false,painting:false,scrolling:false,timer:setTimeout(()=>{
        if(gesture&&!gesture.scrolling){gesture.armed=true;el.dataset.touchSelecting="true";}
      },260)};
    };
    const moveTouch=(e:TouchEvent)=>{
      const g=gesture;if(!g||g.scrolling)return;
      if(e.touches.length!==1||disabledRef.current){clear();return;}
      const touch=Array.from(e.touches).find(t=>t.identifier===g.identifier);if(!touch)return;
      if(!g.armed){
        if(Math.hypot(touch.clientX-g.x,touch.clientY-g.y)>7||!e.cancelable){g.scrolling=true;clearTimeout(g.timer);}
        return;
      }
      if(!e.cancelable){clear();return;}
      e.preventDefault();
      if(!g.painting){g.painting=true;beginPaint(g.id,-1);paint(g.id);}
      const cell=document.elementFromPoint(touch.clientX,touch.clientY)?.closest<HTMLElement>("[data-slot]");
      if(cell&&el.contains(cell))paint(Number(cell.dataset.slot));
    };
    const endTouch=(e:TouchEvent)=>{
      const g=gesture;if(!g)return;
      if(!g.scrolling&&!disabledRef.current){
        if(e.cancelable)e.preventDefault();
        if(!g.painting)setSelected(prev=>{const next=new Set(prev);if(next.has(g.id))next.delete(g.id);else next.add(g.id);return next;});
      }
      clear();
    };
    el.addEventListener("touchstart",startTouch,{passive:true});
    el.addEventListener("touchmove",moveTouch,{passive:false});
    el.addEventListener("touchend",endTouch,{passive:false});
    el.addEventListener("touchcancel",clear);
    return ()=>{clear();el.removeEventListener("touchstart",startTouch);el.removeEventListener("touchmove",moveTouch);el.removeEventListener("touchend",endTouch);el.removeEventListener("touchcancel",clear);};
  },[loading,Boolean(form),Boolean(form?.response),form?.survey.open]);
  function toggleDay(day:number) { if(disabled)return;setSelected(prev=>{const next=new Set(prev);const all=Array.from({length:24},(_,i)=>day*24+i);const clear=all.every(x=>next.has(x));for(const i of all)clear?next.delete(i):next.add(i);return next;}); }
  async function submit() {
    if(!form||form.response||!form.survey.open||busy||(!unavailable&&!selected.size))return;
    setBusy(true);setError("");
    const controller=new AbortController();active.current=controller;
    try {
      const {response}=await api<{response:Answer}>(endpoint,{method:"PUT",csrfToken,body:{slots:unavailable?[]:[...selected].sort((a,b)=>a-b),unavailable,consentAccepted:true,consentVersion:form.survey.consentVersion},signal:controller.signal});
      if(!controller.signal.aborted){setSelected(new Set(response.slots));setUnavailable(response.unavailable);setForm({...form,response});}
    } catch(e){if(!controller.signal.aborted)failure(e)} finally{if(!controller.signal.aborted)setBusy(false)}
  }
  if(loading)return <section className="panel" aria-busy="true">설문을 불러오는 중…</section>;
  if(!form || authRequired)return <section className="panel survey-shell"><p role="alert">{error||"설문을 불러오지 못했습니다."}</p>{authRequired?<button onClick={onReauthenticate}>학교 인증 확인</button>:<button onClick={()=>setAttempt(v=>v+1)}>다시 시도</button>}</section>;
  if(form.response)return <section className="survey-shell"><div className="survey-complete" role="status"><svg className="survey-check" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="40"/><path d="M24 40l11 11 22-24"/></svg><h2>제출 완료</h2></div></section>;
  if(!form.survey.open)return <section className="survey-shell"><header className="survey-intro"><h2>{form.survey.title}</h2><p>이 설문은 마감되었습니다.</p>{form.response&&<p>제출한 응답은 저장되어 있습니다.</p>}</header></section>;
  return <section className="survey-shell" aria-labelledby="study-title">
    <header className="survey-intro"><h2 id="study-title">{form.survey.title}</h2></header>
    <div className="survey-person" aria-labelledby="survey-person-title">
      <h3 id="survey-person-title">회원정보</h3>
      <div><span>학번</span><strong>{form.identity.studentId}</strong></div><div><span>이름</span><strong>{form.identity.displayName}</strong></div><div><span>소모임 회원 여부</span><strong>{membership(form.identity.membershipStatus)}</strong></div>
    </div>
    <div className="survey-question"><div className="survey-question-head"><h3>{form.survey.question}</h3><button type="button" disabled={disabled||selected.size===0} onClick={()=>{setSelected(new Set());}}>지우기</button></div>
    <p className="survey-touch-hint">길게 눌러 드래그 선택</p>
    <div ref={grid} className="survey-grid" aria-label="주간 시간표" onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      <span aria-hidden="true"/>{form.survey.days.map((day,d)=><button className="survey-day" key={day} type="button" disabled={disabled} onClick={()=>toggleDay(d)} aria-label={day+"요일 전체 선택 또는 해제"}>{day}</button>)}
      {Array.from({length:24},(_,t)=><Fragment key={t}><span className={"survey-time "+(t%2?"muted":"")}>{time(t)}</span>{form.survey.days.map((day,d)=>{const id=d*24+t;return <button key={id} type="button" className={"survey-cell "+(selected.has(id)?"selected":"")+(t%2?" half":"")} data-slot={id} aria-label={day+"요일 "+time(t)+"–"+time(t+1)} aria-pressed={selected.has(id)} disabled={disabled} onClick={event=>{if(event.detail===0)toggle(id);}} onContextMenu={event=>event.preventDefault()}/>} )}</Fragment>)}
      <span className="survey-time">23:00</span>
    </div>
    <label className="survey-unavailable"><input type="checkbox" checked={unavailable} disabled={busy} onChange={e=>{setUnavailable(e.target.checked);if(e.target.checked)setSelected(new Set());}}/>참여 어려움 (희망하지 않음)</label></div>
    <div className="survey-submit">
      {error&&<p className="notice notice-error" role="alert">{error}</p>}
      <button className="primary survey-submit-button" type="button" disabled={busy||(!unavailable&&!selected.size)} onClick={()=>void submit()}>{busy?"제출 중…":"제출"}</button>
      <p className="survey-purpose">회원정보와 응답은 일정 조율에만 이용되며 담당 운영진만 확인합니다. 제출 후 수정할 수 없습니다.</p>
    </div>
  </section>;
}
