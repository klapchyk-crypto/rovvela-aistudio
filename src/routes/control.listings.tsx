import { createFileRoute } from '@tanstack/react-router';
import { ControlListings } from '@/modules/control/ControlPages';
export const Route = createFileRoute('/control/listings')({
 head: () => ({meta:[{title:'ROVVELA CONTROL — Усі об’єкти'},{name:'description',content:'Усі об’єкти у демонстраційній панелі ROVVELA CONTROL.'},{property:'og:title',content:'ROVVELA CONTROL — Усі об’єкти'},{property:'og:description',content:'Усі об’єкти туристичної платформи ROVVELA.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},{name:'robots',content:'noindex'}]}),
 component: ControlListings,
});
