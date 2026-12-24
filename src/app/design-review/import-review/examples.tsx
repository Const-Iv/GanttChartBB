import { useState, type ReactNode } from "react";
import type { Topic } from "@/lib/design-review/importReview";
import ui from "./review.module.css";

const target = "7.3.1 Актуализация слайдов";
const names = ["Влад Тестовый", "Полина Тестовая"];
const actions = ["Переоткрыть задачу и применить часы", "Оставить завершённой, учесть переработку"];
const money = (n: number) => "$" + n.toFixed(2).replace(".", ",");
const time = (minutes: number) => Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0") + ":00";

function Line({label, children}: {label: string; children: ReactNode}) {
  return <div className={ui.line}><span>{label}</span><strong>{children}</strong></div>;
}
function Pick({label, options, value, change}: {label: string; options: string[]; value: number; change: (next: number) => void}) {
  return <label className={ui.pick}>{label}<select value={value} onChange={e=>change(Number(e.target.value))}>
    {options.map((name,i)=><option key={name} value={i}>{name}</option>)}
  </select></label>;
}
function Snapshot() {
  return <>
    <Line label="Изменение проекта">+79:56 ч · +$991.5</Line>
    <Line label="В работу 116 · Пропущено 0">12,95% → 13,4%</Line>
    <div className={ui.strip}>Завершённые задачи (29)</div>
    <b>2.46 ТЗ на монтаж — Евгения Баварова</b>
    <small>Группа К2 · 20.12.26 · План 1:15 ч · Факт после 0:21 ч</small>
    <div className={ui.fake}>{actions[1]} ⌄</div>
  </>;
}
export function Current({id}: {id: Topic}) {
  const screenshot = id === "issues" || id === "result" || id === "dates";
  return <div className={ui.mock}>
    <Line label={screenshot ? "Импорт Time Tracker" : "Импорт часов"}>{screenshot ? "Шаг 3/3" : id === "rates" ? "Сотрудники" : "Задачи"}</Line>
    {screenshot ? <>
      {id === "issues" && <div className={ui.red}>Импорт остановлен: для одной задачи вручную выбраны разные сотрудники Time Doctor. Оставьте одного исполнителя или выберите разные задачи.</div>}
      <div className={ui.warn}>Есть завершённые задачи с новыми часами. После проверки списка откроется шаг выбора действия.</div>
      <Snapshot/>
      {id === "dates" && <><b>2.49 ТЗ на монтаж — Евгения Баварова</b><div className={ui.fake}>{actions[1]} ⌄</div></>}
      <div className={ui.foot}><span>Назад</span><b>Подтвердить</b></div>
      <small>Фрагмент по снимку владельца · 19–22.12.2026</small>
    </> : <>
      {id === "people" && names.map(n=><div key={n} className={ui.stack}><Line label={n}>0:30 ч</Line><div className={ui.fake}>{target} ⌄</div></div>)}
      {id === "cuts" && <><Line label="Изменение проекта">−1:00 ч · −$60.0</Line><Line label="Сейчас на затронутых датах">1:00 ч · $60.0</Line><Line label="Станет на затронутых датах">0:00 ч · $0.0</Line></>}
      {id === "mix" && <><b>Разработка — Иван Иванов</b><span className={ui.red}>Конфликты: 1</span><small>Политика конфликта по времени</small><div className={ui.fake}>Выберите действие ⌄</div><span>Суммировать с текущими часами</span><span>Заменить текущие часы импортом</span></>}
      {id === "rates" && <><b>Иван Иванов</b><div className={ui.fake}>Создать нового ⌄</div><small>Похожих нет — выберите сотрудника вручную или создайте нового.</small><div className={ui.foot}><span>Назад</span><b>Подтвердить сотрудников</b></div></>}
      {id === "draft" && <><div className={ui.strip}>Строка · Дата · Сотрудник · Задача</div><Line label="12.11 · Иван Иванов">Разработка</Line><div className={ui.foot}><span>Отменить</span><b>Подтвердить задачи</b></div></>}
      <small>Фрагмент текущего мастера по коду и тестовым данным</small>
    </>}
  </div>;
}

function People({compact=false}: {compact?: boolean}) {
  const [plan,setPlan] = useState(0);
  const [move,setMove] = useState(0);
  const [newName,setNewName] = useState("Актуализация слайдов — Полина");
  const pending = move === 0 ? !plan : move === 2 && !newName.trim();
  return <>
    <div className={pending ? ui.red : ui.ok} role="status">{pending ? move === 2 ? "Укажите название новой задачи" : "Нужно решение · два исполнителя" : "Конфликт устранён в примере"}</div>
    <strong>{target}</strong>
    <small>Группа «Слайды» · Эпик 7.3.1 · 22.08.26</small>
    {names.map((n,i)=><Line label={n} key={n}>{i && move === 3 ? "Исключено" : "0:30:00 · " + money(i ? 5.5 : 4.5)}</Line>)}
    {!move && <Pick label="Кто продолжит работу по плану" value={plan} change={setPlan} options={["Выберите исполнителей",...names,"Оба исполнителя"]}/>}
    {!compact && <Pick label="Куда отнести часы Полины" value={move} change={setMove} options={["В эту задачу","В другую задачу · Разработка","В новую задачу","Исключить из импорта"]}/>}
    {move===2 && <label className={ui.pick}>Новая задача · группа «Импорт»<input value={newName} onChange={e=>setNewName(e.target.value)}/><span className={ui.warn}>Похожая задача · {target}</span></label>}
    {move===1 && <div className={ui.warn}>Со слайдов в «Разработку» перейдёт 0:30:00. Общий факт сохранён.</div>}
    {move===3 && <div className={ui.red}>В импорт не войдут 0:30:00 Полины и $5,50 начислений.</div>}
    <Line label="Добавится к слайдам">{move ? "0:30:00 · $4,50" : "1:00:00 · $10,00"}</Line>
    {!pending && <Line label="Дальше по плану">{move ? names[0] : plan === 3 ? "Оба · по 50% остатка" : names[plan-1]}</Line>}
  </>;
}

function Issues() {
  const [tab,setTab] = useState(0);
  const [open,setOpen] = useState(true);
  return <>
    <div className={ui.tabs}>{["Нужно решение","Внимание","Готово"].map((s,i)=><button key={s} aria-pressed={i===tab} onClick={()=>setTab(i)}>{s}</button>)}</div>
    <div hidden={tab!==0} className={ui.stack}>
      <button aria-expanded={open} onClick={()=>setOpen(!open)}>{open?"Свернуть":"Разобрать"} · {target}</button>
      <div hidden={!open} className={ui.stack}><People compact/></div>
    </div>
    <div hidden={tab!==1} className={ui.stack}><Cuts/></div>
    {tab===2 && <div className={ui.ok}>Повтор без изменений · Разработка · 1:00:00 уже учтено. Повторного начисления нет.</div>}
  </>;
}
function Dates() {
  const [action,setAction] = useState(0);
  const [adjust,setAdjust] = useState(false);
  return <>
    <b>2.46 ТЗ на монтаж · К2</b>
    <Line label="План / факт">1:15:00 / 0:21:00</Line>
    <Pick label="Действие для всей задачи" options={["Оставить завершённой", "Переоткрыть и учесть часы"]} value={action} change={setAction}/>
    <Line label="Статус">{action ? "Завершена → В работе" : "Завершена"}</Line>
    <Line label="Выполнение">{action ? "100% → 30%" : "100% → 100%"}</Line>
    <Line label="Факт">20.12.26 · 21 мин</Line>
    <label><input type="checkbox" checked={adjust} onChange={e=>setAdjust(e.target.checked)}/> Перестроить план по факту</label>
    <Line label="Плановые дни">{adjust ? "21.12 → 20.12" : "21.12 · без изменений"}</Line>
    {adjust && <div className={ui.warn}>Учебная цепочка · работа переносится на воскресенье. При ежедневном календаре следующая задача сдвинется с 22 на 21 декабря. Проверьте загрузку обоих дней.</div>}
    <small>Плановые даты и зависимость заданы для примера. На снимке видна только дата факта.</small>
  </>;
}
function Cuts() {
  const [picks,setPicks] = useState([0,0]);
  const removed = (picks[0]===1?60:0)+(picks[1]===1?30:0);
  return <>
    <b>Разработка · Иван Иванов · $60 в час</b>
    <small>Полный отчёт Time Tracker · два примера коррекции</small>
    {["12.11 · исчезла запись · 1:00 → 0:00","13.11 · меньше часов · 1:00 → 0:30"].map((s,i)=><Pick key={s} label={s} value={picks[i]} change={n=>setPicks(picks.map((v,j)=>i===j?n:v))} options={["Выберите действие","Принять изменение","Сохранить прежние часы"]}/>)}
    <div className={ui.tabs}><button onClick={()=>setPicks([1,1])}>Снять 1:30 за оба дня</button><button onClick={()=>setPicks([2,2])}>Сохранить оба дня</button></div>
    <Line label="Принято к снятию">{time(removed)} · {money(removed)}</Line>
    <div className={picks.includes(0)?ui.warn:ui.ok}>{picks.includes(0)?"Осталось решений · "+picks.filter(v=>!v).length:"Итог за два дня · "+time(120-removed)}</div>
  </>;
}
function Mix() {
  const [mode,setMode] = useState(0);
  return <>
    <b>Иван Иванов · 12.11 · $60 в час</b>
    <Line label="Разработка · ручные часы">1:00:00</Line>
    <Line label="Time Tracker · исправление">1:00:00 → 2:00:00</Line>
    <Pick label="Разобрать пересечение" value={mode} change={setMode} options={["Выберите действие","Сохранить ручные и добавить факт","Заменить ручные часы","Перенести факт в другую задачу"]}/>
    {mode===2 && <div className={ui.red}>Будет снят ручной ввод · 1:00:00, $60,00. Прирост из Time Tracker компенсирует снятие.</div>}
    {mode>0 && <><Line label="Разработка">2:00:00 → {time(240-mode*60)}</Line>
    {mode===3 && <Line label={target}>0:00:00 → 2:00:00</Line>}
    <Line label="Всего за день">{mode===2?"2:00:00 · $120,00":"3:00:00 · $180,00"}</Line></>}
    <small>Повторно загруженный час уже включён в исправленные два часа.</small>
  </>;
}
function Rates() {
  const [who,setWho] = useState(0);
  const [rate,setRate] = useState("");
  const [zero,setZero] = useState(false);
  const amount = who ? 60 : Number(rate);
  const valid = (Number.isFinite(amount) && amount>0 && Math.abs(amount*100-Math.round(amount*100))<1e-7) || (amount===0 && zero);
  return <>
    <Pick label="Иван Иванов · 12.11 · 1:00:00" options={["Создать нового сотрудника","Связать с Иваном Ивановым"]} value={who} change={setWho}/>
    {who ? <div className={ui.ok}>Ставка из каталога · $60,00. Проверены совпадения за день. Новый сотрудник не создаётся.</div> : <>
      <label className={ui.pick}>Ставка с 12.11, $ за час<input type="number" min="0" step="0.01" value={rate} placeholder="0,00" onChange={e=>{setRate(e.target.value);setZero(false)}}/></label>
      {amount===0 && <label><input type="checkbox" checked={zero} onChange={e=>setZero(e.target.checked)}/> Я подтверждаю нулевую ставку</label>}
      <small>Новая запись в каталоге · ставка действует до следующего изменения. Других начислений в примере нет.</small>
    </>}
    <div className={valid?ui.ok:ui.warn}>{valid?"Начисление за час · "+money(amount):"Проверьте ставку или подтвердите ноль. Применение остановлено."}</div>
  </>;
}
function Draft() {
  const [phase,setPhase] = useState(0);
  const [drift,setDrift] = useState(true);
  return <>
    <b>Time Tracker · 19–22 декабря</b>
    {phase===0 && <><Line label="Проверено примеров">2 из 2</Line><div className={ui.ok}>Черновик сохранён · проект без изменений</div>
    <button onClick={()=>setPhase(1)}>Закрыть учебный импорт</button></>}
    {phase===1 && <><b>Найден личный черновик</b><label><input type="checkbox" checked={drift} onChange={e=>setDrift(e.target.checked)}/> Пока окно закрыто, изменилась ставка</label>
    <button onClick={()=>setPhase(2)}>Продолжить с проверкой</button></>}
    {phase===2 && <><Line label="Выбор задачи">Сохранён</Line>
    {drift?<><div className={ui.warn}>Один вопрос · ставка за час изменилась с $60,00 до $65,00. Проверьте начисление.</div><button onClick={()=>setDrift(false)}>Принять $65,00 за час</button></>:<div className={ui.ok}>Все решения актуальны</div>}
    <button onClick={()=>setPhase(0)}>Вернуться к примеру</button></>}
    <small>Переоткрытие смоделировано. В браузере сохраняются только ваши отметки и комментарии к макетам.</small>
  </>;
}
function Result() {
  const [mode,setMode] = useState(0);
  const [done,setDone] = useState(false);
  return <>
    <b>Разработка · 12.11 · Иван Иванов</b>
    <Line label="Факт">1:00:00 → 2:00:00</Line>
    <Line label="Начислено">$60,00 → $120,00</Line>
    <Line label="Статус и дни плана">Без изменений</Line>
    <details><summary>Все изменения · 1 запись</summary>Time Tracker · исправление +1:00:00. Ставка $60,00. Состав команды, выполнение, зависимости и график сохранены. Исключений нет.</details>
    <Pick label="Сценарий проверки" options={["Всё совпадает","До записи обнаружена лишняя секунда","Проект изменён в другой вкладке","Ответ потерян, история недоступна","Расхождение после чтения"]} value={mode} change={n=>{setMode(n);setDone(false)}}/>
    {!done ? <button className={ui.primary} onClick={()=>setDone(true)}>Проверить и применить в примере</button> : <>
      <div role="status" className={mode?ui.red:ui.ok}>{[
        "Сохранено и сверено · 1 из 1. Разница 0 секунд и $0,00. История и безопасный откат доступны.",
        "Запись отменена целиком. Разработка · 12.11 · ожидалось 2:00:00, рассчитано 2:00:01.",
        "Не применено. Версия проекта изменилась. Сверьте затронутые решения в черновике.",
        "Сохранение не подтверждено. Проверяем историю без повторной отправки.",
        "Запись найдена, сверка не пройдена. Разработка · 12.11 · утверждено 2:00:00, прочитано 1:59:59. Повтор и автоматический откат заблокированы.",
      ][mode]}</div>
      <button onClick={()=>setDone(false)}>Вернуться к моделированию</button>
    </>}
  </>;
}
const demos = {issues: Issues, people: People, dates: Dates, cuts: Cuts, mix: Mix, rates: Rates, draft: Draft, result: Result};
export function Proposed({id}: {id: Topic}) {
  const Demo = demos[id];
  return <div className={ui.mock}><Demo/></div>;
}
