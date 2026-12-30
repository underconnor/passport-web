import { useEffect, useState } from "react";
import { api, errorMessage, type AuthSession, type PrivacyNotice, type UniversityStart } from "./api";
import { schoolLoginDestination, universityCallbackError } from "./auth";
import { privacyNotice } from "./privacy";
import { PrivacyConsent } from "./PrivacyConsent";
import { StudySurvey } from "./StudySurvey";
import "./study-survey.css";
const prefix="/s/", key="passport-survey-return";
const pattern=/^\/s\/([A-Za-z0-9_-]{8})\/?$/;
export function surveyRoute():string|null {
  const current=pattern.exec(window.location.pathname);
  try {
    const saved=JSON.parse(sessionStorage.getItem(key)??"null") as {id:string;at:number}|null;
    sessionStorage.removeItem(key);
    if(current)return current[1]??null;
    if(window.location.pathname==="/" && saved && /^[A-Za-z0-9_-]{8}$/.test(saved.id) && Date.now()-saved.at>=0 && Date.now()-saved.at<10*60_000){
      window.history.replaceState(null,"",prefix+saved.id+window.location.search);
      return saved.id;
    }
  } catch {}
  return current?.[1]??null;
}
const callback=new URLSearchParams(window.location.search).get("auth_error");
export function SurveyPage({id}:{id:string}){
  const [session,setSession]=useState<AuthSession|null>(null);
  const [notice,setNotice]=useState<PrivacyNotice|null>(null);
  const [consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[forceLogin,setForceLogin]=useState(false),[error,setError]=useState(universityCallbackError(callback)),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    document.title="Overworld 설문";
    if(callback!==null)window.history.replaceState(null,"",prefix+id);
    const controller=new AbortController();
    api<AuthSession>("/auth/session",{signal:controller.signal}).then(v=>{if(!controller.signal.aborted)setSession(v)}).catch(e=>{if(!controller.signal.aborted)setError(errorMessage(e))});
    return()=>controller.abort();
  },[id,attempt]);
  useEffect(()=>{
    if(session?.authenticated&&!forceLogin)return;
    const controller=new AbortController();setNotice(null);setConsent(false);
    api<unknown>("/privacy",{signal:controller.signal}).then(v=>{if(!controller.signal.aborted)setNotice(privacyNotice(v))}).catch(e=>{if(!controller.signal.aborted)setError(errorMessage(e))});
    return()=>controller.abort();
  },[session?.authenticated,forceLogin,attempt]);
  async function login(){
    if(!session||!notice||!consent||busy)return;
    setBusy(true);setError("");
    try{
      const result=await api<UniversityStart>("/auth/university/start",{method:"POST",csrfToken:session.csrfToken,body:{consent:{accepted:true,version:notice.version}}});
      const url=schoolLoginDestination(result.url);
      try{sessionStorage.setItem(key,JSON.stringify({id,at:Date.now()}))}catch{throw new Error("이 브라우저에서 로그인 후 설문으로 돌아갈 수 없습니다. 브라우저 저장소 접근을 허용해 주세요.")}
      window.location.assign(url);
    }catch(e){setError(errorMessage(e));setBusy(false)}
  }
  return <main className="survey-standalone">
    {session?.authenticated&&!forceLogin?<StudySurvey id={id} csrfToken={session.csrfToken} onUnauthorized={()=>{setSession(null);setForceLogin(true);setAttempt(v=>v+1)}} onReauthenticate={()=>setForceLogin(true)}/>:<section className="survey-login-card">
      <div className="survey-mark"><img src="/assets/brand-verified-passport.svg" alt="" width="26" height="26"/>Overworld</div>
      <h1>설문에 참여하려면<br/>로그인해 주세요.</h1><p className="survey-login-hint">학교 인증으로 이름과 학번을 확인합니다.</p>
      {error&&<p className="notice notice-error" role="alert">{error}</p>}
      <PrivacyConsent notice={notice} accepted={consent} onChange={setConsent} loading={!notice&&!error} error={error} onRetry={()=>setAttempt(v=>v+1)} disabled={busy}/>
      <button className="survey-login-submit" disabled={!session||session.authMode!=="university"||!consent||!notice||busy} onClick={()=>void login()}>{busy?"이동 중…":"학교 계정으로 로그인"}</button>
    </section>}
  </main>;
}
