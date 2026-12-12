import { createFileRoute } from '@tanstack/react-router';
import { ControlRegions } from '@/modules/control/ControlPages';
export const Route = createFileRoute('/control/regions')({
 head: () => ({meta:[{title:'ROVVELA CONTROL — Регіони та міста'},{name:'description',content:'Регіони та міста у демонстраційній панелі ROVVELA CONTROL.'},{property:'og:title',content:'ROVVELA CONTROL — Регіони та міста'},{property:'og:description',content:'Регіони та міста туристичної платформи ROVVELA.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),
 component: ControlRegions,
});
