"use client";

import Image from "next/image";
import { useRef, useState, useSyncExternalStore } from "react";
import { importPrompt, loadChoices, storage, topics, type Selection } from "@/lib/design-review/importReview";
import { Current, Proposed } from "./examples";
import ui from "./review.module.css";

const subscribe = () => () => {};
export default function Page() {
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  return ready ? <Review/> : <main>Загружаем сравнение…</main>;
}

function Review() {
  const [initial] = useState(() => {
    try {
      return { value:loadChoices(localStorage.getItem(storage)), error:false };
    } catch {
      return { value:{}, error:true };
    }
  });
  const [choices,setChoices] = useState<Selection>(initial.value);
  const [error,setError] = useState(initial.error);
  const [active,setActive] = useState(0);
  const [feedback,setFeedback] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const topic = topics[active];
  const choice = choices[topic.id] ?? {enabled:false,comment:""};
  const count = topics.filter(t=>choices[t.id]?.enabled).length;
  const prompt = importPrompt(choices);
  const persist = (next:Selection) => {
    setChoices(next);
    setFeedback("");
    try {
      localStorage.setItem(storage,JSON.stringify(next));
      setError(false);
    } catch { setError(true); }
  };
  const change = (patch:Partial<typeof choice>) => persist({...choices,[topic.id]:{...choice,...patch}});
  const copy = async () => {
    const text = field.current;
    if (!text || !prompt) return;
    text.focus();
    text.select();
    try {
      await navigator.clipboard.writeText(prompt);
      setFeedback("Текст скопирован.");
    } catch { setFeedback("Текст выделен. Нажмите Cmd/Ctrl+C для копирования."); }
  };
  const go = (i:number) => {
    setActive(i);
    document.getElementById("review-topic")?.scrollIntoView({block:"start"});
  };
  return <main className={ui.page}>
    <header className={ui.header}>
      <Image unoptimized src="/gant/logo-bb.png" alt="Business Booster" width={88} height={40} priority/>
      <div><h1>Проверка импорта часов</h1><p>Time Tracker и Time Doctor · Интерактивный макет</p></div>
      <a href="#implementation">К выбранным решениям ({count}/{topics.length}) ↓</a>
    </header>
    <div className={ui.layout}>
      <nav aria-label="Разделы макета">
        <b>Решения по импорту</b>
        {topics.map((item,i)=><button key={item.id} onClick={()=>setActive(i)} aria-current={active===i?"step":undefined}>
          <span>{i+1}</span>{item.title}{choices[item.id]?.enabled && <strong aria-label="Взято в работу">✓</strong>}
        </button>)}
        <button className={ui.all} onClick={()=>persist(Object.fromEntries(topics.map(({id})=>[id,{enabled:true,comment:choices[id]?.comment??""}])))}>Взять все {topics.length} решений</button>
      </nav>
      <section className={ui.topic} id="review-topic">
        <div className={ui.caption}><small>Решение {active+1} из {topics.length}</small>
          <div className={ui.tabs}><button disabled={!active} onClick={()=>go(active-1)}>← Назад</button><button disabled={active===topics.length-1} onClick={()=>go(active+1)}>Далее →</button></div>
        </div>
        <h2>{topic.title}</h2>
        <p>Попробуйте действия в учебном примере. Данные проекта не меняются.</p>
        <div className={ui.compare} key={topic.id}>
          <section aria-label="Сейчас" className={ui.panel}>
            <h3>Сейчас</h3><p>{topic.current}</p>
            <Current id={topic.id}/>
            <details><summary>Источник примера</summary>{topic.source}</details>
          </section>
          <section aria-label="Предлагаемый вариант" className={ui.panel}>
            <h3>Предлагаемый вариант</h3><strong>{topic.option}</strong>
            <Proposed id={topic.id}/>
            <details><summary>Что изменится и почему</summary><p>{topic.summary}</p><p>{topic.cost}</p></details>
          </section>
        </div>
        <fieldset className={ui.choice}>
          <legend>Ваше решение</legend>
          <label><input type="checkbox" checked={choice.enabled} onChange={e=>change({enabled:e.target.checked})}/> Взять в работу</label>
          {choice.enabled && <label><input type="radio" checked readOnly name={topic.id}/> {topic.option}</label>}
          <label className={ui.pick}>Комментарий к решению<textarea rows={2} value={choice.comment} onChange={e=>change({comment:e.target.value})}/></label>
          <div className={ui.caption}><small role="status">{error?"Выбор не удалось сохранить в браузере. Скопируйте текст перед закрытием.":"Выбор и комментарии сохраняются в этом браузере."}</small>
          <button onClick={()=>change({enabled:false,comment:""})}>Очистить решение</button></div>
        </fieldset>
      </section>
    </div>
    <section className={ui.output} id="implementation">
      <h2>Готовый prompt для нового чата</h2>
      <p>Выбрано {count} из {topics.length}. Для реализации отправьте текст в новый чат этой же рабочей копии.</p>
      <div className={ui.tabs}>
        {topics.map((t,i)=>choices[t.id]?.enabled && <button key={t.id} onClick={()=>go(i)}>✓ {t.title}</button>)}
      </div>
      <label className={ui.pick}>Prompt для реализации<textarea aria-label="Prompt для реализации" ref={field} readOnly value={prompt} rows={9} placeholder="Отметьте решения, которые хотите взять в работу."/></label>
      <div className={ui.tabs}><button className={ui.primary} onClick={copy} disabled={!prompt}>Скопировать prompt</button>
        <button disabled={!count} onClick={()=>persist(Object.fromEntries(topics.map(({id})=>[id,{enabled:false,comment:choices[id]?.comment??""}])))}>Снять все отметки</button>
        <span role="status">{feedback}</span>
      </div>
    </section>
  </main>;
}
