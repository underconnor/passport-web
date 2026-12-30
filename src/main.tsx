import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SurveyPage, surveyRoute } from "./SurveyPage";
import "./styles.css";

const id=surveyRoute(),root=createRoot(document.getElementById("root")!);
if(id)root.render(<StrictMode><SurveyPage id={id}/></StrictMode>);
else if(window.location.pathname.startsWith("/s/"))root.render(<main className="survey-standalone"><section className="survey-login-card"><h1>잘못된 설문 링크입니다.</h1></section></main>);
else void import("./App").then(({App})=>root.render(<StrictMode><App/></StrictMode>));
