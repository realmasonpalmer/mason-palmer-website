const routes = new Set(['bodywork', 'music', 'business']);
const booking = document.querySelector('#booking');
const titles = {'bodywork':'Restore · Structural bodywork','music':'Inner Expression · Music','business':'Growth OS · Business Consulting'};
// Add approved HTTPS links here when scheduling is ready.
const scheduling = {};
function route(initial = false) {
  const key = location.hash.slice(1);
  const active = routes.has(key);
  document.getElementById('home').hidden = active;
  for (const page of routes) document.getElementById(page).hidden = page !== key;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === location.hash) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.title = active ? titles[key] + ' | Mason Palmer' : 'Mason Palmer | Restore. Create. Grow.';
  if (key === 'services') requestAnimationFrame(() => document.getElementById('services').scrollIntoView());
  else if (active || !key || key === 'home') window.scrollTo(0,0);
  if (active && !initial) {
    const title = document.querySelector('#' + key + ' h1');
    title.tabIndex = -1;
    title.focus({preventScroll:true});
  }
}
window.addEventListener('hashchange', () => route());
route(true);
document.querySelectorAll('[data-service]').forEach(button => button.addEventListener('click', () => {
  const name = button.dataset.service;
  if (scheduling[name]) { location.assign(scheduling[name]); return; }
  document.querySelector('#booking-title').textContent = name + ' discovery call';
  booking.showModal();
}));
