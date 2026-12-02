/* 학원비 바로가기(설치)용 — 화면은 늘 새로 받음 (저장해 두지 않음) */
self.addEventListener('install',e=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
