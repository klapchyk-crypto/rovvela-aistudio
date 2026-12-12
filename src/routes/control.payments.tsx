import { createFileRoute } from '@tanstack/react-router';
import { ControlPayments } from '@/modules/control/ControlPages';
export const Route = createFileRoute('/control/payments')({
 head: () => ({meta:[{title:'ROVVELA CONTROL — Фінанси'},{name:'description',content:'Фінанси у демонстраційній панелі ROVVELA CONTROL.'},{property:'og:title',content:'ROVVELA CONTROL — Фінанси'},{property:'og:description',content:'Фінанси туристичної платформи ROVVELA.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),
 component: ControlPayments,
});
