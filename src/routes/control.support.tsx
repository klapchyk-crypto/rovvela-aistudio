import { createFileRoute } from '@tanstack/react-router';
import { ControlSupport } from '@/modules/control/ControlPages';
export const Route = createFileRoute('/control/support')({
 head: () => ({meta:[{title:'ROVVELA CONTROL — Підтримка'},{name:'description',content:'Підтримка у демонстраційній панелі ROVVELA CONTROL.'},{property:'og:title',content:'ROVVELA CONTROL — Підтримка'},{property:'og:description',content:'Підтримка туристичної платформи ROVVELA.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),
 component: ControlSupport,
});
