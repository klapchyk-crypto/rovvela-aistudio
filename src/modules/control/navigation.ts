import { Bell, LayoutDashboard, ShieldCheck, Home, Users, CalendarCheck, Wallet, Star, LifeBuoy, Tags, MapPin, Settings, History, TrendingUp, FileText } from 'lucide-react';
import type { NavItem } from '../shared/ui/dashboard-shell';
export const controlNav: NavItem[] = [
 {to:'/control',label:'Огляд',icon:LayoutDashboard},
 {to:'/control/moderation',label:'Модерація',icon:ShieldCheck},
 {to:'/control/listings',label:"Об'єкти",icon:Home},
 {to:'/control/users',label:'Користувачі',icon:Users},
 {to:'/control/bookings',label:'Бронювання',icon:CalendarCheck},
 {to:'/control/payments',label:'Фінанси',icon:Wallet},
 {to:'/control/reviews',label:'Відгуки та скарги',icon:Star},
 {to:'/control/support',label:'Підтримка',icon:LifeBuoy},
 {to:'/control/notifications',label:'Сповіщення',icon:Bell},
 {to:'/control/categories',label:'Категорії',icon:Tags},
 {to:'/control/regions',label:'Регіони',icon:MapPin},
 {to:'/control/legal',label:'Юридичні документи',icon:FileText},
 {to:'/control/settings',label:'Налаштування',icon:Settings},
 {to:'/control/analytics',label:'Аналітика',icon:TrendingUp},
 {to:'/control/audit',label:'Журнал дій',icon:History},
];
