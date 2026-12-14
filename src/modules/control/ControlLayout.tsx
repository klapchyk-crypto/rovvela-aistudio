import { Link, Outlet } from '@tanstack/react-router';
import { Bell, Search } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DashboardShell } from '../shared/ui/dashboard-shell';
import { inputClass } from '../shared/ui/primitives';
import { isListingDeleted } from '../shared/rules';
import { useApp } from '../shared/store';
import { controlNav } from './navigation';
export function ControlLayout(){
 const app=useApp();const [q,setQ]=useState('');
 const activeListings=app.listings.filter(l=>!isListingDeleted(l));
 const matches=activeListings.filter(l=>q.trim()&&(`${l.title} ${l.city}`).toLowerCase().includes(q.toLowerCase())).slice(0,5);
 const pending=activeListings.filter(l=>l.status==='moderation').length;
 return <DashboardShell product="CONTROL" home="/control" role="admin" nav={controlNav.map(n=>n.to==='/control/moderation'?{...n,badge:pending}:n)} topbar={<><Popover><PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label="Пошук у платформі"><Search/></Button></PopoverTrigger><PopoverContent align="start" className="w-80"><input aria-label="Глобальний пошук об’єктів" value={q} onChange={e=>setQ(e.target.value)} className={inputClass} placeholder="Назва об’єкта або місто"/>{matches.map(l=><Link key={l.id} to="/listing/$id" params={{id:l.id}} className="block border-b py-2 text-sm">{l.title}<span className="block text-xs text-muted-foreground">{l.city}</span></Link>)}{q&&!matches.length&&<p className="py-2 text-sm text-muted-foreground">Об’єктів не знайдено</p>}</PopoverContent></Popover><Popover><PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label="Сповіщення адміністратора"><Bell/></Button></PopoverTrigger><PopoverContent align="start" className="w-72 space-y-3 text-sm"><Link to="/control/moderation" className="block">На модерації: {pending}</Link><Link to="/control/reviews" className="block">Скарги: {app.reviews.filter(r=>r.status==='flagged').length}</Link><Link to="/control/support" className="block">Відкриті звернення: {app.tickets.filter(t=>t.status!=='resolved').length}</Link></PopoverContent></Popover></>}><Outlet/></DashboardShell>;
}
