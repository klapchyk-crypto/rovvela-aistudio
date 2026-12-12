import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { MONTHS_FULL, toISODate } from "../format";
export function DateGrid({ blocked, onToggle, occupied = [], prices = {} }: { blocked: string[]; onToggle: (date: string) => void; occupied?: string[]; prices?: Record<string, number> }) {
  const [month, setMonth] = useState(11);
  const [year, setYear] = useState(2026);
  const first = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const move = (d:number) => { const date = new Date(year, month+d, 1); setMonth(date.getMonth()); setYear(date.getFullYear()); };
  return <div><div className="mb-3 flex items-center justify-between"><Button variant="ghost" size="icon" aria-label="Попередній місяць" onClick={()=>move(-1)}><ChevronLeft/></Button><h3 className="text-sm font-semibold">{MONTHS_FULL[month]} {year}</h3><Button variant="ghost" size="icon" aria-label="Наступний місяць" onClick={()=>move(1)}><ChevronRight/></Button></div><div className="grid grid-cols-7 gap-1">{["Пн","Вт","Ср","Чт","Пт","Сб","Нд"].map(d=><span key={d} className="py-1 text-center text-xs text-muted-foreground">{d}</span>)}{Array.from({length:first},(_,i)=><span key={`e${i}`}/>)}{Array.from({length:days},(_,i)=>{const date=toISODate(new Date(year,month,i+1));const off=blocked.includes(date), booked=occupied.includes(date);return <Button key={date} variant={off?"secondary":booked?"default":"ghost"} disabled={booked} className={cn("h-auto min-h-11 flex-col gap-0 rounded-md p-1 tabular",off&&"line-through opacity-60")} aria-label={`${date}${off?" — закрито":""}`} aria-pressed={off} onClick={()=>onToggle(date)}>{i+1}{prices[date] && <span className="text-[9px] font-normal">{prices[date]} ₴</span>}</Button>})}</div><div className="mt-3 flex flex-wrap gap-3 text-[11px] text-muted-foreground"><span>○ Доступно</span><span>▧ Закрито власником</span><span className="text-primary">● Бронювання</span></div></div>;
}
