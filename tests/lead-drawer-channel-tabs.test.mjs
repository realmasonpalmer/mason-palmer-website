import test from "node:test";import assert from "node:assert/strict";
import {taskScript,taskStyles} from "../src/next-task.mjs";
import {fullContactDrawerCss} from "../src/admin-contact-ui.mjs";
test("conversation-first drawer keeps channel controls outside a bounded scrollable iframe",()=>{
 assert.doesNotThrow(()=>new Function(taskScript));
 assert.match(taskScript,/tabs\.setAttribute\("aria-label","Contact methods"\)/);
 assert.match(taskScript,/b\.onclick=\(\)=>openContact\(channelUrl\(mode\),"",false,true\)/);
 assert.match(taskScript,/querySelectorAll\("\[data-lead-channel\]"\)/);
 assert.match(taskStyles,/\.lead-drawer-chrome\{position:sticky;top:0/);
 assert.match(taskStyles,/iframe\{display:block;height:calc\(100dvh - 9\.5rem\)/);
 assert.doesNotMatch(taskScript,/getBoundingClientRect\(\)\.height\)\+2;if\(h>0\)frame\.style\.height/);
 assert.match(fullContactDrawerCss,/html,body\{overflow:auto/);
 assert.match(fullContactDrawerCss,/contact-tabs\{display:none!important\}/);
});