const routes = new Set(['bodywork', 'music', 'business']);
const titles = {'bodywork':'Embody · Massage & Movement','music':'Inner Expression Music','business':'Growth OS · Somatic Business Consulting'};
function route(initial = false) {
  const key = location.hash.slice(1);
  const active = routes.has(key);
  document.getElementById('home').hidden = active;
  for (const page of routes) document.getElementById(page).hidden = page !== key;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === location.hash) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  document.title = active ? titles[key] + ' | Inner Expression' : 'Inner Expression by Mason Palmer';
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
