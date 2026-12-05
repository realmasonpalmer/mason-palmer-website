const programs = new Map([
 ['restore',{name:'Embody',route:'bodywork',guide:'The Embody first-session guide',intro:'What a first bodywork session looks like, how ongoing sessions work, and what to notice between visits.'}],
 ['music',{name:'Inner Expression Music',route:'music',guide:'From loop to track',intro:'A short Ableton checklist for taking a loop into a full arrangement.'}],
 ['business',{name:'The Embodied Business Intensive',route:'business',guide:'The business health check worksheet',intro:'A short worksheet to find where leads, handoffs, or repetitive work get stuck.'}],
]);
const program = programs.get(new URLSearchParams(location.search).get('offer'));
const form = document.querySelector('#enrollment-form');
form.addEventListener('submit',event=>event.preventDefault());
if (program) {
 const apply = document.body.dataset.formKind === 'apply';
 const title = apply ? 'Apply for ' + program.name : program.guide;
 document.querySelector('#offer-label').textContent = program.name;
 document.querySelector('#form-title').textContent = title;
 document.querySelector('#form-intro').textContent = apply ? 'Tell me a little about what you want to work on.' : program.intro;
 document.querySelector('#back').href = '/#' + program.route;
 document.querySelector('#back').textContent = 'Back to ' + program.name;
 document.title = title + ' | Inner Expression';
} else {
 form.hidden = true;
 document.querySelector('#form-status').textContent = 'Choose a program to continue.';
}
