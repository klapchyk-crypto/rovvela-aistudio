import { createFileRoute } from '@tanstack/react-router';
import { ControlListings } from '@/modules/control/ControlPages';
export const Route = createFileRoute('/control/moderation')({
 head: () => ({meta:[{title:'ROVVELA CONTROL — Модерація об’єктів'},{name:'description',content:'Модерація об’єктів у демонстраційній панелі ROVVELA CONTROL.'},{property:'og:title',content:'ROVVELA CONTROL — Модерація об’єктів'},{property:'og:description',content:'Модерація об’єктів туристичної платформи ROVVELA.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),
 component: () => <ControlListings moderationOnly />,
});
