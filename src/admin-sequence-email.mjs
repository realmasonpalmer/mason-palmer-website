// A deliberately small, inert email document. No HTML or provider credentials enter it.
export function buildSequenceEmailHelpers(){
  const maxBlocks=20,maxText=5000,maxPlain=7000;
  const kinds={paragraph:"Text",heading:"Heading",list:"List",quote:"Quote",button:"Button",divider:"Divider"};
  const variables={first_name:"First name",full_name:"Full name",email:"Email",phone:"Phone"};
  const sample={first_name:"Avery",full_name:"Avery Sample",email:"avery@example.com",phone:"(503) 555-0142"};
  const own=(o,k)=>typeof k==="string"&&Object.hasOwn(o,k);
  const fill=(t,vars=sample)=>String(t??"").replace(/{{\s*([a-z_]+)\s*}}/g,(raw,key)=>own(vars,key)?vars[key]:raw);
  const url=raw=>{
    if(typeof raw!=="string"||raw.length>500||!/^https:\/\//i.test(raw)||/[\x00-\x20\x7f\\<>"{}]/.test(raw))return null;
    try{const u=new URL(raw);return u.protocol==="https:"&&u.hostname&&!u.username&&!u.password?u.href:null;}catch{return null;}
  };
  // This is not full Markdown: print any unrecognized syntax literally. Never interpret HTML.
  function segments(value){
    const re=/\\([\\*\[\]])|\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/gi;
    const t=String(value??""), out=[];let from=0,m;
    while((m=re.exec(t))){
      if(m.index>from)out.push({type:"text",value:t.slice(from,m.index)});
      const href=m[2]&&url(m[3]);
      out.push(m[1]?{type:"text",value:m[1]}:href?{type:"link",value:m[2],href}:m[4]?{type:"bold",value:m[4]}:m[5]?{type:"italic",value:m[5]}:{type:"text",value:m[0]});
      from=re.lastIndex;
    }
    if(from<t.length)out.push({type:"text",value:t.slice(from)});
    return out;
  }
  function literal(value){return String(value??"").replace(/[\\*\[\]]/g,"\\$&");}
  function plain(blocks,vars){
    return blocks.flatMap(b=>{
      if(b.type==="divider")return ["—"];
      const text=b.type==="button"?b.text:segments(b.text).map(s=>s.value+(s.href?" ("+s.href+")":"")).join("");
      const label=vars?fill(text,vars):text;
      if(b.type==="list")return [label.split("\n").filter(Boolean).map(x=>"• "+x).join("\n")];
      if(b.type==="button"){const href=url(b.href);return [label+(href?" ("+href+")":"")];}
      return label?[label]:[];
    }).join("\n\n");
  }
  function validate(raw,{partial=false}={}){
    if(!raw||raw.version!==1||typeof raw.preheader!=="string"||raw.preheader.length>180||/[\r\n]/.test(raw.preheader)||
      !Array.isArray(raw.blocks)||raw.blocks.length<1||raw.blocks.length>maxBlocks)return null;
    const blocks=[];
    for(const b of raw.blocks){
      if(!own(kinds,b?.type))return null;
      if(b.type==="divider"){blocks.push({type:"divider"});continue;}
      if(typeof b.text!=="string"||b.text.length>maxText||b.type==="button"&&b.text.length>120)return null;
      if(b.type==="button"){
        if(partial){
          if(typeof b.href!=="string"||b.href.length>500||/[\r\n]/.test(b.href))return null;
          blocks.push({type:"button",text:b.text,href:b.href});continue;
        }
        const href=b.href===""?"":url(b.href);
        if(href===null||Boolean(b.text.trim())!==Boolean(href))return null;
        blocks.push({type:"button",text:b.text.trim(),href});continue;
      }
      blocks.push({type:b.type,text:b.text});
    }
    if(plain(blocks).length>maxPlain)return null;
    return {version:1,preheader:partial?raw.preheader:raw.preheader.trim(),blocks};
  }
  return {kinds,variables,sample,maxBlocks,maxText,maxPlain,fill,url,segments,literal,plain,validate};
}
export const sequenceEmailHelpers=buildSequenceEmailHelpers();
export const sequenceEmailClientSource="("+buildSequenceEmailHelpers.toString()+")()";

export function drawSequenceEmail(container,rich,H,{fill}={}){
  const render=fill?H.fill:(x=>x);
  const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n;};
  const inline=(parent,text)=>{
    for(const part of H.segments(text)){
      const tag=part.type==="bold"?"strong":part.type==="italic"?"em":"span";
      // Show links visually without navigating, resolving, or fetching them.
      const n=el(tag,render(part.value),part.type==="link"?"seq-email-link":"");
      if(part.href)n.title=part.href;
      parent.append(n);
    }
  };
  const mailing=el("div",null,"seq-email-paper");
  let visible=0;
  for(const b of rich.blocks){
    if(b.type==="divider"){mailing.append(el("hr"));visible++;continue;}
    if(!String(b.text||"").trim())continue;
    visible++;
    if(b.type==="list"){
      const list=el("ul");
      for(const line of b.text.split("\n").filter(Boolean)){const item=el("li");inline(item,line);list.append(item);}
      mailing.append(list);
    }else if(b.type==="button"){
      const n=el("span",render(b.text),"seq-email-cta");if(H.url(b.href))n.title=b.href;mailing.append(n);
    }else{
      const n=el(b.type==="heading"?"h3":b.type==="quote"?"blockquote":"p");inline(n,b.text);mailing.append(n);
    }
  }
  if(!visible)mailing.append(el("p","Your message preview will appear here.","seq-email-muted"));
  container.append(mailing);
}
export const sequenceEmailDrawSource="("+drawSequenceEmail.toString()+")";

export function mountSequenceEmail({root,step,onChange,onBack,helpers:H,drawEmail}){
  const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n;};
  const btn=(label,fn,cls)=>{const b=el("button",label,cls);b.type="button";b.addEventListener("click",fn);return b;};
  const field=(label,control)=>{const n=el("label",label);n.append(control);return n;};
  const makeInput=(value,limit,action,multiline=false)=>{
    const x=el(multiline?"textarea":"input");x.value=value??"";x.maxLength=limit;
    if(multiline)x.rows=3;
    x.addEventListener("input",()=>{action(x.value);sync();});
    return x;
  };
  const select=(items,prompt)=>{
    const n=el("select");for(const [value,label] of [["",prompt],...items]){const opt=el("option",label);opt.value=value;n.append(opt);}n.value="";return n;
  };
  let data=step.rich?{...step.rich,blocks:step.rich.blocks.map(x=>({...x}))}:{version:1,preheader:"",blocks:[{type:"paragraph",text:H.literal(step.body||"")}]};
  let active=null, linkTarget=null, mode="desktop", undo=null;
  root.replaceChildren();
  const top=el("header",null,"seq-email-top");
  const back=btn("‹ Workflow",onBack,"seq-secondary");
  const title=el("h2","Email editor");title.tabIndex=-1;
  const draftBadge=el("span","Draft","seq-badge");top.append(back,title,draftBadge);root.append(top);
  const shell=el("div",null,"seq-email-shell"),composer=el("div",null,"seq-email-composer"),preview=el("div",null,"seq-email-preview");
  shell.append(composer,preview);root.append(shell);
  const status=el("p",null,"seq-email-status");status.setAttribute("role","status");root.append(status);
  const subject=makeInput(step.subject,160,x=>{step.subject=x;}), preheader=makeInput(data.preheader,180,x=>{data.preheader=x;});
  subject.placeholder="Add a subject";preheader.placeholder="Short text shown beside the subject";
  const identity=el("div",null,"seq-email-fields");identity.append(field("Subject",subject),field("Preview text",preheader));composer.append(identity);
  let lastField=subject;
  for(const n of [subject,preheader])n.addEventListener("focus",()=>{lastField=n;active=null;});
  const toolbar=el("div",null,"seq-email-toolbar");
  toolbar.setAttribute("role","group");toolbar.setAttribute("aria-label","Email formatting");
  const blocks=el("ol",null,"seq-email-blocks");
  const linkBox=el("div",null,"seq-email-linkbox");linkBox.hidden=true;
  function setStatus(msg){status.textContent=msg;}
  function setText(target,tokens,caret=0){
    if(!target||typeof target.selectionStart!=="number")return;
    const a=target.selectionStart,b=target.selectionEnd;
    const next=target.value.slice(0,a)+tokens+target.value.slice(b);
    if(next.length>target.maxLength){setStatus("This field is at its character limit.");return;}
    target.value=next;
    target.dispatchEvent(new Event("input",{bubbles:true}));target.focus({preventScroll:true});
    target.setSelectionRange(a+tokens.length-caret,a+tokens.length-caret);
  }
  function wrap(mark){
    if(!active||["button","divider"].includes(active.type)){setStatus("Choose text, a heading, a list or a quote to format.");return;}
    const target=lastField,a=target.selectionStart,b=target.selectionEnd;
    setText(target,mark+target.value.slice(a,b)+mark,a===b?mark.length:0);
  }
  const bold=btn("Bold",()=>wrap("**"),"seq-secondary"),italic=btn("Italic",()=>wrap("*"),"seq-secondary");
  const link=btn("Link",()=>{
    if(!active||["button","divider"].includes(active.type)){setStatus("Choose a text block before adding a link.");return;}
    linkTarget=lastField;linkLabel.value=lastField.value.slice(lastField.selectionStart,lastField.selectionEnd);linkUrl.value="";
    linkBox.hidden=false;(linkLabel.value?linkUrl:linkLabel).focus();
  },"seq-secondary");
  const variable=select(Object.entries(H.variables),"Merge field");
  variable.setAttribute("aria-label","Insert merge field");
  variable.addEventListener("change",()=>{if(variable.value)setText(lastField,"{{"+variable.value+"}}");variable.value="";});
  const add=select(Object.entries(H.kinds),"Add block");
  add.setAttribute("aria-label","Add email block");
  add.addEventListener("change",()=>{
    const type=add.value;if(!type||data.blocks.length>=H.maxBlocks)return;
    const b=type==="divider"?{type}:{type,text:"",...(type==="button"?{href:""}:{})};
    const index=active?data.blocks.indexOf(active)+1:data.blocks.length;
    data.blocks.splice(index,0,b);add.value="";undo=null;sync();renderBlocks(index);
  });
  toolbar.append(bold,italic,link,variable,add);composer.append(toolbar);
  const linkLabel=el("input"),linkUrl=el("input");
  linkLabel.maxLength=180;linkUrl.maxLength=500;linkUrl.inputMode="url";
  linkLabel.placeholder="Link label";linkUrl.placeholder="https://example.com";
  const linkCancel=()=>{linkBox.hidden=true;linkTarget?.focus({preventScroll:true});linkTarget=null;};
  const linkNote=el("p",null,"seq-email-status");linkNote.setAttribute("role","status");
  linkBox.append(field("Link label",linkLabel),field("HTTPS address",linkUrl),
   btn("Insert link",()=>{
     const dest=H.url(linkUrl.value),label=linkLabel.value.trim();
     if(!dest||!label||/[\]\n]/.test(label)||/[)]/.test(dest)){linkNote.textContent="Add display text and a valid HTTPS address.";return;}
     const target=linkTarget;linkBox.hidden=true;linkTarget=null;linkNote.textContent="";
     setText(target,"["+label+"]("+dest+")");
   },"seq-primary"),btn("Cancel",linkCancel,"seq-secondary"),linkNote);
  composer.append(linkBox,blocks);
  const footer=el("div",null,"seq-email-block-footer");
  const undoButton=btn("Undo removal",()=>{
    if(!undo)return;const {index,removed}=undo;undo=null;data.blocks.splice(index,0,removed);sync();renderBlocks(index);
  },"seq-secondary");undoButton.hidden=true;
  footer.append(undoButton);composer.append(footer);
  function renderBlocks(focusIndex){
    blocks.replaceChildren();let nextFocus=null;
    const last=data.blocks.length-1;
    add.disabled=data.blocks.length>=H.maxBlocks;
    undoButton.hidden=!undo;
    data.blocks.forEach((b,i)=>{
      const li=el("li",null,"seq-email-block"),bar=el("div",null,"seq-email-block-bar");
      const label=H.kinds[b.type]||"Text";bar.append(el("strong",label));
      const controls=el("div",null,"seq-email-block-actions");
      function move(j){
        [data.blocks[i],data.blocks[j]]=[data.blocks[j],data.blocks[i]];undo=null;sync();renderBlocks(j);
        setStatus("Moved "+label.toLowerCase()+" to block "+(j+1)+".");
      }
      const up=btn("↑",()=>move(i-1)),down=btn("↓",()=>move(i+1));
      up.disabled=i===0;down.disabled=i===last;
      up.setAttribute("aria-label","Move "+label.toLowerCase()+" block "+(i+1)+" up");
      down.setAttribute("aria-label","Move "+label.toLowerCase()+" block "+(i+1)+" down");
      const remove=btn("Remove",()=>{
        const removed=data.blocks.splice(i,1)[0];undo={index:i,removed};
        if(active===removed){active=null;lastField=subject;}
        sync();renderBlocks(Math.min(i,data.blocks.length-1));setStatus(label+" block removed.");
      });remove.disabled=data.blocks.length===1;remove.setAttribute("aria-label","Remove "+label.toLowerCase()+" block "+(i+1));
      controls.append(up,down,remove);bar.append(controls);li.append(bar);
      if(b.type==="divider"){li.append(el("hr"));if(i===focusIndex)nextFocus=up.disabled?(down.disabled?remove:down):up;}
      else{
        const text=makeInput(b.text,b.type==="button"?120:H.maxText,x=>{b.text=x;},["paragraph","list","quote"].includes(b.type));
        text.addEventListener("focus",()=>{lastField=text;active=b;});
        if(i===focusIndex)nextFocus=text;
        if(b.type==="button"){
          const href=makeInput(b.href,500,x=>{b.href=x;});href.placeholder="https://example.com";href.inputMode="url";
          href.addEventListener("focus",()=>{active=b;lastField=text;});
          li.append(field("Button text",text),field("HTTPS address",href));
        }else{if(b.type==="list")text.placeholder="One item per line";li.append(field(b.type==="heading"?"Heading":b.type==="list"?"List items":b.type==="quote"?"Quote":"Message",text));}
      }
      blocks.append(li);
    });
    if(nextFocus&&!nextFocus.disabled)nextFocus.focus({preventScroll:true});
    else if(focusIndex!=null&&!add.disabled)add.focus({preventScroll:true});
  }
  const previewBar=el("div",null,"seq-email-preview-bar");previewBar.append(el("strong","Preview"));
  const tabs=el("div",null,"seq-email-preview-tabs"), frame=el("div",null,"seq-email-frame");
  const choices=[["desktop","Desktop"],["mobile","Mobile"],["plain","Plain text"]];
  const buttons=choices.map(([key,label])=>btn(label,()=>{mode=key;renderPreview();}));
  tabs.setAttribute("role","group");tabs.setAttribute("aria-label","Preview format");tabs.append(...buttons);previewBar.append(tabs);preview.append(previewBar,frame);
  function renderPreview(){
    const raw=mode==="plain";
    buttons.forEach((button,i)=>button.setAttribute("aria-pressed",String(choices[i][0]===mode)));
    frame.className="seq-email-frame seq-email-frame-"+mode;
    frame.replaceChildren();
    const envelope=el("div",null,"seq-email-envelope");
    envelope.append(el("p","To: Avery Sample · Example contact"),el("strong",H.fill(step.subject||"No subject")),el("p",H.fill(data.preheader||"No preview text")));
    frame.append(envelope);
    if(raw)frame.append(el("pre",H.plain(data.blocks,H.sample)||"No message yet.","seq-email-plain"));
    else drawEmail(frame,data,H,{fill:true});
  }
  function sync(){
    step.rich=data;step.body=H.plain(data.blocks).trim();
    const valid=H.validate(data);
    setStatus(valid?"":step.body.length>H.maxPlain?"This message is too long. Shorten it before saving.":"Check each button has both a label and a valid HTTPS address.");
    onChange();renderPreview();
  }
  renderBlocks();renderPreview();title.focus({preventScroll:true});
}
export const sequenceEmailEditorClientSource="("+mountSequenceEmail.toString()+")";

export const sequenceEmailCss=`
.seq-email-workspace{background:#fdfaf4;padding:1.15rem 1.45rem 1.55rem}
.seq-email-top,.seq-email-preview-bar,.seq-email-block-bar,.seq-email-toolbar,.seq-email-block-actions{display:flex;gap:.52rem;align-items:center;flex-wrap:wrap}
.seq-email-top{margin:0 0 .95rem}.seq-email-top h2{font-size:1.38rem;margin:0 auto 0 0}
.seq-email-shell{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start;gap:1rem}
.seq-email-composer,.seq-email-preview{padding:1rem;border-radius:12px;border:1px solid #ded5c7;min-width:0;background:#fffdfa}
.seq-email-fields,.seq-email-linkbox{display:grid;gap:.55rem}.seq-email-workspace label{display:grid;gap:.24rem;font-weight:635;font-size:.83rem;color:#594b3b}
.seq-email-workspace :is(input,textarea),.seq-email-workspace select{display:block;width:100%;min-height:40px;background:#fffdfa;border:1px solid #cfbca4;border-radius:7px;padding:.45rem .53rem;color:#292622}
.seq-email-workspace textarea{resize:vertical;line-height:1.35;min-height:5rem}
.seq-email-workspace select{width:auto;font-size:.82rem}.seq-email-toolbar{margin:1rem 0 .7rem}
.seq-email-toolbar button,.seq-email-block-footer button,.seq-email-linkbox button{min-height:36px;padding:.35rem .55rem;font-size:.82rem}
.seq-email-linkbox{padding:.7rem;background:#f5ece0;border-radius:8px;margin:.3rem 0 .7rem}
.seq-email-blocks{list-style:none;margin:0;padding:0;display:grid;gap:.55rem}
.seq-email-block{padding:.55rem .65rem .68rem;border:1px solid #e5dbcf;background:#fdfaf4;border-radius:9px;display:grid;gap:.42rem}
.seq-email-block-bar,.seq-email-preview-bar{justify-content:space-between}.seq-email-block-bar>strong,.seq-email-preview-bar>strong{font-size:.85rem}
.seq-email-block-actions{gap:.18rem}.seq-email-block-actions button,.seq-email-preview-tabs button{min-height:36px;padding:.25rem .42rem;border:0;border-radius:6px;background:transparent;color:#534535;font-size:.78rem}
.seq-email-block-actions button:not(:disabled):hover,.seq-email-preview-tabs button[aria-pressed=true],.seq-email-preview-tabs button:hover{background:#efe4d4;color:#292622}
.seq-email-block hr,.seq-email-paper hr{border:0;border-top:1px solid #e1d8cb;width:100%}.seq-email-block-footer{margin-top:.55rem}
.seq-email-preview-tabs{display:flex;gap:.16rem;flex-wrap:wrap}.seq-email-preview-bar{margin-bottom:.7rem}
.seq-email-frame{margin:0 auto;border:1px solid #e5dbcf;border-radius:10px;overflow:hidden;background:#fff;width:100%}.seq-email-frame-mobile{max-width:320px}
.seq-email-envelope{padding:.63rem .8rem;border-bottom:1px solid #e5dbcf;background:#f5f0e7;font-size:.82rem;overflow-wrap:anywhere;min-width:0}
.seq-email-envelope p{margin:.18rem 0;color:#5c5144}.seq-email-envelope strong{display:block;color:#292622}
.seq-email-paper,.seq-email-plain{padding:.75rem .85rem .9rem;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.55}
.seq-email-paper p{margin:.4rem 0 .8rem}.seq-email-paper h3{margin:.4rem 0 .65rem;color:#292622}.seq-email-paper ul{padding-left:1.2rem}
.seq-email-paper blockquote{border-left:2px solid #ba996d;padding-left:.6rem;margin:.55rem 0;color:#5a4d40}
.seq-email-cta{display:inline-block;margin:.2rem 0 .65rem;background:#292622;color:#fffdfa;border-radius:6px;padding:.5rem .65rem;font-weight:650}
.seq-email-link{color:#884b24;text-decoration:underline}.seq-email-muted,.seq-email-status{font-size:.85rem;color:#594b3b}
.seq-email-status:empty{display:none}.seq-email-plain{margin:0;background:#fff}
.seq-timeline details{margin:.4rem 0}.seq-timeline details summary{cursor:pointer;color:#604936}
@media(max-width:880px){.seq-email-shell{grid-template-columns:1fr}}
@media(max-width:480px){.seq-email-workspace{padding:.7rem}.seq-email-composer,.seq-email-preview{padding:.7rem}}
`;
