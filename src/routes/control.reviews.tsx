import { createFileRoute } from '@tanstack/react-router';
import { ControlReviews } from '@/modules/control/ControlPages';
export const Route = createFileRoute('/control/reviews')({
 head: () => ({meta:[{title:'ROVVELA CONTROL — Відгуки та скарги'},{name:'description',content:'Відгуки та скарги у демонстраційній панелі ROVVELA CONTROL.'},{property:'og:title',content:'ROVVELA CONTROL — Відгуки та скарги'},{property:'og:description',content:'Відгуки та скарги туристичної платформи ROVVELA.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),
 component: ControlReviews,
});
